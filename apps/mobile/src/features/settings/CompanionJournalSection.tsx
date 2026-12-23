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
import { useGT, T } from "gt-react-native";
import { View } from "react-native";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession, useEnvironmentScope } from "../../state/session";
import { Button } from "../../components/ui/Button";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";
export function CompanionJournalSection({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const [editing, setEditing] = useState<{ id: string; text: string }>();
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
        if (command.type === "save" && result.revision === command.revision + 1)
          setEditing(undefined);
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
    <SettingsSection title={gt`Memories and diary`}>
      <View className="gap-3 p-4">
        <View className="flex-row flex-wrap gap-2">
          <Button
            size="compact"
            label={journal ? gt`Refresh` : gt`Memories`}
            loading={busy}
            onPress={() => run({ type: "read" })}
          />
          {journal && (
            <Button
              size="compact"
              label={diary ? gt`Memories` : gt`Diary`}
              onPress={() => {
                setDiary(!diary);
                setPage(0);
              }}
            />
          )}
        </View>
        {error && (
          <AppText>
            <T>Could not load or save memories. Refresh and try again.</T>
          </AppText>
        )}
        {journal && (
          <>
            {count === 0 && (
              <AppText>{diary ? gt`No diary entries yet` : gt`No memories here yet`}</AppText>
            )}
            {diary
              ? diaries.slice(start, start + 1).map((item) => (
                  <View key={item.id} className="gap-2">
                    <AppText className="text-foreground-muted">
                      {item.day} · {item.author.name}
                    </AppText>
                    <AppText className="font-t3-medium text-lg">
                      {item.title || gt`Diary draft`}
                    </AppText>
                    <AppText>{item.mood}</AppText>
                    <AppText selectable className="leading-7">
                      {item.body}
                    </AppText>
                  </View>
                ))
              : notes.slice(start, start + size).map((note) => (
                  <View key={note.id} className="gap-2 border-t border-border pt-3">
                    <AppText className="text-foreground-muted">
                      {[note.date.slice(0, 10), note.author?.name].filter(Boolean).join(" · ")}
                    </AppText>
                    {editing?.id === note.id ? (
                      <>
                        <AppTextInput
                          multiline
                          maxLength={500}
                          className="min-h-16 rounded-xl bg-secondary p-2"
                          value={editing.text}
                          onChangeText={(text) => setEditing({ id: note.id, text })}
                        />
                        <View className="flex-row gap-2">
                          <Button
                            size="compact"
                            label={gt`Cancel`}
                            onPress={() => setEditing(undefined)}
                          />
                          <Button
                            size="compact"
                            tone="primary"
                            label={gt`Save`}
                            disabled={busy || !editing.text.trim() || note.locked}
                            onPress={() => {
                              run({
                                type: "save",
                                revision: journal.revision,
                                note: { ...note, text: editing.text.trim() },
                              });
                            }}
                          />
                        </View>
                      </>
                    ) : (
                      <>
                        <AppText selectable>{note.text}</AppText>
                        <Button
                          disabled={busy || note.locked}
                          size="compact"
                          tone="text"
                          label={note.locked ? gt`Locked` : gt`Edit memory`}
                          onPress={() => setEditing({ id: note.id, text: note.text })}
                        />
                      </>
                    )}
                  </View>
                ))}
            {count > size && (
              <View className="flex-row justify-between">
                <Button
                  size="compact"
                  disabled={start === 0}
                  label={gt`Previous`}
                  onPress={() => setPage(start / size - 1)}
                />
                <Button
                  size="compact"
                  disabled={start + size >= count}
                  label={gt`Next`}
                  onPress={() => setPage(start / size + 1)}
                />
              </View>
            )}
          </>
        )}
      </View>
      {journal && (
        <SettingsSwitchRow
          icon="pin"
          label={gt`Automatic memory`}
          value={journal.preferences.automatic}
          onValueChange={(automatic) =>
            run({
              type: "settings",
              preferences: { ...journal.preferences, automatic },
              revision: journal.revision,
            })
          }
        />
      )}
    </SettingsSection>
  );
}
