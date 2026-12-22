import type { CompanionNote } from "@t3tools/contracts";

export function privateText(text: string) {
  return /(?:api[-_ ]?key|access[-_ ]?token|secret|bearer\s|密钥|密码|口令|sk-[a-zA-Z0-9_-]{12}|-----BEGIN |(?:passw[o]rd|token)\s*[:=])/i.test(
    text,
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
    const index = notes.findIndex((other) => normalize(other.text) === key || other.id === note.id);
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

export function recall(notes: readonly CompanionNote[]) {
  const available = notes.filter((note) => !privateText(note.text));
  const days = new Set(available.map((note) => note.date.slice(0, 10)));
  available.sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.date.localeCompare(a.date));

  // Bound the context sent to the chat model, which chooses relevance for each reply.
  const memories: string[] = [];
  let remaining = 6000;
  for (const note of available.slice(0, 48)) {
    if (note.text.length > remaining) break;
    memories.push(note.text);
    remaining -= note.text.length;
  }
  return { memories, sharedDays: days.size };
}
