// oxlint-disable-next-line effecttsgo/node-builtin-import -- Packaged native libraries are located with Node path helpers in this synchronous loader.
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

type ReviewOffsets = readonly [raw: Uint32Array, counts: Uint32Array];

type GitBinding = {
  readonly parseNumstatV1?: (input: string) => Uint32Array;
  readonly parseReviewNumstatV1?: (input: string) => ReviewOffsets | null;
  readonly parsePorcelainV2?: (input: string) => Uint32Array | null;
  readonly flaggedIndexRangesV1?: (
    chunk: Uint8Array,
    firstOnly: boolean,
    skippedOnly: boolean,
  ) => Uint32Array;
};

// For short Git outputs the Node-API call costs more than the scan saves.
const MIN_NATIVE_GIT_LENGTH = 2048;
const MAX_NATIVE_GIT_LENGTH = 0xffff_ffff;

let binding: GitBinding | undefined;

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

function loadBinding(): GitBinding {
  const setting = process.env.NAGICODE_NATIVE_NUMSTAT;
  const fromSource = new URL(import.meta.url).pathname.endsWith(".ts");
  // Packaged builds ship the library and enable it unless explicitly disabled; source builds opt in.
  if (setting === "0" || (setting !== "1" && fromSource)) return {};

  // oxlint-disable-next-line t3code/no-global-process-runtime -- Node must load the library for its own platform in this synchronous parser.
  const platform = process.platform;
  // oxlint-disable-next-line t3code/no-global-process-runtime -- Node must load the library for its own platform in this synchronous parser.
  const arch = process.arch;
  for (const candidate of libraryCandidates(platform, arch)) {
    const addon: { exports: GitBinding } = { exports: {} };
    try {
      process.dlopen(addon, candidate);
    } catch {
      continue;
    }
    if (typeof addon.exports.parseNumstatV1 === "function") return addon.exports;
  }
  return {};
}

function nativeParser<T, Input extends string | Uint8Array = string>(
  parse: (addon: GitBinding, input: Input) => T | null | undefined,
  validate: (result: T, input: Input) => boolean,
) {
  let disabled = false;
  return (input: Input): T | undefined => {
    if (disabled || input.length < MIN_NATIVE_GIT_LENGTH || input.length > MAX_NATIVE_GIT_LENGTH) {
      return undefined;
    }
    try {
      binding ??= loadBinding();
      const result = parse(binding, input);
      if (result == null) return undefined;
      if (validate(result, input)) return result;
    } catch {
      // A broken entry point must not disable the other parsers in the same library.
    }
    disabled = true;
    return undefined;
  };
}

// ls-files -v lowercases assume-unchanged entries and uses S/s for skip-worktree.
function indexFlagParser(mode: "first" | "all" | "skipped") {
  const matches = (tag: number) =>
    tag === 83 || tag === 115 || (mode !== "skipped" && tag >= 97 && tag <= 122);

  const native = nativeParser<Uint32Array, Uint8Array>(
    (addon, chunk) => addon.flaggedIndexRangesV1?.(chunk, mode === "first", mode === "skipped"),
    (ranges, chunk) => {
      if (!(ranges instanceof Uint32Array) || ranges.length % 2 !== 0) return false;
      let next = 0;
      for (let i = 0; i < ranges.length; i += 2) {
        const start = ranges[i]!;
        const end = ranges[i + 1]!;
        if (
          start < next ||
          start >= end ||
          end > chunk.length ||
          (start > 0 && chunk[start - 1] !== 0) ||
          !matches(chunk[start]!) ||
          (end < chunk.length && chunk[end] !== 0)
        ) {
          return false;
        }
        next = end + 1;
      }
      return true;
    },
  );

  return (chunk: Uint8Array) => {
    const offsets = native(chunk);
    if (offsets) return offsets;

    const ranges: number[] = [];
    let start = 0;
    while (start < chunk.length) {
      const nul = chunk.indexOf(0, start);
      const end = nul === -1 ? chunk.length : nul;
      if (matches(chunk[start]!)) {
        ranges.push(start, end);
        if (mode === "first") break;
      }
      start = end + 1;
    }
    return ranges;
  };
}

export const indexFlagRanges = {
  first: indexFlagParser("first"),
  all: indexFlagParser("all"),
  skipped: indexFlagParser("skipped"),
};

function hasValidOffsets(offsets: Uint32Array, input: string, next = 0): boolean {
  if (!(offsets instanceof Uint32Array) || offsets.length % 5 !== 0) return false;
  for (let i = 0; i < offsets.length; i += 5) {
    const start = offsets[i]!;
    const tab1 = offsets[i + 1]!;
    const tab2 = offsets[i + 2]!;
    const pathStart = offsets[i + 3]!;
    const end = offsets[i + 4]!;
    if (
      start !== next ||
      tab1 <= start ||
      input[tab1] !== "\t" ||
      tab2 <= tab1 + 1 ||
      input[tab2] !== "\t" ||
      (pathStart !== tab2 + 1 &&
        (pathStart <= tab2 + 2 || input[tab2 + 1] !== "\0" || input[pathStart - 1] !== "\0")) ||
      end <= pathStart ||
      (end !== input.length && input[end] !== "\0")
    ) {
      return false;
    }
    next = end + 1;
  }
  return next >= input.length;
}

export const nativeNumstatOffsets = nativeParser(
  (addon, input) => addon.parseNumstatV1?.(input),
  hasValidOffsets,
);

export const nativePorcelainOffsets = nativeParser(
  (addon, input) => addon.parsePorcelainV2?.(input),
  (rows, input) => {
    if (!(rows instanceof Uint32Array) || rows.length % 3 !== 0) return false;
    let start = 0;
    for (let i = 0; i < rows.length; i += 3) {
      const value = rows[i]!;
      const end = rows[i + 1]!;
      const recordEnd = rows[i + 2]!;
      const kind = input[start];
      const validStart =
        kind === "#" ? value === start : value > start + 1 && input[value - 1] === " ";
      const validEnd =
        kind === "2" ? recordEnd > end + 1 && input[end] === "\0" : recordEnd === end;
      if (
        !validStart ||
        !validEnd ||
        end <= value ||
        (recordEnd !== input.length && input[recordEnd] !== "\0")
      ) {
        return false;
      }
      start = recordEnd + 1;
    }
    return start >= input.length;
  },
);

export const nativeReviewNumstatOffsets = nativeParser(
  (addon, input) => addon.parseReviewNumstatV1?.(input),
  ([raw, counts], input) => {
    if (!(raw instanceof Uint32Array) || raw.length % 8 !== 0) return false;
    let next = 0;
    for (let i = 0; i < raw.length; i += 8) {
      if (raw[i] !== next || input[next] !== ":") return false;
      let field = next + 1;
      for (let j = i + 1; j <= i + 4; j++) {
        const space = raw[j]!;
        if (space <= field || input[space] !== " ") return false;
        field = space + 1;
      }
      const headerEnd = raw[i + 5]!;
      const pathStart = raw[i + 6]!;
      const end = raw[i + 7]!;
      const twoPaths = input[field] === "R" || input[field] === "C";
      if (
        headerEnd <= field ||
        input[headerEnd] !== "\0" ||
        (twoPaths ? pathStart <= headerEnd + 2 : pathStart !== headerEnd + 1) ||
        input[pathStart - 1] !== "\0" ||
        end <= pathStart ||
        (end !== input.length && input[end] !== "\0")
      ) {
        return false;
      }
      next = end + 1;
    }
    return hasValidOffsets(counts, input, next);
  },
);

export function mapNumstatRows<T>(
  input: string,
  offsets: Uint32Array,
  row: (path: string, previousPath: string | undefined, additions: string, deletions: string) => T,
): T[] {
  const files: T[] = [];
  for (let i = 0; i < offsets.length; i += 5) {
    const start = offsets[i]!;
    const tab1 = offsets[i + 1]!;
    const tab2 = offsets[i + 2]!;
    const pathStart = offsets[i + 3]!;
    const end = offsets[i + 4]!;
    // Renames and copies have an extra NUL after the second tab, then oldPath\0newPath.
    const previousPath = pathStart === tab2 + 1 ? undefined : input.slice(tab2 + 2, pathStart - 1);
    files.push(
      row(
        input.slice(pathStart, end),
        previousPath,
        input.slice(start, tab1),
        input.slice(tab1 + 1, tab2),
      ),
    );
  }
  return files;
}
