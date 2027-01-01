import * as NodeURL from "node:url";

type NumstatBinding = {
  readonly parseNumstatV1?: (input: string) => Uint32Array;
};

let binding: NumstatBinding | undefined;

function loadBinding(): NumstatBinding {
  // Only source builds have a known path from the server module to Cargo's output.
  if (process.env.NAGICODE_NATIVE_NUMSTAT !== "1" || !import.meta.url.endsWith(".ts")) return {};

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

export function nativeNumstatOffsets(input: string): Uint32Array | undefined {
  try {
    binding ??= loadBinding();
    if (!binding.parseNumstatV1) return undefined;
    const offsets = binding.parseNumstatV1(input);
    if (offsets instanceof Uint32Array && offsets.length % 5 === 0) return offsets;
  } catch {
    // A missing or broken optional library stays disabled until the next server start.
  }
  binding = {};
  return undefined;
}
