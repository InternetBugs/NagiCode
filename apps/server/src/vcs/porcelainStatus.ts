import { nativePorcelainOffsets } from "./nativeGit.ts";

// Paths can contain spaces, including immediately after the last field separator.
const PORCELAIN_V2_FIELDS_BEFORE_PATH: Record<string, number> = {
  "1": 8,
  "2": 9,
  u: 10,
  "?": 1,
  "!": 1,
};

export function parsePorcelainStatus(stdout: string) {
  const headers: string[] = [];
  const paths = new Set<string>();
  const untrackedRoots: string[] = [];
  let hasWorkingTreeChanges = false;
  const addChange = (path: string, untracked: boolean, originalPath: string | undefined) => {
    hasWorkingTreeChanges = true;
    if (path) {
      paths.add(path);
      if (untracked) untrackedRoots.push(path);
    }
    // The source of a rename must stay selectable when committing only some files.
    if (originalPath) paths.add(originalPath);
  };

  const offsets = nativePorcelainOffsets(stdout);
  if (offsets) {
    let start = 0;
    for (let i = 0; i < offsets.length; i += 3) {
      const end = offsets[i + 1]!;
      const recordEnd = offsets[i + 2]!;
      const value = stdout.slice(offsets[i]!, end);
      if (stdout[start] === "#") {
        headers.push(value);
      } else {
        const original = recordEnd === end ? undefined : stdout.slice(end + 1, recordEnd);
        addChange(value, stdout[start] === "?", original);
      }
      start = recordEnd + 1;
    }
  } else {
    const records = stdout.split("\0");
    for (let index = 0; index < records.length; index++) {
      const line = records[index]!;
      if (line.length === 0) continue;
      if (line.startsWith("#")) {
        headers.push(line);
        continue;
      }
      const fields = PORCELAIN_V2_FIELDS_BEFORE_PATH[line[0]!];
      const path = fields === undefined ? "" : line.split(" ").slice(fields).join(" ");
      const original = line.startsWith("2 ") ? records[++index] : undefined;
      addChange(path, line.startsWith("? "), original);
    }
  }
  return { headers, paths, untrackedRoots, hasWorkingTreeChanges };
}
