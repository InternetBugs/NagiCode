import {
  AgentTeamError,
  CommandId,
  MessageId,
  NodeId,
  type AgentTeamAction,
  type ModelSelection,
  type ThreadId,
} from "@t3tools/contracts";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { RemoteDelegation } from "../peer/RemoteDelegation.ts";
import type { ThreadManagementServiceShape } from "../orchestration-v2/ThreadManagementService.ts";
import { getTeam, patchTask, queueAgain, revert, type Services } from "./lifecycle.ts";
import { done, occupying, type Job, type Team } from "./team.ts";

export interface Runtime extends Services {
  readonly steerRemote?: RemoteDelegation["Service"]["steerTeamTask"];
  readonly threads?: Pick<
    ThreadManagementServiceShape,
    "dispatch" | "getThreadShell" | "getThreadRecords" | "sendToThread"
  >;
}

const unavailable = (cause?: unknown) => new AgentTeamError({ reason: "unavailable", cause });
type TaskAction = Extract<AgentTeamAction, { readonly type: "task" }>;

export const send = Effect.fn("AgentTeams.send")(function* (
  deps: Runtime,
  threadId: ThreadId,
  text: string,
  options: {
    model?: ModelSelection | null;
    mode?: "auto" | "steer" | "restart";
    user?: boolean;
  } = {},
) {
  if (!deps.threads) return;
  const shell = yield* deps.threads.getThreadShell(threadId).pipe(Effect.mapError(unavailable));
  if (!shell || shell.deletedAt || shell.archivedAt) return yield* unavailable();
  const key = yield* randomUuidV4;
  yield* deps.threads
    .sendToThread({
      threadId,
      projectId: shell.projectId,
      commandId: CommandId.make("team:" + key),
      messageId: MessageId.make("team:" + key),
      text,
      attachments: [],
      mode: options.mode ?? "auto",
      createdBy: options.user ? "user" : "system",
      creationSource: "server",
      ...(options.model ? { modelSelection: options.model } : {}),
    })
    .pipe(Effect.mapError(unavailable));
});

export const wake = Effect.fn("AgentTeams.wake")(function* (
  deps: Runtime,
  team: Team,
  reason: string,
) {
  if (team.status === "draining") {
    if (team.tasks.some((job) => job.status === "review"))
      yield* send(
        deps,
        team.threadId,
        "[Agent team] Review the remaining deliveries with agent_team status. Dispatch is closed.",
      );
    return;
  }
  if (!team.enabled || team.status !== "running" || !team.tasks.length) return;
  yield* send(
    deps,
    team.threadId,
    "[Agent team] " + reason + " Read agent_team status and continue the approved goal.",
  );
});

export const interrupt = Effect.fn("AgentTeams.interrupt")(function* (
  deps: Runtime,
  threadId: ThreadId,
  reason: string,
  job?: Job,
) {
  if (!deps.threads) return;
  const commandId = CommandId.make("team-stop:" + (yield* randomUuidV4));
  if (job?.environmentId && job.delegateId) {
    yield* deps.threads
      .dispatch({
        type: "delegated_task.remote.complete",
        parentThreadId: threadId,
        taskId: NodeId.make(job.delegateId),
        commandId,
        status: "interrupted",
        result: reason,
      })
      .pipe(Effect.mapError(unavailable));
    return;
  }
  if (job && !job.childThreadId) return yield* unavailable();
  yield* deps.threads
    .dispatch({
      type: "thread.stop",
      threadId: job?.childThreadId ?? threadId,
      commandId,
      reason,
      stopDelegatedTasks: !job,
    })
    .pipe(Effect.mapError(unavailable));
});

function changeJob(job: Job, action: TaskAction, now: number): Job | undefined {
  const current = { ...job, updatedAt: now };
  if (job.status === "merging" || done(job)) return undefined;
  switch (action.action) {
    case "pause":
      if (job.status !== "queued" && !occupying(job)) return undefined;
      return { ...current, status: "paused", previousStatus: job.status };
    case "stop":
      if (!occupying(job) && job.status !== "paused") return undefined;
      return { ...current, status: "cancelled", pausedByTeam: false };
    case "skip":
      return { ...current, status: "skipped", pausedByTeam: false };
    case "priority":
      return action.priority === undefined ? undefined : { ...current, priority: action.priority };
    case "review":
      if (job.status !== "review") return undefined;
      return queueAgain(
        job,
        now,
        action.text?.trim() || "Recheck your delivery and address the review.",
      );
    case "resume":
      if (job.status !== "paused") return undefined;
      return queueAgain(job, now, "Resume from the existing worktree.");
    case "retry":
      if (!["cancelled", "blocked", "failed", "reverted"].includes(job.status)) return undefined;
      return queueAgain(job, now, action.text?.trim() || "Retry the task and verify the result.");
    case "reassign":
      if (!action.companionId && !action.model) return undefined;
      return {
        ...queueAgain(job, now, "The assignment changed. Check prior work before continuing."),
        companionId: action.companionId ?? job.companionId,
        model: action.model ?? (action.companionId ? null : job.model),
      };
    case "message":
      if (!action.text?.trim()) return undefined;
      return {
        ...current,
        progress: [job.progress, action.text.trim()].filter(Boolean).join("\n").slice(-32000),
      };
    case "revert":
      return undefined;
  }
}

export const steerTask = Effect.fn("AgentTeams.steerTask")(function* (
  deps: Runtime,
  team: Team,
  job: Job,
  text: string,
  user: boolean,
) {
  if (job.environmentId && job.delegateId && deps.steerRemote) {
    if (!team.settings.remoteEnvironments.includes(job.environmentId))
      return yield* new AgentTeamError({ reason: "permission" });
    return yield* deps
      .steerRemote(team.threadId, NodeId.make(job.delegateId), text)
      .pipe(Effect.mapError(unavailable));
  }
  if (!job.childThreadId || job.environmentId || !deps.threads) return yield* unavailable();
  yield* send(deps, job.childThreadId, text, { mode: "steer", user });
});

export const actOnTask = Effect.fn("AgentTeams.actOnTask")(function* (
  deps: Runtime,
  action: TaskAction,
) {
  const { threadId, taskId } = action;
  if (action.action === "revert") return yield* revert(deps, threadId, taskId);
  const team = yield* getTeam(deps, threadId);
  const job = team.tasks.find((item) => item.id === taskId);
  if (!job) return yield* new AgentTeamError({ reason: "missing" });
  if (team.delivered || team.status === "completed")
    return yield* new AgentTeamError({ reason: "blocked" });
  const stopping = occupying(job) && ["pause", "stop", "skip", "reassign"].includes(action.action);
  if (stopping && job.status === "starting" && !job.delegateId)
    return yield* new AgentTeamError({ reason: "busy" });
  if (action.action === "message" && occupying(job) && action.text?.trim()) {
    yield* steerTask(deps, team, job, action.text.trim(), true);
  }
  const changed = yield* patchTask(deps, threadId, taskId, (current, now) =>
    current.delegateId === job.delegateId ? changeJob(current, action, now) : undefined,
  );
  if (stopping) {
    yield* interrupt(deps, threadId, "Team task " + action.action, job).pipe(
      Effect.tapError(() =>
        patchTask(deps, threadId, taskId, (current) =>
          current === changed.tasks.find((item) => item.id === taskId) ? job : current,
        ).pipe(Effect.ignore),
      ),
    );
  }
  if (action.action !== "message" || !occupying(job))
    yield* wake(deps, changed, `Task ${taskId}: ${action.action}.`);
  return changed;
});

export const control = Effect.fn("AgentTeams.control")(function* (
  deps: Runtime,
  id: ThreadId,
  action: "pause" | "resume" | "stop",
) {
  const now = yield* Clock.currentTimeMillis;
  const team = yield* deps.store.change(id, (current) => {
    if ((!current.enabled && current.status !== "draining") || current.status === "completed")
      return new AgentTeamError({ reason: "blocked" });
    if (action === "resume") {
      if (!["paused", "blocked", "stopped"].includes(current.status))
        return new AgentTeamError({ reason: "invalid" });
      return {
        ...current,
        enabled: true,
        status: current.tasks.length ? "running" : "ready",
        message: "",
        leadRetries: 0,
        tasks: current.tasks.map((job) =>
          job.status === "paused" && job.pausedByTeam
            ? queueAgain(job, now, "Resume the team goal.")
            : job,
        ),
      };
    }
    if (current.tasks.some((job) => job.status === "starting" && !job.delegateId))
      return new AgentTeamError({ reason: "busy" });
    return {
      ...current,
      status: action === "pause" ? "paused" : "stopped",
      tasks: current.tasks.map((job) =>
        occupying(job) || (job.status === "paused" && job.pausedByTeam)
          ? {
              ...job,
              status: action === "pause" ? ("paused" as const) : ("cancelled" as const),
              pausedByTeam: action === "pause",
              updatedAt: now,
            }
          : job,
      ),
    };
  });
  if (action === "resume") yield* wake(deps, team, "The user resumed the goal.");
  else yield* interrupt(deps, id, "Team " + action);
  return team;
});
