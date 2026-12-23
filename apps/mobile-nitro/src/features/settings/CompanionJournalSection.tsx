import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  type EnvironmentId,
  type CompanionJournal,
  type CompanionJournalCommand,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { useState } from "react";
import { msg } from "gt-i18n";
import { connectionAtomRuntime } from "../../connection/runtime.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { environmentSession, useEnvironmentScope } from "../../state/server.ts";
import { useMessages } from "../../i18n/messages.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { prompt } from "../../ui/uikit.ts";
import { ActionRow, ToggleRow, TextBlock } from "./controls.tsx";
export function CompanionJournalSection({ environmentId }: { environmentId: EnvironmentId }) {
  const m = useMessages();
  const [journal, setJournal] = useState<CompanionJournal>();
  const [diary, setDiary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [page, setPage] = useState(0);
  const prepared = useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId));
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  if (!write || !manage || Option.isNone(prepared)) return null;
  const run = (command: CompanionJournalCommand) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    void Effect.runPromise(
      companionApi(prepared.value)
        .journal(command)
        .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
    ).then(
      (result) => {
        setJournal(result);
        setBusy(false);
      },
      () => {
        setError(true);
        setBusy(false);
      },
    );
  };
  const notes = [...(journal?.notes ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const diaries = [...(journal?.diaries ?? [])].sort((a, b) => b.day.localeCompare(a.day));
  const size = diary ? 1 : 5;
  const count = (diary ? diaries : notes).length;
  const start = Math.min(page, Math.max(0, Math.ceil(count / size) - 1)) * size;

  return (
    <GroupedSection title={m(msg("Memories and diary"))}>
      <ActionRow
        icon="book"
        title={journal ? m(msg("Refresh")) : m(msg("Memories"))}
        busy={busy}
        onPress={() => run({ type: "read" })}
      />
      {error && (
        <TextBlock
          tone="danger"
          lines={[m(msg("Could not load or save memories. Refresh and try again."))]}
        />
      )}
      {journal && (
        <>
          <ToggleRow
            title={m(msg("Automatic memory"))}
            value={journal.preferences.automatic}
            disabled={busy}
            onChange={(automatic) =>
              run({
                type: "settings",
                preferences: { ...journal.preferences, automatic },
                revision: journal.revision,
              })
            }
          />
          <ActionRow
            icon="book"
            title={diary ? m(msg("Memories")) : m(msg("Diary"))}
            onPress={() => {
              setPage(0);
              setDiary(!diary);
            }}
          />
          {count === 0 && (
            <TextBlock
              lines={[diary ? m(msg("No diary entries yet")) : m(msg("No memories here yet"))]}
            />
          )}
          {diary
            ? diaries
                .slice(start, start + 1)
                .map((entry) => (
                  <TextBlock
                    key={entry.id}
                    title={entry.title || m(msg("Diary draft"))}
                    lines={[entry.day, entry.author.name, entry.mood, entry.body]}
                  />
                ))
            : notes.slice(start, start + size).map((note) => (
                <ActionRow
                  key={note.id}
                  icon={note.locked ? "lock" : "pencil"}
                  title={note.text}
                  disabled={busy || note.locked}
                  onPress={() => {
                    void prompt({
                      title: m(msg("Edit memory")),
                      initialValue: note.text,
                      confirmText: m(msg("Save")),
                    }).then((text) => {
                      if (text?.trim() && text.length <= 500)
                        run({
                          type: "save",
                          note: { ...note, text: text.trim() },
                          revision: journal.revision,
                        });
                    });
                  }}
                />
              ))}
          {start > 0 && (
            <ActionRow
              icon="chevron.left"
              title={m(msg("Previous"))}
              onPress={() => setPage(start / size - 1)}
            />
          )}
          {start + size < count && (
            <ActionRow
              icon="chevron.right"
              title={m(msg("Next"))}
              onPress={() => setPage(start / size + 1)}
            />
          )}
        </>
      )}
    </GroupedSection>
  );
}
