import type { CompanionNote, ProjectId } from "@t3tools/contracts";

export function privateText(text: string) {
  return /(?:api[-_ ]?key|access[-_ ]?token|secret|bearer\s|密钥|密码|口令|sk-[a-zA-Z0-9_-]{12}|-----BEGIN |(?:passw[o]rd|token)\s*[:=])/i.test(
    text,
  );
}

export function localNotes(text: string) {
  if (privateText(text)) return [];
  return text
    .split(/[。！？\n]|(?<=[.!?])\s+/u)
    .map((line) => line.trim())
    .filter((line) => line.length >= 3 && line.length <= 240 && !line.includes("```"))
    .flatMap((line): Pick<CompanionNote, "kind" | "text">[] => {
      if (
        /^(?:我(?:更?喜欢|偏好|习惯|叫|希望你)|以后(?:都|请)|请?叫我|I (?:like|prefer|usually|am called)|call me )/iu.test(
          line,
        )
      )
        return [{ kind: "preference", text: line }];
      if (
        /^(?:记住|请记住|项目|这个项目|本项目|我们(?:使用|决定|约定)|remember |this project |we (?:use|decided))/iu.test(
          line,
        )
      )
        return [{ kind: "work", text: line }];
      if (/^(?:我们一起|今天我们|we (?:finished|built|completed))/iu.test(line))
        return [{ kind: "experience", text: line }];
      return [];
    })
    .slice(0, 3);
}

function terms(value: string) {
  const parts =
    value
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{Script=Han}]|[\p{L}\d_]+/gu) ?? [];
  return new Set(
    parts.flatMap((part) => (/\p{Script=Han}/u.test(part) ? Array.from(part) : [part])),
  );
}
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, "");
export function mergeNotes(existing: readonly CompanionNote[], incoming: readonly CompanionNote[]) {
  const notes = [...existing];
  for (const note of incoming) {
    if (!note.text.trim() || privateText(note.text) || (note.diary && privateText(note.diary)))
      continue;
    const key = normalize(note.text);
    const index = notes.findIndex(
      (other) =>
        other.projectId === note.projectId &&
        (normalize(other.text) === key || other.id === note.id),
    );
    if (index < 0) notes.push(note);
    else if (!notes[index]!.locked && note.date > notes[index]!.date)
      notes[index] = {
        ...note,
        id: notes[index]!.id,
        favorite: notes[index]!.favorite || note.favorite,
      };
  }
  return notes;
}

function cosine(a: readonly number[], b: readonly number[]) {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0,
    aa = 0,
    bb = 0;
  for (const [i, n] of a.entries()) {
    const x = b[i]!;
    dot += x * n;
    aa += n * n;
    bb += x * x;
  }
  return dot / Math.sqrt(aa * bb) || 0;
}
export function recall(
  notes: readonly CompanionNote[],
  project: ProjectId,
  query: string,
  vectors: readonly (readonly number[])[] = [],
) {
  const tokens = terms(query);
  const matches = notes.flatMap((note, i) => {
    if (note.projectId !== null && note.projectId !== project) return [];
    const words = terms(note.text);
    const hits = Array.from(tokens).filter((word) => words.has(word)).length;
    const similarity = cosine(vectors[0] ?? [], vectors[i + 1] ?? []);
    const score =
      hits / Math.sqrt(Math.max(1, words.size * tokens.size)) +
      (similarity > 0.32 ? similarity : 0) +
      (note.favorite ? 0.1 : 0) +
      (note.kind === "preference" ? 0.12 : 0);
    return score > 0 ? [{ note, score }] : [];
  });
  return matches
    .sort((a, b) => b.score - a.score || b.note.date.localeCompare(a.note.date))
    .slice(0, 6)
    .map((match) => match.note.text);
}
