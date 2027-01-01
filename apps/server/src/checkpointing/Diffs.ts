import { isBinaryFormat } from "../vcs/binaryFormatDiff.ts";
import { mapNumstatRows, nativeNumstatOffsets } from "../vcs/nativeGit.ts";

export interface TurnDiffFileSummary {
  readonly path: string;
  readonly previousPath?: string;
  readonly additions: number;
  readonly deletions: number;
}

// Same default locale and options as String.prototype.localeCompare, without rebuilding the
// collator for every comparison.
const pathCollator = new Intl.Collator();

export function parseTurnDiffFilesFromNumstat(numstat: string): ReadonlyArray<TurnDiffFileSummary> {
  const offsets = nativeNumstatOffsets(numstat);
  const files = offsets
    ? mapNumstatRows(numstat, offsets, summarizeFile)
    : parseNumstatInTypeScript(numstat);
  return files.toSorted((left, right) => pathCollator.compare(left.path, right.path));
}

function summarizeFile(
  path: string,
  previousPath: string | undefined,
  additions: string,
  deletions: string,
): TurnDiffFileSummary {
  const binary = additions === "-" || isBinaryFormat(path);
  return {
    path,
    ...(previousPath === undefined ? {} : { previousPath }),
    additions: binary ? 0 : Number(additions),
    deletions: binary ? 0 : Number(deletions),
  };
}

function parseNumstatInTypeScript(numstat: string) {
  const records = numstat.split("\0");
  const files: TurnDiffFileSummary[] = [];

  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]!;
    const counts = /^(\d+|-)\t(\d+|-)\t/.exec(record);
    if (!counts) continue;

    let path = record.slice(counts[0].length);
    let previousPath: string | undefined;
    if (path.length === 0) {
      previousPath = records[index + 1];
      path = records[index + 2] ?? "";
      index += 2;
    }
    if (path.length === 0) continue;

    files.push(summarizeFile(path, previousPath, counts[1]!, counts[2]!));
  }

  return files;
}

export function isGitImport(
  file: TurnDiffFileSummary,
  authoredPaths: ReadonlySet<string> | null,
): boolean {
  return (
    authoredPaths !== null &&
    !authoredPaths.has(file.path) &&
    (file.previousPath === undefined || !authoredPaths.has(file.previousPath))
  );
}
