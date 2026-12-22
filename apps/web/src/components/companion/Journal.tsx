import { useAtom, useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  CompanionNote,
  type CompanionJournal,
  type CompanionJournalCommand,
  type CompanionJournalStatus,
  type CompanionPreferences,
  type EnvironmentId,
  type ProjectId,
  type ThreadId,
} from "@t3tools/contracts";
import { groupBy } from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { AsyncResult, Atom } from "effect/reactivity";
import { T, useGT } from "gt-react";
import {
  DownloadIcon,
  HeartIcon,
  LockIcon,
  LockOpenIcon,
  PencilIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";

import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { randomUUID } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentSessionId, usePreparedConnection } from "~/state/session";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

export type Conversation = { projectId: ProjectId; threadId: ThreadId | null };
type PreparedConnection = NonNullable<
  Option.Option.Value<ReturnType<typeof usePreparedConnection>>
>;

const decodeImport = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(CompanionNote)));
const useReminders = create<Record<string, CompanionPreferences>>(() => ({}));
const idleStatus = Atom.make(AsyncResult.initial<CompanionJournalStatus>());

// The settings route unmounts the journal while the environment reconnects.
const memoryDraftAtom = Atom.family((_key: string) =>
  Atom.make<{ text: string; editing?: CompanionNote; projectOnly?: boolean }>({ text: "" }).pipe(
    Atom.setIdleTTL(5 * 60_000),
  ),
);

function useJournalStatus(environmentId: EnvironmentId, enabled: boolean) {
  const supported = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => config?.environment.capabilities.companionJournalSync === true,
  );
  const result = useAtomValue(
    enabled && supported
      ? serverEnvironment.companionJournal({ environmentId, input: {} })
      : idleStatus,
  );
  return {
    status: AsyncResult.getOrElse(result, () => null),
    live: supported && !AsyncResult.isFailure(result),
  };
}

export function useReminder(environmentId: EnvironmentId, threadId: string, enabled: boolean) {
  const { status, live } = useJournalStatus(environmentId, enabled);
  const cached = useReminders((state) => state[environmentId]);
  const { reminders, intervalMinutes, quietStart, quietEnd } = status?.preferences ?? cached ?? {};
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const [bubble, setBubble] = useState<string>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Hosts without journal subscriptions serve preferences over HTTP.
  useEffect(() => {
    if (!enabled || !prepared || live || cached) return;
    const request = new AbortController();
    void runEnvironmentRequest(companionApi(prepared).preferences(), {
      signal: request.signal,
    })
      .then((loaded) => useReminders.setState({ [environmentId]: loaded }))
      .catch(() => undefined);
    return () => request.abort();
  }, [enabled, prepared, live, cached, environmentId]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Own the reminder and dismissal timers for the current thread only.
  useEffect(() => {
    if (
      !enabled ||
      !reminders ||
      !intervalMinutes ||
      quietStart === undefined ||
      quietEnd === undefined
    )
      return;
    let dismiss: number | undefined;
    const timer = window.setInterval(() => {
      const hour = new Date().getHours();
      const quiet =
        quietStart > quietEnd
          ? hour >= quietStart || hour < quietEnd
          : hour >= quietStart && hour < quietEnd;
      if (document.hidden || !document.hasFocus() || quiet) return;
      setBubble(threadId);
      dismiss = window.setTimeout(() => setBubble(undefined), 12_000);
    }, intervalMinutes * 60_000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(dismiss);
    };
  }, [reminders, intervalMinutes, quietStart, quietEnd, enabled, threadId]);
  return enabled && bubble === threadId && reminders;
}

async function runJournalCommand(
  prepared: PreparedConnection,
  command: CompanionJournalCommand,
): Promise<{ ok: true; result: CompanionJournal } | { ok: false; refreshed?: CompanionJournal }> {
  try {
    const result = await runEnvironmentRequest(companionApi(prepared).journal(command));
    return { ok: true, result };
  } catch {
    if ("revision" in command) {
      const refreshed = await runEnvironmentRequest(
        companionApi(prepared).journal({ type: "read" }),
      ).catch(() => undefined);
      return refreshed ? { ok: false, refreshed } : { ok: false };
    }
    return { ok: false };
  }
}

async function decodeNotesFile(file: File): Promise<readonly CompanionNote[]> {
  const data = await file.text();
  return decodeImport(data);
}

function Options({
  journal,
  disabled,
  save,
}: {
  journal: CompanionJournalStatus;
  disabled: boolean;
  save: (preferences: CompanionPreferences, onSaved: () => void) => void;
}) {
  const gt = useGT();
  const [changes, setChanges] = useState<Partial<CompanionPreferences>>({});
  const draft = { ...journal.preferences, ...changes };
  const dirty = Object.keys(changes).length > 0;
  const discard = () => setChanges({});
  const change = <K extends keyof CompanionPreferences>(
    field: K,
    value: CompanionPreferences[K],
  ) => {
    const next = { ...changes, [field]: value };
    if (value === journal.preferences[field]) delete next[field];
    setChanges(next);
  };

  const numericFields = [
    ["dailyCalls", gt`Daily memory extraction requests`, 0, 500],
    ["dailyTokens", gt`Daily token budget`, 0, 1_000_000],
    ["intervalMinutes", gt`Break reminder interval (minutes)`, 1, 1440],
    ["quietStart", gt`Quiet hours start (0–23)`, 0, 23],
    ["quietEnd", gt`Quiet hours end (0–23)`, 0, 23],
  ] as const;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(draft, discard);
      }}
    >
      <SettingsRow
        title={gt`Automatic memory`}
        description={gt`Let the active chat model extract durable preferences and write short diary notes.`}
        control={
          <Switch
            disabled={disabled}
            checked={draft.automatic}
            onCheckedChange={(automatic) => change("automatic", automatic)}
          />
        }
      />
      <SettingsRow
        title={gt`Break reminders`}
        description={gt`Show a gentle reminder on the portrait after sustained activity.`}
        control={
          <Switch
            disabled={disabled}
            checked={draft.reminders}
            onCheckedChange={(reminders) => change("reminders", reminders)}
          />
        }
      />
      {numericFields.map(([field, label, min, max]) => (
        <SettingsRow
          key={field}
          title={label}
          control={
            <div className="w-28">
              <Input
                size="sm"
                type="number"
                min={min}
                max={max}
                required
                disabled={disabled}
                value={draft[field]}
                onChange={(event) => change(field, Number(event.target.value))}
              />
            </div>
          }
        />
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{gt`Requests today (UTC) · ${{ count: journal.calls }}`}</span>
          <span>{gt`Tokens today (estimated) · ${{ count: journal.tokens }}`}</span>
        </div>
        <div className="flex items-center gap-2">
          {dirty && (
            <Button size="sm" type="button" variant="ghost" disabled={disabled} onClick={discard}>
              <T>Discard</T>
            </Button>
          )}
          <Button size="sm" type="submit" disabled={disabled || !dirty}>
            <T>Save</T>
          </Button>
        </div>
      </div>
    </form>
  );
}

function localDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function exportJournal(notes: readonly CompanionNote[]) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(notes, null, 2)], { type: "application/json" }),
  );
  link.download = "companion-memories.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Journal({
  environmentId,
  conversation,
  projectLabel,
  address,
}: {
  environmentId: EnvironmentId;
  conversation?: Conversation | undefined;
  projectLabel?: string | undefined;
  address: string;
}) {
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const gt = useGT();
  const importInput = useRef<HTMLInputElement>(null);
  const [journal, setJournal] = useState<CompanionJournal>();
  const { status } = useJournalStatus(environmentId, true);
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [diary, setDiary] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<"project" | "all">(
    conversation ? "project" : "all",
  );
  const sessionId = useEnvironmentSessionId(environmentId);
  const [entry, setEntry] = useAtom(
    memoryDraftAtom(JSON.stringify([environmentId, sessionId, conversation?.projectId ?? null])),
  );
  const { editing, text: draft, projectOnly = !!conversation } = entry;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [wholeProject, setWholeProject] = useState(!conversation?.threadId);
  const [pending, setPending] = useState(false);
  const error = gt`Could not load or save memories`;
  const conflict = gt`Memories changed or the entry was rejected. Review and retry.`;
  const loadedRevision = journal?.revision;
  const remoteRevision = journal && status?.revision;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Only fetch entries for an open journal whose snapshot is behind the host.
  useEffect(() => {
    if (!prepared || pending) return;
    if (
      loadedRevision !== undefined &&
      (remoteRevision === undefined || remoteRevision <= loadedRevision)
    )
      return;
    const task = new AbortController();
    const load = () => {
      void runEnvironmentRequest(companionApi(prepared).journal({ type: "read" }), {
        signal: task.signal,
      })
        .then((loaded) => {
          if (!task.signal.aborted) setJournal(loaded);
        })
        .catch(() => {
          if (task.signal.aborted) return;
          toastManager.add({ type: "error", title: error });
          window.addEventListener("focus", load, { once: true, signal: task.signal });
        });
    };
    load();
    return () => task.abort();
  }, [prepared, pending, loadedRevision, remoteRevision, error]);

  const reset = () => setEntry({ text: "", projectOnly });

  const execute = (command: CompanionJournalCommand, onSaved?: () => void) => {
    if (!prepared || pending) return;
    setPending(true);
    void runJournalCommand(prepared, command).then((outcome) => {
      setPending(false);
      if (!outcome.ok) {
        const stale =
          "revision" in command &&
          outcome.refreshed &&
          outcome.refreshed.revision !== command.revision;
        toastManager.add({ type: "error", title: stale ? conflict : error });
        if (outcome.refreshed) setJournal(outcome.refreshed);
        return;
      }
      const { result } = outcome;
      setJournal(result);
      useReminders.setState({ [environmentId]: result.preferences });
      if ("revision" in command && result.revision !== command.revision + 1) {
        toastManager.add({ type: "error", title: conflict });
        return;
      }
      onSaved?.();
      if (command.type === "import" || command.type === "history") {
        toastManager.add({ type: "success", title: gt`Import complete` });
      }
    });
  };

  const revision = loadedRevision ?? 0;
  const save = (note: CompanionNote, onSaved?: () => void) =>
    execute({ type: "save", note, revision }, onSaved);
  const current =
    editing &&
    journal?.notes.find((note) => note.id === editing.id && note.projectId === editing.projectId);
  const editConflict =
    editing &&
    (!current ||
      current.locked ||
      current.text !== editing.text ||
      current.diary !== editing.diary);

  const visible = (journal?.notes ?? []).filter((note) =>
    conversation && scopeFilter === "project"
      ? note.projectId === null || note.projectId === conversation.projectId
      : true,
  );
  const filtered = visible
    .filter(
      (note) =>
        (!favorites || note.favorite) &&
        (!day || localDate(new Date(note.date)) === day) &&
        (note.text.toLowerCase().includes(search.toLowerCase()) ||
          (diary && note.diary?.toLowerCase().includes(search.toLowerCase()))),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const days = groupBy(filtered, (note) => localDate(new Date(note.date)));

  if (!journal) {
    return (
      <div className="rounded-xl border border-border/70 bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
        <T>Loading memories…</T>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SettingsSection
        id="companion-journal"
        title={gt`Memories and diary`}
        headerAction={
          <ToggleGroup
            aria-label={gt`Journal view`}
            variant="segmented"
            value={[diary ? "diary" : "memories"]}
            onValueChange={(next) => {
              if (next[0] === "diary") setDiary(true);
              if (next[0] === "memories") setDiary(false);
            }}
          >
            <Toggle value="memories">
              <T>Memories</T>
            </Toggle>
            <Toggle value="diary">
              <T>Diary</T>
            </Toggle>
          </ToggleGroup>
        }
      >
        <fieldset className="grid min-w-0 gap-4 p-3 sm:p-4" disabled={pending}>
          {!diary && (
            <form
              className="space-y-2.5 rounded-xl border border-border/70 bg-muted/20 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!draft.trim() || editConflict) return;
                const projectId = projectOnly && conversation ? conversation.projectId : null;
                save(
                  {
                    ...(current ?? {
                      id: randomUUID(),
                      favorite: false,
                      locked: false,
                      kind: projectId ? "work" : "preference",
                      projectId,
                    }),
                    text: draft.trim(),
                    date: new Date().toISOString(),
                  },
                  reset,
                );
              }}
            >
              <Textarea
                rows={2}
                maxLength={500}
                placeholder={gt`What should I remember?`}
                value={draft}
                onChange={(event) => setEntry({ ...entry, text: event.target.value })}
              />
              {editConflict && (
                <p role="alert" className="text-xs text-destructive">
                  <T>This memory changed or was deleted. Copy your draft before canceling.</T>
                </p>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {conversation && !editing && (
                  <label className="me-auto flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      checked={projectOnly}
                      onCheckedChange={(checked) => setEntry({ ...entry, projectOnly: checked })}
                    />
                    <span>
                      {projectLabel ? (
                        gt`Only for ${{ project: projectLabel }}`
                      ) : (
                        <T>This project only</T>
                      )}
                    </span>
                  </label>
                )}
                {editing && (
                  <Button size="sm" type="button" variant="ghost" onClick={reset}>
                    <T>Cancel</T>
                  </Button>
                )}
                <Button size="sm" type="submit" disabled={!draft.trim() || editConflict}>
                  {editing ? <T>Update memory</T> : <T>Save memory</T>}
                </Button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-44 flex-1">
              <Input
                size="sm"
                type="search"
                placeholder={gt`Search memories`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="w-40">
              <Input
                size="sm"
                type="date"
                aria-label={gt`Diary date`}
                value={day}
                onChange={(event) => setDay(event.target.value)}
              />
            </div>
            <Button
              size="sm"
              variant={favorites ? "secondary" : "outline"}
              aria-pressed={favorites}
              onClick={() => setFavorites(!favorites)}
            >
              <HeartIcon />
              <T>Favorites</T>
            </Button>
            {conversation && (
              <ToggleGroup
                aria-label={gt`Memory scope`}
                variant="segmented"
                value={[scopeFilter]}
                onValueChange={(next) => {
                  if (next[0] === "project" || next[0] === "all") setScopeFilter(next[0]);
                }}
              >
                <Toggle value="project">
                  <T>This project</T>
                </Toggle>
                <Toggle value="all">
                  <T>All</T>
                </Toggle>
              </ToggleGroup>
            )}
          </div>

          {filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              <T>No memories here yet</T>
            </p>
          ) : (
            <div className="space-y-4">
              {Object.entries(days).map(([date, notes]) => (
                <section key={date} className="grid gap-2">
                  <h4 className="font-mono text-xs text-muted-foreground">{date}</h4>
                  {diary ? (
                    <article
                      data-companion-diary-card=""
                      className="space-y-3 rounded-xl p-4 text-sm leading-7 text-foreground/95"
                    >
                      {notes?.toReversed().map((note, index) => (
                        <p
                          className="whitespace-pre-wrap wrap-anywhere"
                          key={JSON.stringify([note.projectId, note.id])}
                        >
                          {note.diary ||
                            (index > 0
                              ? gt`I also noted “${{ memory: note.text }}”`
                              : address
                                ? gt`Today ${{ address }} told me, “${{ memory: note.text }}”`
                                : gt`I want to remember this today. “${{ memory: note.text }}”`)}
                        </p>
                      ))}
                    </article>
                  ) : (
                    notes?.map((note) => (
                      <article
                        key={JSON.stringify([note.projectId, note.id])}
                        className="space-y-2 rounded-xl border border-border/70 bg-background/80 p-3.5 text-sm"
                      >
                        <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere text-foreground">
                          {note.text}
                        </p>
                        <div className="flex items-center justify-end gap-1">
                          <span className="me-auto text-xs text-muted-foreground">
                            {note.projectId ? (
                              <T>Project</T>
                            ) : note.kind === "experience" ? (
                              <T>Shared experience</T>
                            ) : (
                              <T>Personal</T>
                            )}
                          </span>
                          <Button
                            size="icon-xs"
                            variant="ghost-muted"
                            aria-label={gt`Favorite memory`}
                            aria-pressed={note.favorite}
                            onClick={() => save({ ...note, favorite: !note.favorite })}
                          >
                            <HeartIcon fill={note.favorite ? "currentColor" : "none"} />
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost-muted"
                            aria-label={note.locked ? gt`Unlock memory` : gt`Lock memory`}
                            onClick={() => save({ ...note, locked: !note.locked })}
                          >
                            {note.locked ? <LockIcon /> : <LockOpenIcon />}
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost-muted"
                            disabled={note.locked}
                            aria-label={gt`Edit memory`}
                            onClick={() =>
                              setEntry({ editing: note, text: note.text, projectOnly })
                            }
                          >
                            <PencilIcon />
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost-destructive"
                            disabled={note.locked}
                            aria-label={gt`Delete memory`}
                            onClick={() =>
                              execute(
                                {
                                  type: "delete",
                                  id: note.id,
                                  projectId: note.projectId,
                                  revision,
                                },
                                current === note ? reset : undefined,
                              )
                            }
                          >
                            <Trash2Icon />
                          </Button>
                        </div>
                      </article>
                    ))
                  )}
                </section>
              ))}
            </div>
          )}
        </fieldset>
      </SettingsSection>

      <SettingsSection
        id="companion-reminders"
        title={gt`Memory and reminder settings`}
        description={gt`Memories and diary entries sync across devices connected to this environment. The current chat model picks relevant memories and uses your messages and speaking style to write diary entries. Set either budget to zero for local extraction.`}
      >
        <Options
          journal={status?.revision === revision && status.day >= journal.day ? status : journal}
          disabled={pending}
          save={(preferences, onSaved) =>
            execute({ type: "settings", preferences, revision }, onSaved)
          }
        />
      </SettingsSection>

      <SettingsSection id="companion-import-export" title={gt`Import and export`}>
        <SettingsRow
          title={gt`Backup and transfer`}
          description={gt`Export visible memories as JSON or import a saved archive onto this host.`}
          control={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => exportJournal(visible)}
              >
                <DownloadIcon />
                <T>Export memories</T>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => importInput.current?.click()}
              >
                <UploadIcon />
                <T>Import JSON</T>
              </Button>
              <input
                ref={importInput}
                type="file"
                hidden
                accept="application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) {
                    void decodeNotesFile(file).then(
                      (notes) => execute({ type: "import", notes }),
                      () => toastManager.add({ type: "error", title: error }),
                    );
                  }
                }}
              />
            </div>
          }
        />
        {conversation && (
          <div className="space-y-3 border-t border-border/60 px-3 py-3 sm:px-4">
            <div className="space-y-0.5">
              <h3 className="text-sm font-medium text-foreground">
                <T>Extract from history</T>
              </h3>
              <p className="text-xs text-muted-foreground">
                {projectLabel ? (
                  gt`Scan past messages in ${{ project: projectLabel }} and add durable memories.`
                ) : (
                  <T>Scan past messages in this project and add durable memories.</T>
                )}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs text-muted-foreground">
                <span>
                  <T>From</T>
                </span>
                <Input
                  size="sm"
                  type="date"
                  disabled={pending}
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </label>
              <label className="grid gap-1 text-xs text-muted-foreground">
                <span>
                  <T>Through</T>
                </span>
                <Input
                  size="sm"
                  type="date"
                  disabled={pending}
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {conversation.threadId ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <Switch
                    disabled={pending}
                    checked={wholeProject}
                    onCheckedChange={setWholeProject}
                  />
                  <span>
                    <T>All project conversations</T>
                  </span>
                </label>
              ) : (
                <span />
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={pending || (!!from && !!to && from > to)}
                onClick={() =>
                  execute({
                    type: "history",
                    projectId: conversation.projectId,
                    threadId: wholeProject ? null : conversation.threadId,
                    from: from ? Date.parse(from + "T00:00:00") : 0,
                    to: to ? Date.parse(to + "T23:59:59.999") : Date.now(),
                  })
                }
              >
                <T>Extract from history</T>
              </Button>
            </div>
          </div>
        )}
      </SettingsSection>
    </div>
  );
}
