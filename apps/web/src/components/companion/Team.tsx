import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  AuthOrchestrationReadScope,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  type CompanionAuthor,
  type CompanionTeamCommand,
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
import { PortraitContext, usePortraitLibrary, usePortraits, type Action } from "./portraits";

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
export function TeamHistory(props: ThreadProps & { taskId: string }) {
  const enabled = useTeamAccess(props.environmentId);
  return enabled ? <TaskDialogue {...props} /> : null;
}
function TaskDialogue({ environmentId, threadId, taskId }: ThreadProps & { taskId: string }) {
  const task = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId), (result) =>
    AsyncResult.getOrElse(result, () => null)?.assignments.find((a) => a.id === taskId),
  );
  if (!task) return null;
  return (
    <div className="my-2 space-y-2 border-l border-border/70 pl-3 text-sm">
      {task.lines.map((line) => (
        <div
          key={line.at + "/" + line.kind + "/" + line.author?.id}
          className="flex items-start gap-2"
        >
          {line.author && <TeamFace environmentId={environmentId} author={line.author} />}
          <div className="min-w-0">
            <span className="mr-2 font-medium">{line.author?.name ?? <T>You</T>}</span>
            <span className="wrap-anywhere text-foreground/85">{line.text}</span>
          </div>
        </div>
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
  const floating = usePortraits((state) => state.display.floating);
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
  const helpers = new Map<string, CompanionAssignment[]>();
  for (const task of tasks) {
    if (
      task.status === "cancelled" ||
      (task.settled && (task.lines.at(-1)?.at ?? task.at) + 8000 <= now)
    )
      continue;
    const group = helpers.get(task.helper.id) ?? [];
    group.push(task);
    helpers.set(task.helper.id, group);
  }
  if (!helpers.size && !selected) return null;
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
    <div className="mb-1 space-y-1 rounded-xl border border-border/60 bg-background/95 p-2 shadow-xs">
      <div className="flex gap-3 overflow-x-auto">
        {!floating && helpers.size > 0 && (
          <TeamFace
            environmentId={environmentId}
            author={[...helpers.values()][0]![0]!.lead}
            action="thinking"
            height={88}
          />
        )}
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
              className="flex min-w-48 flex-1 items-center gap-2 rounded-lg px-1 text-left hover:bg-accent"
              key={task.helper.id}
              onClick={() => setSelected(task.helper)}
              aria-label={task.helper.name + " · " + group.map((a) => a.title).join(" · ")}
            >
              <TeamFace
                environmentId={environmentId}
                author={task.helper}
                action={action}
                height={88}
              />
              <span className="min-w-0 text-xs">
                <strong className="block truncate">
                  {task.helper.name}
                  {group.length > 1 && " · " + group.length}
                </strong>
                <span className="mt-1 line-clamp-3 wrap-anywhere text-muted-foreground">
                  {last?.author?.name && last.author.name + " · "}
                  {last?.text || task.progress || task.title}
                </span>
              </span>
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
          <span className="text-xs">@{selected.name}</span>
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
