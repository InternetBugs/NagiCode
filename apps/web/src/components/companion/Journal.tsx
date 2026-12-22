import { companionApi } from "@t3tools/client-runtime/companion";
import {
  CompanionNote,
  type CompanionJournal,
  type CompanionJournalCommand,
  type CompanionPreferences,
  type EnvironmentId,
  type ProjectId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { groupBy } from "effect/Array";
import { randomUUID } from "~/lib/utils";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import {
  ArrowLeftIcon,
  HeartIcon,
  LockIcon,
  LockOpenIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { usePreparedConnection } from "~/state/session";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";

export type Conversation = { projectId: ProjectId; threadId: ThreadId | null };
const decodeImport = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(CompanionNote)));
const useReminders = create<Record<string, CompanionPreferences>>(() => ({}));

export function useReminder(environmentId: EnvironmentId, threadId: string, enabled: boolean) {
  const preferences = useReminders((state) => state[environmentId]);
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const [bubble, setBubble] = useState<string>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Load reminder preferences once per connected host.
  useEffect(() => {
    if (!enabled || !prepared || preferences) return;
    const request = new AbortController();
    void runEnvironmentRequest(companionApi(prepared).preferences(), {
      signal: request.signal,
    })
      .then((preferences) => useReminders.setState({ [environmentId]: preferences }))
      .catch(() => undefined);
    return () => request.abort();
  }, [enabled, prepared, preferences, environmentId]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Own the reminder and dismissal timers for the current thread only.
  useEffect(() => {
    if (!enabled || !preferences?.reminders) return;
    let dismiss: number | undefined;
    const timer = window.setInterval(() => {
      const hour = new Date().getHours();
      const { quietStart, quietEnd } = preferences;
      const quiet =
        quietStart > quietEnd
          ? hour >= quietStart || hour < quietEnd
          : hour >= quietStart && hour < quietEnd;
      if (document.hidden || !document.hasFocus() || quiet) return;
      setBubble(threadId);
      dismiss = window.setTimeout(() => setBubble(undefined), 12_000);
    }, preferences.intervalMinutes * 60_000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(dismiss);
    };
  }, [preferences, enabled, threadId]);
  return enabled && bubble === threadId && preferences?.reminders;
}

function Options({
  journal,
  save,
}: {
  journal: CompanionJournal;
  save: (preferences: CompanionPreferences) => void;
}) {
  const gt = useGT();
  const [draft, setDraft] = useState(journal.preferences);
  const fields = [
    ["dailyCalls", gt`Daily memory extraction requests`, 0, 500],
    ["dailyTokens", gt`Daily token budget`, 0, 1_000_000],
    ["intervalMinutes", gt`Break reminder interval (minutes)`, 1, 1440],
    ["quietStart", gt`Quiet hours start (0–23)`, 0, 23],
    ["quietEnd", gt`Quiet hours end (0–23)`, 0, 23],
  ] as const;
  return (
    <form
      className="grid gap-3 rounded-xl bg-muted/50 p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        save(draft);
      }}
    >
      <label className="flex justify-between">
        <T>Automatic memory</T>
        <Switch
          checked={draft.automatic}
          onCheckedChange={(automatic) => setDraft({ ...draft, automatic })}
        />
      </label>
      <label className="flex justify-between">
        <T>Break reminders</T>
        <Switch
          checked={draft.reminders}
          onCheckedChange={(reminders) => setDraft({ ...draft, reminders })}
        />
      </label>
      {fields.map(([field, label, min, max]) => (
        <label key={field} className="grid grid-cols-[1fr_5rem] items-center gap-3">
          {label}
          <Input
            type="number"
            min={min}
            max={max}
            required
            value={draft[field]}
            onChange={(event) => setDraft({ ...draft, [field]: Number(event.target.value) })}
          />
        </label>
      ))}
      <p className="text-xs text-muted-foreground">{gt`Requests today (UTC) · ${{ count: journal.calls }}`}</p>
      <p className="text-xs text-muted-foreground">{gt`Tokens today (estimated) · ${{ count: journal.tokens }}`}</p>
      <Button size="sm" type="submit">
        <T>Save</T>
      </Button>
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
  address,
  back,
}: {
  environmentId: EnvironmentId;
  conversation?: Conversation | undefined;
  address: string;
  back: () => void;
}) {
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const gt = useGT();
  const [journal, setJournal] = useState<CompanionJournal>();
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [diary, setDiary] = useState(false);
  const [editing, setEditing] = useState<CompanionNote>();
  const [draft, setDraft] = useState("");
  const [projectOnly, setProjectOnly] = useState(!!conversation);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [wholeProject, setWholeProject] = useState(!conversation?.threadId);
  const [pending, setPending] = useState(false);
  const error = gt`Could not load or save memories`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Refresh the host journal on opening.
  useEffect(() => {
    if (!prepared) return;
    const task = new AbortController();
    void runEnvironmentRequest(companionApi(prepared).journal({ type: "read" }), {
      signal: task.signal,
    })
      .then(setJournal)
      .catch(() => {
        if (!task.signal.aborted) toastManager.add({ type: "error", title: error });
      });
    return () => task.abort();
  }, [prepared, error]);
  const reset = () => {
    setDraft("");
    setEditing(undefined);
  };
  const execute = async (command: CompanionJournalCommand, clear = false) => {
    if (!prepared || pending) return;
    setPending(true);
    try {
      const result = await runEnvironmentRequest(companionApi(prepared).journal(command));
      setJournal(result);
      useReminders.setState({ [environmentId]: result.preferences });
      if ("revision" in command && result.revision !== command.revision + 1) {
        toastManager.add({
          type: "error",
          title: gt`Memories changed or the entry was rejected. Review and retry.`,
        });
        return;
      }
      if (clear) reset();
      if (command.type === "import" || command.type === "history")
        toastManager.add({ type: "success", title: gt`Import complete` });
    } catch {
      toastManager.add({ type: "error", title: error });
      if ("revision" in command)
        await runEnvironmentRequest(companionApi(prepared).journal({ type: "read" }))
          .then(setJournal)
          .catch(() => undefined);
    } finally {
      setPending(false);
    }
  };
  const revision = journal?.revision ?? 0;
  const save = (note: CompanionNote, clear = false) =>
    void execute({ type: "save", note, revision }, clear);
  const visible = (journal?.notes ?? []).filter(
    (note) => note.projectId === null || note.projectId === conversation?.projectId,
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
  return (
    <div className="grid gap-4 text-sm">
      <div className="flex items-center justify-between">
        <Button size="sm" variant="ghost" onClick={back}>
          <ArrowLeftIcon />
          <T>Profile</T>
        </Button>
        <h3 className="font-semibold">
          <T>Memories and diary</T>
        </h3>
      </div>
      {journal && (
        <fieldset className="grid min-w-0 gap-4" disabled={pending}>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
            <Button
              size="sm"
              variant={diary ? "ghost" : "outline"}
              aria-pressed={!diary}
              onClick={() => setDiary(false)}
            >
              <T>Memories</T>
            </Button>
            <Button
              size="sm"
              variant={diary ? "outline" : "ghost"}
              aria-pressed={diary}
              onClick={() => setDiary(true)}
            >
              <T>Diary</T>
            </Button>
          </div>
          <details className="space-y-3">
            <summary className="cursor-pointer">
              <T>Memory and reminder settings</T>
            </summary>
            <p className="text-xs leading-relaxed text-muted-foreground">
              <T>
                Memories are stored on this host. The current chat model picks relevant memories and
                uses your messages and speaking style to write diary entries. Set either budget to
                zero for local extraction.
              </T>
            </p>
            <Options
              key={JSON.stringify(journal.preferences)}
              journal={journal}
              save={(preferences) => void execute({ type: "settings", preferences, revision })}
            />
          </details>
          {!diary && (
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!draft.trim()) return;
                const projectId = projectOnly && conversation ? conversation.projectId : null;
                save(
                  {
                    ...(editing ?? {
                      id: randomUUID(),
                      favorite: false,
                      locked: false,
                      kind: projectId ? "work" : "preference",
                      projectId,
                    }),
                    text: draft.trim(),
                    date: new Date().toISOString(),
                  },
                  true,
                );
              }}
            >
              <Textarea
                rows={2}
                maxLength={500}
                placeholder={gt`What should I remember?`}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
              <div className="flex items-center justify-end gap-2">
                {conversation && !editing && (
                  <label className="me-auto flex items-center gap-2 text-xs">
                    <Switch checked={projectOnly} onCheckedChange={setProjectOnly} />
                    <T>This project only</T>
                  </label>
                )}
                {editing && (
                  <Button size="sm" type="button" variant="ghost" onClick={reset}>
                    <T>Cancel</T>
                  </Button>
                )}
                <Button size="sm" type="submit" disabled={!draft.trim()}>
                  <T>Save memory</T>
                </Button>
              </div>
            </form>
          )}
          <div className="grid gap-2">
            <Input
              type="search"
              placeholder={gt`Search memories`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="flex items-center gap-2">
              <Input
                type="date"
                aria-label={gt`Diary date`}
                value={day}
                onChange={(event) => setDay(event.target.value)}
              />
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
          </div>
          {filtered.length === 0 && (
            <p className="text-center text-muted-foreground">
              <T>No memories here yet</T>
            </p>
          )}
          {Object.entries(days).map(([date, notes]) => (
            <section key={date} className="grid gap-2">
              <h4 className="font-mono text-xs text-muted-foreground">{date}</h4>
              {diary ? (
                <article className="space-y-3 rounded-2xl bg-muted/60 p-4 leading-relaxed">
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
                    className="space-y-2 rounded-2xl bg-muted/60 p-3"
                  >
                    <p className="whitespace-pre-wrap wrap-anywhere leading-relaxed">{note.text}</p>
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
                        variant="ghost"
                        aria-label={gt`Favorite memory`}
                        aria-pressed={note.favorite}
                        onClick={() => save({ ...note, favorite: !note.favorite })}
                      >
                        <HeartIcon fill={note.favorite ? "currentColor" : "none"} />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={note.locked ? gt`Unlock memory` : gt`Lock memory`}
                        onClick={() => save({ ...note, locked: !note.locked })}
                      >
                        {note.locked ? <LockIcon /> : <LockOpenIcon />}
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={note.locked}
                        aria-label={gt`Edit memory`}
                        onClick={() => {
                          setEditing(note);
                          setDraft(note.text);
                        }}
                      >
                        <PencilIcon />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={note.locked}
                        aria-label={gt`Delete memory`}
                        onClick={() =>
                          void execute(
                            { type: "delete", id: note.id, projectId: note.projectId, revision },
                            editing === note,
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
          <details className="space-y-3">
            <summary className="cursor-pointer">
              <T>Import and export</T>
            </summary>
            <Button variant="outline" size="sm" onClick={() => exportJournal(visible)}>
              <T>Export memories</T>
            </Button>
            <label className="grid gap-1">
              <T>Import JSON</T>
              <Input
                type="file"
                accept="application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file)
                    void file
                      .text()
                      .then((data) => execute({ type: "import", notes: decodeImport(data) }))
                      .catch(() => toastManager.add({ type: "error", title: error }));
                }}
              />
            </label>
            {conversation && (
              <div className="grid gap-2">
                <label>
                  <T>From</T>
                  <Input
                    type="date"
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                  />
                </label>
                <label>
                  <T>Through</T>
                  <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
                </label>
                {conversation.threadId && (
                  <label className="flex items-center justify-between">
                    <T>All project conversations</T>
                    <Switch checked={wholeProject} onCheckedChange={setWholeProject} />
                  </label>
                )}
                <Button
                  variant="outline"
                  disabled={!!from && !!to && from > to}
                  onClick={() =>
                    void execute({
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
            )}
          </details>
        </fieldset>
      )}
    </div>
  );
}
