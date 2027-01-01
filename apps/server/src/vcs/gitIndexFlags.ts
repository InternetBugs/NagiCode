import { indexFlagRanges } from "./nativeGit.ts";

// Strip the "<tag> " prefix. Only fragments retained across calls need a copy.
export function makeIndexEntryReader() {
  const pieces: Uint8Array[] = [];
  return (piece: Uint8Array, complete: boolean) => {
    if (!complete) {
      pieces.push(Buffer.from(piece));
      return undefined;
    }
    if (pieces.length === 0) {
      return Buffer.from(piece.buffer, piece.byteOffset, piece.length).subarray(2);
    }
    pieces.push(piece);
    const entry = Buffer.concat(pieces).subarray(2);
    pieces.length = 0;
    return entry;
  };
}

// A stream chunk can start inside any path, including an ordinary one. Only read
// a new tag after the preceding NUL, even when the tag and path arrive separately.
export function makeIndexFlagScanner(
  mode: keyof typeof indexFlagRanges,
  onPiece: (tag: number, bytes: Uint8Array, complete: boolean) => void,
) {
  const scan = indexFlagRanges[mode];
  let continuing = false;
  let pendingTag: number | undefined;

  return (chunk: Uint8Array) => {
    if (chunk.length === 0) return;
    if (continuing) {
      const end = chunk.indexOf(0);
      if (pendingTag !== undefined) {
        onPiece(pendingTag, end === -1 ? chunk : chunk.subarray(0, end), end !== -1);
      }
      if (end === -1) return;
      pendingTag = undefined;
      chunk = chunk.subarray(end + 1);
    }

    continuing = chunk.length > 0 && chunk[chunk.length - 1] !== 0;
    const ranges = scan(chunk);
    for (let i = 0; i < ranges.length; i += 2) {
      const start = ranges[i]!;
      const end = ranges[i + 1]!;
      const tag = chunk[start]!;
      const complete = end < chunk.length;
      if (!complete) pendingTag = tag;
      onPiece(tag, chunk.subarray(start, end), complete);
    }
  };
}
