/* oxlint-disable t3code/no-global-process-runtime -- Packaging must compare the build host with the executable target. */
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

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

// afterPack runs before signing and installer creation, against the final ASAR layout.
module.exports = async ({ appOutDir, electronPlatformName, arch, packager }) => {
  if (!["darwin", "win32", "linux"].includes(electronPlatformName)) {
    console.log(`[server-compile-cache] Skipping unsupported target ${electronPlatformName}`);
    return;
  }
  const product = packager.appInfo.productFilename;
  const rcodesignBin = process.env.T3CODE_MACOS_RCODESIGN_BIN?.trim();
  if (electronPlatformName === "darwin" && process.platform === "linux" && rcodesignBin) {
    signMacAppWithRcodesign(path.join(appOutDir, `${product}.app`), rcodesignBin);
  }
  // Generating the cache runs the bundle, and a PR preview's bundle must never run next to signing secrets.
  if (process.env.T3CODE_DESKTOP_UNTRUSTED_BUNDLE === "true") {
    console.log("[server-compile-cache] Skipping untrusted bundle");
    return;
  }
  const targetArch = ["ia32", "x64", "armv7l", "arm64", "universal"][arch];
  const runsWithRosetta =
    electronPlatformName === "darwin" &&
    process.platform === "darwin" &&
    process.arch === "arm64" &&
    targetArch === "x64";
  if (
    electronPlatformName !== process.platform ||
    (targetArch !== process.arch && !runsWithRosetta)
  ) {
    console.log(
      `[server-compile-cache] Skipping unexecutable target ${electronPlatformName}/${targetArch}`,
    );
    return;
  }
  const resources =
    electronPlatformName === "darwin"
      ? path.join(appOutDir, `${product}.app`, "Contents", "Resources")
      : path.join(appOutDir, "resources");
  const executable =
    electronPlatformName === "darwin"
      ? path.join(appOutDir, `${product}.app`, "Contents", "MacOS", product)
      : path.join(
          appOutDir,
          electronPlatformName === "win32" ? `${product}.exe` : packager.executableName,
        );
  const helper = path.join(
    resources,
    "app.asar",
    "apps/desktop/dist-electron/serverCompileCache.cjs",
  );
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
  for (const name of Object.keys(env)) {
    if (name.startsWith("NODE_") || name.startsWith("T3CODE_")) delete env[name];
  }
  const state = fs.mkdtempSync(path.join(os.tmpdir(), "t3-release-cache-"));
  env.T3CODE_HOME = state;
  let result;
  try {
    // Run a script file, not -e: -e defines a global __filename of "[eval]", which
    // @effect/platform-node passes to createRequire and fails on.
    const runner = path.join(state, "prepare-server-compile-cache-runner.cjs");
    fs.writeFileSync(
      runner,
      `require(${JSON.stringify(helper)}).generatePreparedServerCache(${JSON.stringify(resources)}).then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})`,
    );
    result = spawnSync(executable, [runner], { env, encoding: "utf8", timeout: 120000 });
  } finally {
    fs.rmSync(state, { recursive: true, force: true });
  }
  if (result.status !== 0)
    throw new Error(`Server compile cache generation failed: ${result.error || result.stderr}`);
  console.log("[server-compile-cache] Prepared server bytecode with packaged Electron");
};
