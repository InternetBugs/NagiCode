const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const MACHO_MAGICS = new Set([
  0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe, 0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca,
]);

function isMachOBinary(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const header = Buffer.alloc(4);
    if (fs.readSync(fd, header, 0, 4, 0) < 4) return false;
    return MACHO_MAGICS.has(header.readUInt32BE(0));
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function collectExtraMacMachOBinaries(resourcesDir) {
  const targets = [];
  for (const rel of [
    path.join("apple-speech", "t3-apple-speech"),
    path.join("resource-monitor", "t3-resource-monitor"),
    path.join("native-diff", "libt3_diff.dylib"),
    path.join("native-mp3", "libt3_mp3.dylib"),
    path.join("native-numstat", "libt3_numstat.dylib"),
  ]) {
    const candidate = path.join(resourcesDir, rel);
    if (fs.existsSync(candidate) && isMachOBinary(candidate)) targets.push(candidate);
  }
  const unpackedDir = path.join(resourcesDir, "app.asar.unpacked");
  if (fs.existsSync(unpackedDir)) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (
          entry.isFile() &&
          (entry.name.endsWith(".dylib") ||
            entry.name.endsWith(".node") ||
            entry.name === "spawn-helper") &&
          isMachOBinary(fullPath)
        ) {
          targets.push(fullPath);
        }
      }
    };
    walk(unpackedDir);
  }
  return targets;
}

function signMacAppWithRcodesign(appPath, rcodesignBin) {
  const p12File = process.env.T3CODE_MACOS_RCODESIGN_P12_FILE?.trim();
  const p12PasswordFile = process.env.T3CODE_MACOS_RCODESIGN_P12_PASSWORD_FILE?.trim();
  const signArgs = ["sign"];
  if (p12File) {
    signArgs.push("--p12-file", p12File);
    if (p12PasswordFile) {
      signArgs.push("--p12-password-file", p12PasswordFile);
    }
  }
  const resourcesDir = path.join(appPath, "Contents", "Resources");
  const targets = [...collectExtraMacMachOBinaries(resourcesDir), appPath];
  for (const target of targets) {
    const result = spawnSync(rcodesignBin, [...signArgs, target], { stdio: "inherit" });
    if (result.status !== 0) {
      throw new Error(
        `rcodesign failed for ${target}: ${result.error ? String(result.error) : `exit ${result.status}`}`,
      );
    }
  }
  console.log(
    `[macos-rcodesign] Signed ${path.basename(appPath)} (${p12File ? "p12" : "ad-hoc"}, ${targets.length} target(s))`,
  );
}

module.exports = async ({ appOutDir, packager }) => {
  const rcodesignBin = process.env.T3CODE_MACOS_RCODESIGN_BIN?.trim();
  if (!rcodesignBin) throw new Error("Missing T3CODE_MACOS_RCODESIGN_BIN for macOS cross-signing");
  signMacAppWithRcodesign(
    path.join(appOutDir, `${packager.appInfo.productFilename}.app`),
    rcodesignBin,
  );
};
