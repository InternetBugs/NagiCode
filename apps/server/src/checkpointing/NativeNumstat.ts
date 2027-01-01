import * as NodeURL from "node:url";

type NumstatBinding = {
  readonly parseNumstatV1?: (input: string) => Uint32Array;
};

// Below ~2 KiB (~32 typical files), Node-API call overhead outweighs faster scanning.
const MIN_NATIVE_NUMSTAT_CHARS = 2048;
const MAX_NATIVE_NUMSTAT_CHARS = 0xffff_ffff;

let binding: NumstatBinding | undefined;

function loadBinding(): NumstatBinding {
  // Only source builds have a known path from the server module to Cargo's output.
  if (
    process.env.NAGICODE_NATIVE_NUMSTAT !== "1" ||
    !new URL(import.meta.url).pathname.endsWith(".ts")
  )
    return {};

  // oxlint-disable-next-line t3code/no-global-process-runtime -- Node must load the library for its own platform in this synchronous parser.
  const platform = process.platform;
  const library =
    platform === "win32"
      ? "t3_numstat.dll"
      : platform === "darwin"
        ? "libt3_numstat.dylib"
        : "libt3_numstat.so";
  const url = new URL(`../../../../native/numstat/target/release/${library}`, import.meta.url);
  const addon: { exports: NumstatBinding } = { exports: {} };
  process.dlopen(addon, NodeURL.fileURLToPath(url));
  return addon.exports;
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
