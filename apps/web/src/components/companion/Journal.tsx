import { useAtom, useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  type CompanionNote,
  CompanionArchive,
  activeCompanionId,
  companionForgetImpact,
  COMPANION_OCCASIONS,
  type CompanionJournal,
  type CompanionJournalCommand,
  type CompanionJournalStatus,
  type CompanionPreferences,
  type EnvironmentId,
  type ProjectId,
  type ThreadId,
} from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { ensureLocalApi } from "~/localApi";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { DiaryReader } from "./DiaryReader";
import { groupBy } from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { AsyncResult, Atom } from "effect/reactivity";
import { T, useGT } from "gt-react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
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

const decodeImport = Schema.decodeUnknownSync(Schema.fromJsonString(CompanionArchive));
const useReminders = create<Record<string, CompanionPreferences>>(() => ({}));
const idleStatus = Atom.make(AsyncResult.initial<CompanionJournalStatus>());

// The settings route unmounts the journal while the environment reconnects.
const memoryDraftAtom = Atom.family((_key: string) =>
  Atom.make<{ text: string; editing?: CompanionNote }>({ text: "" }).pipe(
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

export function useReminder(
  environmentId: EnvironmentId,
  threadId: string,
  enabled: boolean,
  projectId: ProjectId,
) {
  const { status, live } = useJournalStatus(environmentId, enabled);
  const cached = useReminders((state) => state[environmentId]);
  const prefs = status?.preferences ?? cached;
  const { intervalMinutes, quietStart, quietEnd } = prefs ?? {};
  const reminders =
    prefs?.reminders &&
    !prefs.excludedProjects.includes(projectId) &&
    !prefs.muted.includes("break") &&
    !prefs.privateThreads.some((id) => id === threadId);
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
      const hour = Number(
        new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          hourCycle: "h23",
          timeZone: prefs?.timeZone || undefined,
        }).format(new Date()),
      );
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
  }, [reminders, intervalMinutes, quietStart, quietEnd, enabled, threadId, prefs?.timeZone]);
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

async function decodeNotesFile(file: File): Promise<CompanionArchive> {
  const data = await file.text();
  return decodeImport(data);
}

function Options({
  conversation,
  journal,
  disabled,
  save,
}: {
  conversation?: Conversation | undefined;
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

  const threadId = conversation?.threadId;
  const occasions = {
    open: gt`Opening the app`,
    chat: gt`New conversation`,
    break: gt`Break reminders`,
    success: gt`Task completed`,
    anniversary: gt`Anniversaries`,
    followUp: gt`Follow up on past conversations`,
    diary: gt`Diary ready`,
  };
  const numericFields = [
    ["dailyCalls", gt`Daily requests (0 for unlimited)`, 0, 5000],
    ["dailyTokens", gt`Daily tokens (0 for unlimited)`, 0, 10000000],
    ["idleMinutes", gt`Organize after inactivity (minutes)`, 1, 1440],
    ["diaryHour", gt`Write diary at (0–23)`, 0, 23],
    ["dayStart", gt`Start of day (0–23)`, 0, 23],
    ["intervalMinutes", gt`Break reminder interval (minutes)`, 1, 1440],
    ["reactionMinutes", gt`Spontaneous remarks (minutes, 0 to turn off)`, 0, 1440],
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
        description={gt`Use the text generation model to learn from conversations and write a daily diary.`}
        control={
          <Switch
            disabled={disabled}
            checked={draft.automatic}
            onCheckedChange={(automatic) => change("automatic", automatic)}
          />
        }
      />
      <SettingsRow
        title={gt`Use recent conversation context`}
        description={gt`Let the companion read the last few exchanges when generating chat reactions.`}
        control={
          <Switch
            disabled={disabled}
            checked={draft.reactionContext}
            onCheckedChange={(reactionContext) => change("reactionContext", reactionContext)}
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
      <SettingsRow
        title={gt`Learning frequency`}
        control={
          <ToggleGroup
            variant="segmented"
            value={[draft.mode]}
            onValueChange={([mode]) => {
              if (mode === "economy" || mode === "balanced" || mode === "detailed")
                change("mode", mode);
            }}
          >
            <Toggle value="economy">
              <T>Economy</T>
            </Toggle>
            <Toggle value="balanced">
              <T>Balanced</T>
            </Toggle>
            <Toggle value="detailed">
              <T>Detailed</T>
            </Toggle>
          </ToggleGroup>
        }
      />
      {conversation && (
        <SettingsRow
          title={gt`Exclude this project`}
          control={
            <Switch
              checked={draft.excludedProjects.includes(conversation.projectId)}
              onCheckedChange={(on) =>
                change(
                  "excludedProjects",
                  on
                    ? [...draft.excludedProjects, conversation.projectId]
                    : draft.excludedProjects.filter((id) => id !== conversation.projectId),
                )
              }
            />
          }
        />
      )}
      {threadId && (
        <SettingsRow
          title={gt`Private conversation`}
          description={gt`Pause recall, learning and diary writing in this conversation.`}
          control={
            <Switch
              checked={draft.privateThreads.includes(threadId)}
              onCheckedChange={(on) =>
                change(
                  "privateThreads",
                  on
                    ? [...draft.privateThreads, threadId]
                    : draft.privateThreads.filter((id) => id !== threadId),
                )
              }
            />
          }
        />
      )}
      <SettingsRow
        title={gt`Diary time zone`}
        control={
          <div className="flex items-center gap-2">
            <Input
              size="sm"
              value={draft.timeZone}
              placeholder={gt`Server time zone`}
              onChange={(e) => change("timeZone", e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => change("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone)}
            >
              <T>Use local time</T>
            </Button>
          </div>
        }
      />
      <details className="px-4 py-3 text-sm">
        <summary className="cursor-pointer">
          <T>Proactive interactions</T>
        </summary>
        {COMPANION_OCCASIONS.map((key) => (
          <SettingsRow
            key={key}
            title={occasions[key]}
            control={
              <Switch
                checked={!draft.muted.includes(key)}
                onCheckedChange={(on) =>
                  change("muted", on ? draft.muted.filter((k) => k !== key) : [...draft.muted, key])
                }
              />
            }
          />
        ))}
      </details>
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
                value={draft[field] ?? 1}
                onChange={(event) => change(field, Number(event.target.value))}
              />
            </div>
          }
        />
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-3 py-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{gt`Requests today · ${{ count: journal.calls }}`}</span>
          <span>{gt`Last 7 days · ${{ calls: journal.usage.reduce((sum, d) => sum + d.calls, 0) }} requests · ${{ tokens: journal.usage.reduce((sum, d) => sum + d.tokens, 0) }} tokens`}</span>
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

function exportJournal({ version, notes, diaries }: CompanionArchive) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version, notes, diaries }, null, 2)], { type: "application/json" }),
  );
  link.download = "companion-memories.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Journal({
  environmentId,
  conversation,
  projectLabel,
}: {
  environmentId: EnvironmentId;
  conversation?: Conversation | undefined;
  projectLabel?: string | undefined;
}) {
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const gt = useGT();
  const importInput = useRef<HTMLInputElement>(null);
  const [journal, setJournal] = useState<CompanionJournal>();
  const { status } = useJournalStatus(environmentId, true);
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [view, setView] = useState(
    ["#companion-reminders", "#companion-import-export"].includes(window.location.hash)
      ? "settings"
      : "memories",
  );
  const diary = view === "diary";
  const [category, setCategory] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const settings = useEnvironmentSettings(environmentId);
  const activeId = activeCompanionId(settings);
  const [allProjects, setAllProjects] = useState(!conversation);
  const [asAuthor, setAsAuthor] = useState(false);
  const sessionId = useEnvironmentSessionId(environmentId);
  const [entry, setEntry] = useAtom(memoryDraftAtom(JSON.stringify([environmentId, sessionId])));
  const { editing, text: draft } = entry;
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

  const reset = () => setEntry({ text: "" });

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
      if (command.type === "history" && command.preview) {
        void ensureLocalApi()
          .dialogs.confirm(gt`Process ${{ count: result.estimate ?? 0 }} past messages?`)
          .then((ok) => {
            if (ok) execute({ ...command, preview: false });
          });
        return;
      }
      if (command.type === "history") {
        toastManager.add({ type: "info", title: gt`Looking for memories in your chat history…` });
      } else if (command.type === "import") {
        toastManager.add({ type: "success", title: gt`Import complete` });
      }
    });
  };

  const revision = loadedRevision ?? 0;
  const save = (note: CompanionNote, onSaved?: () => void) =>
    execute({ type: "save", note, revision }, onSaved);
  const current = editing && journal?.notes.find((note) => note.id === editing.id);
  const editConflict =
    editing &&
    (!current || current.locked || current.text !== editing.text || current.kind !== editing.kind);

  const visible = journal?.notes ?? [];
  const labels = {
    preference: gt`Personal`,
    work: gt`Work`,
    experience: gt`Shared experience`,
    impression: gt`Impressions`,
    temporary: gt`Short term`,
  };
  const query = search.toLowerCase();
  const filtered = visible
    .filter(
      (n) =>
        (category === "archived"
          ? n.archived
          : !n.archived && (!category || n.kind === category)) &&
        (!favorites || n.favorite) &&
        (!day || localDate(new Date(n.date)) === day) &&
        n.text.toLowerCase().includes(query),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const entries = (journal?.diaries ?? [])
    .filter(
      (d) =>
        (!favorites || d.favorite) &&
        (!day || day === d.day) &&
        [d.author.name, d.title, d.body, d.mood].join(" ").toLowerCase().includes(query),
    )
    .sort((a, b) => b.day.localeCompare(a.day) || b.date.localeCompare(a.date));
  const days = groupBy(filtered, (n) => localDate(new Date(n.date)));
  if (!journal) {
    return (
      <div className="rounded-xl border border-border/70 bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
        <T>Loading memories…</T>
      </div>
    );
  }

  const liveStatus = status?.revision === journal.revision ? status : journal;
  return (
    <div className="space-y-6">
      <SettingsSection
        id="companion-journal"
        title={gt`Memories and diary`}
        headerAction={
          <ToggleGroup
            aria-label={gt`Journal view`}
            variant="segmented"
            value={[view]}
            onValueChange={(next) => {
              if (next[0]) {
                setView(next[0]);
                setDay("");
                setSearch("");
                setFavorites(false);
              }
            }}
          >
            <Toggle value="memories">
              <T>Memories</T>
            </Toggle>
            <Toggle value="diary">
              <T>Diary</T>
            </Toggle>
            <Toggle value="settings">
              <T>Settings</T>
            </Toggle>
          </ToggleGroup>
        }
      >
        <fieldset className="grid min-w-0 gap-4 p-3 sm:p-4" disabled={pending}>
          {view === "settings" ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>{gt`Pending conversations · ${{ count: liveStatus.pending }}`}</span>
              {liveStatus.retrying && (
                <span>
                  <T>Retrying shortly</T>
                </span>
              )}
              {liveStatus.historyTotal > 0 && (
                <span>{gt`History · ${{ done: liveStatus.historyTotal - liveStatus.historyPending }} / ${{ total: liveStatus.historyTotal }}`}</span>
              )}
              {liveStatus.historyPending > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => execute({ type: "pause", paused: !liveStatus.paused })}
                >
                  {liveStatus.paused ? gt`Resume` : gt`Pause`}
                </Button>
              )}
            </div>
          ) : (
            <>
              {" "}
              {!diary && (
                <form
                  className="space-y-2.5 rounded-xl border border-border/70 bg-muted/20 p-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!draft.trim() || editConflict) return;
                    save(
                      {
                        ...(current ?? {
                          id: randomUUID(),
                          favorite: false,
                          locked: false,
                          kind: "preference",
                        }),
                        text: draft.trim(),
                        date: new Date().toISOString(),
                      },
                      reset,
                    );
                  }}
                >
                  <Textarea
                    ref={editor}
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
                    placeholder={diary ? gt`Search diary` : gt`Search memories`}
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
              </div>
              {diary ? (
                <DiaryReader
                  entries={entries}
                  environmentId={environmentId}
                  journal={journal}
                  progress={liveStatus.diaryProgress}
                  openSettings={() => setView("settings")}
                  execute={execute}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1">
                    {["", ...Object.keys(labels), "archived"].map((k) => (
                      <Button
                        key={k}
                        type="button"
                        size="sm"
                        variant={category === k ? "secondary" : "ghost"}
                        onClick={() => setCategory(k)}
                      >
                        {k === ""
                          ? gt`All`
                          : k === "archived"
                            ? gt`Archived`
                            : labels[k as CompanionNote["kind"]]}
                      </Button>
                    ))}
                  </div>
                  {filtered.length === 0 && (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      <T>No memories here yet</T>
                    </p>
                  )}
                  {Object.entries(days).map(([date, notes]) => (
                    <section key={date} className="grid min-w-0 gap-2">
                      <h4 className="text-xs text-muted-foreground">{date}</h4>
                      {notes?.map((note) => (
                        <article
                          key={note.id}
                          className="min-w-0 rounded-xl border border-border/70 bg-background/80 p-4 text-sm"
                        >
                          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span>{labels[note.kind]}</span>
                            {note.author && <span>· {note.author.name}</span>}
                          </div>
                          <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">
                            {note.text}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center justify-end gap-1">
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
                              onClick={() => {
                                setEntry({ editing: note, text: note.text });
                                editor.current?.focus();
                              }}
                            >
                              <PencilIcon />
                            </Button>
                            <Button
                              size="icon-xs"
                              variant="ghost-muted"
                              disabled={note.locked}
                              aria-label={note.archived ? gt`Restore memory` : gt`Archive memory`}
                              onClick={() => save({ ...note, archived: !note.archived })}
                            >
                              {note.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                            </Button>
                            <Button
                              size="icon-xs"
                              variant="ghost-destructive"
                              disabled={note.locked}
                              aria-label={gt`Delete memory`}
                              onClick={async () => {
                                if (
                                  await ensureLocalApi().dialogs.confirm(
                                    gt`Delete this memory and keep its diary entries?`,
                                    { variant: "destructive" },
                                  )
                                )
                                  execute(
                                    { type: "delete", id: note.id, revision },
                                    current === note ? reset : undefined,
                                  );
                              }}
                            >
                              <Trash2Icon />
                            </Button>
                          </div>
                          <details className="text-xs text-muted-foreground">
                            <summary className="cursor-pointer">
                              <T>Sources and changes</T>
                            </summary>
                            <div className="mt-2 grid gap-2">
                              {note.sources?.map((source) => (
                                <Link
                                  key={source.messageId}
                                  to="/$environmentId/$threadId"
                                  params={{
                                    environmentId: source.environmentId,
                                    threadId: source.threadId,
                                  }}
                                  className="underline underline-offset-2"
                                >
                                  {new Date(source.date).toLocaleString()} ·{" "}
                                  {source.author?.name ?? gt`Original conversation`}
                                </Link>
                              ))}
                              {note.history?.map((item) => (
                                <p key={item.date + item.text}>
                                  {item.date.slice(0, 10)} · {item.text}
                                </p>
                              ))}
                              <div>
                                <Button
                                  size="sm"
                                  variant="ghost-destructive"
                                  disabled={note.locked}
                                  onClick={async () => {
                                    const impact = companionForgetImpact(journal, note);
                                    if (
                                      await ensureLocalApi().dialogs.confirm(
                                        gt`Permanently delete ${{ memories: impact.noteIds.size }} memories and ${{ diaries: impact.diaryIds.size }} linked diary entries? This includes their history.`,
                                        { variant: "destructive" },
                                      )
                                    )
                                      execute(
                                        { type: "forget", id: note.id, revision },
                                        current === note ? reset : undefined,
                                      );
                                  }}
                                >
                                  <T>Forget completely</T>
                                </Button>
                              </div>
                            </div>
                          </details>
                        </article>
                      ))}
                    </section>
                  ))}
                </>
              )}
            </>
          )}
        </fieldset>
      </SettingsSection>

      {view === "settings" && (
        <>
          <SettingsSection
            id="companion-reminders"
            title={gt`Memory and reminder settings`}
            description={gt`Memories and diary entries sync across devices connected to this environment. Your chat model selects relevant memories for each reply.`}
          >
            <Options
              conversation={conversation}
              journal={
                status?.revision === revision && status.day >= journal.day ? status : journal
              }
              disabled={pending}
              save={(preferences, onSaved) =>
                execute({ type: "settings", preferences, revision }, onSaved)
              }
            />
          </SettingsSection>

          <SettingsSection id="companion-import-export" title={gt`Import and export`}>
            <SettingsRow
              title={gt`Backup and transfer`}
              description={gt`Export memories and diaries as JSON or import a saved archive.`}
              control={
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => exportJournal(journal)}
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
                          (archive) => execute({ type: "import", ...archive }),
                          () => toastManager.add({ type: "error", title: error }),
                        );
                      }
                    }}
                  />
                </div>
              }
            />
            {
              <div className="space-y-3 border-t border-border/60 px-3 py-3 sm:px-4">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-medium text-foreground">
                    <T>Extract from history</T>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {projectLabel && !allProjects ? (
                      gt`Ask the text generation model to extract memories from your past messages in ${{ project: projectLabel }}.`
                    ) : (
                      <T>
                        Ask the text generation model to extract memories from your past messages in
                        all projects.
                      </T>
                    )}
                  </p>
                </div>
                {conversation && (
                  <SettingsRow
                    title={gt`All projects`}
                    control={<Switch checked={allProjects} onCheckedChange={setAllProjects} />}
                  />
                )}
                <SettingsRow
                  title={gt`Write diaries as ${{ name: settings.companion?.name ?? "" }}`}
                  description={gt`Leave off to extract facts with unknown participants.`}
                  control={<Switch checked={asAuthor} onCheckedChange={setAsAuthor} />}
                />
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
                  {!allProjects && conversation?.threadId ? (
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
                        projectId: allProjects ? null : (conversation?.projectId ?? null),
                        threadId:
                          allProjects || wholeProject ? null : (conversation?.threadId ?? null),
                        includeDiary: asAuthor,
                        authorId: asAuthor ? activeId : null,
                        preview: true,
                        from: from ? Date.parse(from + "T00:00:00") : 0,
                        to: to ? Date.parse(to + "T23:59:59.999") : Date.now(),
                      })
                    }
                  >
                    <T>Extract from history</T>
                  </Button>
                </div>
              </div>
            }
          </SettingsSection>
        </>
      )}
    </div>
  );
}
