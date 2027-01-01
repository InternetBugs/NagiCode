// oxlint-disable-next-line effecttsgo/node-builtin-import -- Packaged native libraries are located with Node path helpers in this synchronous loader.
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

export interface NativeDiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
}

export type NativeDiffOutcome =
  | { readonly kind: "patched"; readonly hunks: NativeDiffHunk[] }
  | { readonly kind: "aborted" }
  | { readonly kind: "unavailable" };

export interface NativeDiffOptions {
  readonly context?: number;
  readonly maxEditLength?: number;
}

type LineDiffBinding = {
  readonly lineDiffRunsV1?: (before: string, after: string, maxEdits: number) => Uint32Array | null;
};

const KIND_COMMON = 0;
const KIND_ADDED = 1;
const KIND_REMOVED = 2;
const DEFAULT_CONTEXT = 4;
const MAX_EDITS_LIMIT = 0xffff_ffff;
const NO_NEWLINE_MARKER = "\\ No newline at end of file";

let binding: LineDiffBinding | undefined;

function libraryName(platform: NodeJS.Platform): string {
  return platform === "win32"
    ? "t3_diff.dll"
    : platform === "darwin"
      ? "libt3_diff.dylib"
      : "libt3_diff.so";
}

function libraryCandidates(platform: NodeJS.Platform, arch: string): string[] {
  const library = libraryName(platform);
  const platformKey = `${platform}-${arch}`;
  const candidates = [
    NodeURL.fileURLToPath(
      new URL(`../../../native/diff/target/release/${library}`, import.meta.url),
    ),
  ];
  // Packaged builds stage the library beside the CLI executable or in the desktop resources directory.
  const roots: string[] = [];
  const resourcesPath = (process as { resourcesPath?: unknown }).resourcesPath;
  if (typeof resourcesPath === "string" && resourcesPath.length > 0) roots.push(resourcesPath);
  roots.push(NodePath.dirname(process.execPath));
  if (typeof import.meta.dirname === "string") roots.push(import.meta.dirname);
  for (const root of roots) {
    candidates.push(NodePath.join(root, "native-diff", platformKey, library));
    candidates.push(NodePath.join(root, "native-diff", library));
  }
  return candidates;
}

function loadBinding(): LineDiffBinding {
  const setting = process.env.NAGICODE_NATIVE_DIFF;
  const fromSource = new URL(import.meta.url).pathname.endsWith(".ts");
  // Packaged builds ship the library and enable it unless explicitly disabled; source builds opt in.
  if (setting === "0" || (setting !== "1" && fromSource)) return {};

  // oxlint-disable-next-line t3code/no-global-process-runtime -- Node must load the library for its own platform in this synchronous diff.
  const platform = process.platform;
  // oxlint-disable-next-line t3code/no-global-process-runtime -- Node must load the library for its own platform in this synchronous diff.
  const arch = process.arch;
  for (const candidate of libraryCandidates(platform, arch)) {
    const addon: { exports: LineDiffBinding } = { exports: {} };
    try {
      process.dlopen(addon, candidate);
    } catch {
      continue;
    }
    if (typeof addon.exports.lineDiffRunsV1 === "function") return addon.exports;
  }
  return {};
}

// Line tokens keep their trailing `\n`, so a final line without one stays its own token.
function lineSpans(text: string): number[] {
  const spans: number[] = [];
  let start = 0;
  while (start < text.length) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? text.length : newline + 1;
    spans.push(start, end);
    start = end;
  }
  return spans;
}

function lineAt(text: string, spans: ReadonlyArray<number>, index: number): string {
  return text.slice(spans[index * 2]!, spans[index * 2 + 1]!);
}

type Component =
  | { readonly kind: "common"; readonly oldStart: number; readonly count: number }
  | { readonly kind: "removed"; readonly oldStart: number; readonly count: number }
  | { readonly kind: "added"; readonly newStart: number; readonly count: number };

function componentsFromRuns(
  runs: Uint32Array,
  oldLines: number,
  newLines: number,
): Component[] | undefined {
  if (runs.length % 2 !== 0) return undefined;
  const components: Component[] = [];
  let oldPos = 0;
  let newPos = 0;
  for (let i = 0; i < runs.length; i += 2) {
    const kind = runs[i]!;
    const count = runs[i + 1]!;
    if (kind === KIND_COMMON) {
      components.push({ kind: "common", oldStart: oldPos, count });
      oldPos += count;
      newPos += count;
    } else if (kind === KIND_REMOVED) {
      components.push({ kind: "removed", oldStart: oldPos, count });
      oldPos += count;
    } else if (kind === KIND_ADDED) {
      components.push({ kind: "added", newStart: newPos, count });
      newPos += count;
    } else {
      return undefined;
    }
  }
  return oldPos === oldLines && newPos === newLines ? components : undefined;
}

// Mirrors jsdiff's diffLinesResultToPatch so hunks match the shape formatPatch expects.
function buildHunks(
  before: string,
  after: string,
  runs: Uint32Array,
  context: number,
): NativeDiffHunk[] | undefined {
  const oldSpans = lineSpans(before);
  const newSpans = lineSpans(after);
  const components = componentsFromRuns(runs, oldSpans.length / 2, newSpans.length / 2);
  if (components === undefined) return undefined;
  const linesOf = (component: Component, from: number, to: number): string[] => {
    const lines: string[] = [];
    for (let index = from; index < to; index++) {
      lines.push(
        component.kind === "added"
          ? lineAt(after, newSpans, component.newStart + index)
          : lineAt(before, oldSpans, component.oldStart + index),
      );
    }
    return lines;
  };

  const hunks: NativeDiffHunk[] = [];
  let oldLine = 1;
  let newLine = 1;
  let oldRangeStart = 0;
  let newRangeStart = 0;
  let current: string[] = [];

  for (let i = 0; i < components.length; i++) {
    const component = components[i]!;
    if (component.kind === "added" || component.kind === "removed") {
      if (oldRangeStart === 0) {
        const previous = components[i - 1];
        oldRangeStart = oldLine;
        newRangeStart = newLine;
        if (previous !== undefined) {
          current =
            context > 0
              ? linesOf(previous, Math.max(0, previous.count - context), previous.count).map(
                  (line) => " " + line,
                )
              : [];
          oldRangeStart -= current.length;
          newRangeStart -= current.length;
        }
      }
      const prefix = component.kind === "added" ? "+" : "-";
      for (const line of linesOf(component, 0, component.count)) current.push(prefix + line);
      if (component.kind === "added") newLine += component.count;
      else oldLine += component.count;
      continue;
    }
    if (oldRangeStart !== 0) {
      if (component.count <= context * 2 && i < components.length - 1) {
        for (const line of linesOf(component, 0, component.count)) current.push(" " + line);
      } else {
        const contextSize = Math.min(component.count, context);
        for (const line of linesOf(component, 0, contextSize)) current.push(" " + line);
        hunks.push({
          oldStart: oldRangeStart,
          oldLines: oldLine - oldRangeStart + contextSize,
          newStart: newRangeStart,
          newLines: newLine - newRangeStart + contextSize,
          lines: current,
        });
        oldRangeStart = 0;
        newRangeStart = 0;
        current = [];
      }
    }
    oldLine += component.count;
    newLine += component.count;
  }
  if (oldRangeStart !== 0) {
    hunks.push({
      oldStart: oldRangeStart,
      oldLines: oldLine - oldRangeStart,
      newStart: newRangeStart,
      newLines: newLine - newRangeStart,
      lines: current,
    });
  }

  for (const hunk of hunks) {
    for (let i = 0; i < hunk.lines.length; i++) {
      const line = hunk.lines[i]!;
      if (line.endsWith("\n")) {
        hunk.lines[i] = line.slice(0, -1);
      } else {
        hunk.lines.splice(i + 1, 0, NO_NEWLINE_MARKER);
        i++;
      }
    }
  }
  return hunks;
}

export function nativeLineDiffHunks(
  before: string,
  after: string,
  options: NativeDiffOptions = {},
): NativeDiffOutcome {
  const context = options.context ?? DEFAULT_CONTEXT;
  const maxEditLength = options.maxEditLength ?? Number.POSITIVE_INFINITY;
  try {
    binding ??= loadBinding();
    const lineDiff = binding.lineDiffRunsV1;
    if (lineDiff === undefined) return { kind: "unavailable" };
    const runs = lineDiff(before, after, Math.min(maxEditLength, MAX_EDITS_LIMIT));
    if (runs === null) return { kind: "aborted" };
    if (!(runs instanceof Uint32Array)) throw new Error("native diff returned no runs");
    const hunks = buildHunks(before, after, runs, context);
    if (hunks === undefined) throw new Error("native diff returned invalid runs");
    return { kind: "patched", hunks };
  } catch {
    // A missing or broken optional library stays disabled until the next server start.
    binding = {};
    return { kind: "unavailable" };
  }
}
