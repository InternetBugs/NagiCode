// oxlint-disable-next-line effecttsgo/node-builtin-import -- Packaged native libraries are located with Node path helpers in this synchronous loader.
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

type NumstatBinding = {
  readonly parseNumstatV1?: (input: string) => Uint32Array;
};

// Below ~2 KiB (~32 typical files), Node-API call overhead outweighs faster scanning.
const MIN_NATIVE_NUMSTAT_CHARS = 2048;
const MAX_NATIVE_NUMSTAT_CHARS = 0xffff_ffff;

let binding: NumstatBinding | undefined;

function libraryName(platform: NodeJS.Platform): string {
  return platform === "win32"
    ? "t3_numstat.dll"
    : platform === "darwin"
      ? "libt3_numstat.dylib"
      : "libt3_numstat.so";
}

function libraryCandidates(platform: NodeJS.Platform, arch: string): string[] {
  const library = libraryName(platform);
  const platformKey = `${platform}-${arch}`;
  const candidates = [
    NodeURL.fileURLToPath(
      new URL(`../../../../native/numstat/target/release/${library}`, import.meta.url),
    ),
  ];
  // Packaged builds stage the library beside the CLI executable or in the desktop resources directory.
  const roots: string[] = [];
  const resourcesPath = (process as { resourcesPath?: unknown }).resourcesPath;
  if (typeof resourcesPath === "string" && resourcesPath.length > 0) roots.push(resourcesPath);
  roots.push(NodePath.dirname(process.execPath));
  if (typeof import.meta.dirname === "string") roots.push(import.meta.dirname);
  for (const root of roots) {
    candidates.push(NodePath.join(root, "native-numstat", platformKey, library));
    candidates.push(NodePath.join(root, "native-numstat", library));
  }
  return candidates;
}

function loadBinding(): NumstatBinding {
  const setting = process.env.NAGICODE_NATIVE_NUMSTAT;
  const fromSource = new URL(import.meta.url).pathname.endsWith(".ts");
  // Packaged builds ship the library and enable it unless explicitly disabled; source builds opt in.
  if (setting === "0" || (setting !== "1" && fromSource)) return {};

  // oxlint-disable-next-line t3code/no-global-process-runtime -- Node must load the library for its own platform in this synchronous parser.
  const platform = process.platform;
  // oxlint-disable-next-line t3code/no-global-process-runtime -- Node must load the library for its own platform in this synchronous parser.
  const arch = process.arch;
  for (const candidate of libraryCandidates(platform, arch)) {
    const addon: { exports: NumstatBinding } = { exports: {} };
    try {
      process.dlopen(addon, candidate);
    } catch {
      continue;
    }
    if (typeof addon.exports.parseNumstatV1 === "function") return addon.exports;
  }
  return {};
}

function hasValidOffsets(offsets: Uint32Array, inputLength: number): boolean {
  if (offsets.length % 5 !== 0) return false;
  let prevEnd = 0;
  for (let i = 0; i < offsets.length; i += 5) {
    const start = offsets[i]!;
    const tab1 = offsets[i + 1]!;
    const tab2 = offsets[i + 2]!;
    const pathStart = offsets[i + 3]!;
    const end = offsets[i + 4]!;
    if (
      start < prevEnd ||
      tab1 <= start ||
      tab2 <= tab1 + 1 ||
      (pathStart !== tab2 + 1 && pathStart < tab2 + 2) ||
      end <= pathStart ||
      end > inputLength
    ) {
      return false;
    }
    prevEnd = end;
  }
  return true;
}

export function nativeNumstatOffsets(input: string): Uint32Array | undefined {
  if (input.length < MIN_NATIVE_NUMSTAT_CHARS || input.length > MAX_NATIVE_NUMSTAT_CHARS) {
    return undefined;
  }
  try {
    binding ??= loadBinding();
    if (!binding.parseNumstatV1) return undefined;
    const offsets = binding.parseNumstatV1(input);
    if (offsets instanceof Uint32Array && hasValidOffsets(offsets, input.length)) return offsets;
  } catch {
    // A missing or broken optional library stays disabled until the next server start.
  }
  binding = {};
  return undefined;
}
