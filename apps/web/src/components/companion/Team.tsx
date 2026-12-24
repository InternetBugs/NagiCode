import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  companionDialogue,
  AuthOrchestrationReadScope,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  type CompanionAuthor,
  type CompanionTeamCommand,
  type CompanionTeamLine,
  type EnvironmentId,
  type ThreadId,
  type CompanionAssignment,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { serverEnvironment } from "~/state/server";
import { readPreparedConnection, useEnvironmentScope } from "~/state/session";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Face } from "./Face";
import { PortraitContext, usePortraitLibrary, type Action } from "./portraits";

export function useTeamAccess(environmentId: EnvironmentId) {
  const read = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  return read && write && manage;
}
export async function sendTeamCommand(environmentId: EnvironmentId, command: CompanionTeamCommand) {
  const prepared = readPreparedConnection(environmentId);
  if (!prepared) throw new Error("Unavailable environment");
  return runEnvironmentRequest(companionApi(prepared).team(command));
}
export function TeamFace({
  environmentId,
  author,
  action = "idle",
  height,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  action?: Action;
  height?: number;
}) {
  const portrait = usePortraitLibrary(environmentId, true, author.id);
  return (
    <PortraitContext value={portrait}>
      <Face
        name={author.name}
        action={action}
        size={height ?? 24}
        frameless={!!height}
        animate={!!height}
      />
    </PortraitContext>
  );
}

type ThreadProps = { environmentId: EnvironmentId; threadId: ThreadId };
function StageSpeaker({
  environmentId,
  author,
  active,
  speaking,
  action,
  text,
  count,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  active: boolean;
  speaking: boolean;
  action: Action;
  text?: string | undefined;
  count?: number;
}) {
  return (
    <span
      className="flex w-full min-w-0 flex-col items-center gap-1 @2xl/team:flex-row @2xl/team:gap-2"
      data-speaker={active || undefined}
    >
      <span
        className={[
          "flex shrink-0 flex-col items-center rounded-2xl px-1 transition-[opacity,transform,background-color] motion-reduce:transition-none",
          active
            ? "bg-primary/10 ring-1 ring-primary/35 motion-safe:-translate-y-1"
            : speaking
              ? "opacity-65"
              : "",
        ].join(" ")}
      >
        <TeamFace environmentId={environmentId} author={author} action={action} height={138} />
        <span className="max-w-28 truncate pb-1 text-xs font-medium">
          {author.name}
          {count && count > 1 ? " · " + count : ""}
        </span>
      </span>
      {text && (
        <span
          className={[
            "w-full min-w-0 rounded-2xl rounded-tl-sm border px-3 py-2 text-left text-xs leading-relaxed wrap-anywhere @2xl/team:flex-1",
            active
              ? "border-primary/35 bg-primary/10 text-foreground"
              : "border-border/60 bg-muted/50 text-foreground/85",
          ].join(" ")}
        >
          <span className="line-clamp-3 @2xl/team:line-clamp-6">{text}</span>
        </span>
      )}
    </span>
  );
}

function TeamBubble({
  environmentId,
  line,
  active,
}: Pick<ThreadProps, "environmentId"> & {
  line: CompanionTeamLine;
  active: boolean;
}) {
  const user = line.author === null;
  const bubbleLayout = [
    "flex items-end gap-2",
    user ? "justify-end" : "justify-start",
    active ? "opacity-100" : "opacity-75",
  ].join(" ");
  const bubbleSurface = [
    "max-w-[min(90%,42rem)] rounded-2xl border px-3 py-2 text-xs shadow-xs",
    user
      ? "border-border/70 bg-muted/50"
      : active
        ? "border-primary/45 bg-primary/10 ring-1 ring-primary/20"
        : "border-border/60 bg-background/85",
  ].join(" ");
  return (
    <div className={bubbleLayout}>
      {line.author && <TeamFace environmentId={environmentId} author={line.author} />}
      <div className={bubbleSurface}>
        <div className="mb-0.5 font-medium text-foreground/70">
          {line.author?.name ?? <T>You</T>}
        </div>
        <div className="wrap-anywhere text-foreground/90">{line.text}</div>
      </div>
    </div>
  );
}

export function TeamHistory(props: ThreadProps & { taskId: string }) {
  const enabled = useTeamAccess(props.environmentId);
  return enabled ? <TaskDialogue {...props} /> : null;
}
function TaskDialogue({ environmentId, threadId, taskId }: ThreadProps & { taskId: string }) {
  const task = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId), (result) =>
    AsyncResult.getOrElse(result, () => null)?.assignments.find((a) => a.id === taskId),
  );
  if (!task) return null;
  const { lines } = companionDialogue([task]);
  return (
    <div className="my-2 space-y-2 border-l border-border/70 pl-3 text-sm">
      {lines.map((line) => (
        <TeamBubble
          key={line.at + "/" + line.kind + "/" + line.author?.id}
          environmentId={environmentId}
          line={line}
          active={line === lines.at(-1)}
        />
      ))}
    </div>
  );
}
export function TeamStage(props: ThreadProps) {
  const enabled = useTeamAccess(props.environmentId);
  return enabled ? <Stage key={props.threadId} {...props} /> : null;
}
function Stage({ environmentId, threadId }: ThreadProps) {
  const gt = useGT();
  const result = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId));
  const team = AsyncResult.getOrElse(result, () => null);
  const [selected, setSelected] = useState<CompanionAuthor>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const tasks = team?.assignments ?? [];
  const expires =
    tasks.reduce(
      (latest, task) =>
        task.settled ? Math.max(latest, task.lines.at(-1)?.at ?? task.at) : latest,
      0,
    ) + 8000;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Retire completed portraits after their last reply.
  useEffect(() => {
    const delay = expires - Date.now();
    if (expires <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(delay, 0) + 10);
    return () => clearTimeout(timer);
  }, [expires, now]);
  const pinned =
    selected &&
    tasks.findLast((task) => task.helper.id === selected.id && task.status !== "cancelled");
  const visible = tasks.filter(
    (task) =>
      task.status !== "cancelled" &&
      (!task.settled || task === pinned || (task.lines.at(-1)?.at ?? task.at) + 8000 > now),
  );
  const helpers = new Map<string, CompanionAssignment[]>();
  for (const task of visible) {
    const group = helpers.get(task.helper.id) ?? [];
    group.push(task);
    helpers.set(task.helper.id, group);
  }
  if (!helpers.size) return null;
  const lead = visible.at(-1)!.lead;
  const { latest, speaker } = companionDialogue(visible);
  const ask = async () => {
    if (!selected || !message.trim() || busy) return;
    setBusy(true);
    setError(false);
    try {
      await sendTeamCommand(environmentId, {
        type: "mention",
        threadId,
        helperId: selected.id,
        text: message,
      });
      setMessage("");
      setSelected(undefined);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      data-companion-team=""
      className="@container/team mb-1 space-y-2 rounded-2xl border border-border/60 bg-background/95 p-2 shadow-xs"
    >
      <div className="flex items-start gap-2 overflow-x-auto px-1 pt-2 pb-1">
        <div className="min-w-36 flex-1">
          <StageSpeaker
            environmentId={environmentId}
            author={lead}
            active={speaker === lead.id}
            speaking={!!speaker}
            action={speaker === lead.id ? "happy" : "thinking"}
            text={latest.get(lead.id)?.text}
          />
        </div>
        {[...helpers.values()].map((group) => {
          const task = group.at(-1)!;
          const working = group.some((a) => a.status === "working");
          const last = task.lines.at(-1);
          const action = working
            ? "coding"
            : task.status === "failed"
              ? "failed"
              : task.status === "waiting"
                ? "waiting"
                : last?.kind === "reply"
                  ? "happy"
                  : "success";
          return (
            <button
              type="button"
              className="min-w-36 flex-1 rounded-xl hover:bg-accent"
              key={task.helper.id}
              onClick={() => setSelected(task.helper)}
              aria-label={task.helper.name + " · " + group.map((a) => a.title).join(" · ")}
            >
              <StageSpeaker
                environmentId={environmentId}
                author={task.helper}
                active={speaker === task.helper.id}
                speaking={!!speaker}
                action={action}
                count={group.length}
                text={latest.get(task.helper.id)?.text}
              />
            </button>
          );
        })}
      </div>
      {selected && (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          <span className="max-w-32 shrink-0 truncate text-xs">@{selected.name}</span>
          <Input
            autoFocus
            maxLength={500}
            disabled={busy}
            placeholder={gt`Ask about this task`}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <Button size="sm" disabled={busy || !message.trim()} type="submit">
            <T>Send</T>
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setSelected(undefined)}>
            <T>Cancel</T>
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          <T>Could not reach this companion. Check the connection and daily budget.</T>
        </p>
      )}
    </div>
  );
}
