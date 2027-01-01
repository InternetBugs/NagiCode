import type { ReviewDiffChangeType, ReviewDiffFileStat } from "@t3tools/contracts";
import { isBinaryFormat } from "./binaryFormatDiff.ts";
import { mapNumstatRows, nativeReviewNumstatOffsets } from "./nativeGit.ts";

function rawChangeType(status: string): ReviewDiffChangeType {
  switch (status[0]) {
    case "A":
      return "new";
    case "D":
      return "deleted";
    case "R":
      return status === "R100" ? "rename-pure" : "rename-changed";
    default:
      return "change";
  }
}

export interface ParsedReviewRawMeta {
  readonly oldMode: string;
  readonly newMode: string;
  readonly oldOid: string;
  readonly newOid: string;
  readonly status: string;
}

export interface ParsedReviewNumstat {
  readonly files: ReviewDiffFileStat[];
  readonly rawByPath: ReadonlyMap<string, ParsedReviewRawMeta>;
  // Includes formats like PDFs even when Git reports numeric counts.
  readonly binaryPaths: ReadonlySet<string>;
}

export function parseReviewNumstatWithMeta(stdout: string): ParsedReviewNumstat {
  const rawByPath = new Map<string, ParsedReviewRawMeta>();
  const binaryPaths = new Set<string>();
  const fileStat = (
    path: string,
    previousPath: string | null | undefined,
    additions: string,
    deletions: string,
    status = rawByPath.get(path)?.status,
  ): ReviewDiffFileStat => {
    const binary = additions === "-" || isBinaryFormat(path);
    if (binary) binaryPaths.add(path);
    return {
      path,
      previousPath: previousPath ?? null,
      ...(status === undefined ? {} : { changeType: rawChangeType(status) }),
      additions: binary ? 0 : Number(additions),
      deletions: binary ? 0 : Number(deletions),
    };
  };

  const offsets = nativeReviewNumstatOffsets(stdout);
  if (offsets) {
    const [raw, counts] = offsets;
    for (let i = 0; i < raw.length; i += 8) {
      const path = stdout.slice(raw[i + 6]!, raw[i + 7]!);
      rawByPath.set(path, {
        oldMode: stdout.slice(raw[i]! + 1, raw[i + 1]!),
        newMode: stdout.slice(raw[i + 1]! + 1, raw[i + 2]!),
        oldOid: stdout.slice(raw[i + 2]! + 1, raw[i + 3]!),
        newOid: stdout.slice(raw[i + 3]! + 1, raw[i + 4]!),
        status: stdout.slice(raw[i + 4]! + 1, raw[i + 5]!),
      });
    }
    return { files: mapNumstatRows(stdout, counts, fileStat), rawByPath, binaryPaths };
  }

  const fields = stdout.split("\0");
  const statuses = new Map<string, string>();
  const files: ReviewDiffFileStat[] = [];
  for (let index = 0; index < fields.length; index++) {
    const field = fields[index]!;
    if (field.startsWith(":")) {
      const parts = field.slice(1).split(" ");
      const status = parts[parts.length - 1] ?? "";
      if (/^[RC]/.test(status)) index++;
      const filePath = fields[++index]!;
      statuses.set(filePath, status);
      if (parts.length >= 5) {
        rawByPath.set(filePath, {
          oldMode: parts[0]!,
          newMode: parts[1]!,
          oldOid: parts[2]!,
          newOid: parts[3]!,
          status,
        });
      }
      continue;
    }
    const match = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(field);
    if (!match) continue;
    const previousPath = match[3] === "" ? fields[++index]! : null;
    const filePath = previousPath !== null ? fields[++index]! : match[3]!;
    files.push(fileStat(filePath, previousPath, match[1]!, match[2]!, statuses.get(filePath)));
  }
  return { files, rawByPath, binaryPaths };
}
