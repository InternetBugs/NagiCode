import { AgentTeamError, type OrchestrationV2Subagent, type ThreadId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import type { ThreadManagementServiceShape } from "../orchestration-v2/ThreadManagementService.ts";
import type * as Git from "./git.ts";
import type * as TeamStore from "./TeamStore.ts";
import { done, occupying, replaceJob, withinScope, type Job, type Team } from "./team.ts";

export interface Services {
  readonly threads?: Pick<ThreadManagementServiceShape, "getThreadShell">;
  readonly store: TeamStore.TeamStore["Service"];
  readonly git: Git.AgentOrchestrationGit["Service"];
}

export function gitFailure(cause: Git.AgentOrchestrationGitError) {
  switch (cause.reason) {
    case "dirty":
      return new AgentTeamError({ reason: "dirty", cause });
    case "missing-head":
    case "not-repository":
      return new AgentTeamError({ reason: "not_git", cause });
    case "validation":
      return new AgentTeamError({ reason: "validation", cause });
    case "conflict":
    case "stale":
      return new AgentTeamError({ reason: "conflict", cause });
    default:
      return new AgentTeamError({ reason: "invalid", cause });
  }
}

export function checkout(job: Job): Git.TaskCheckout | undefined {
  if (!job.worktreePath || !job.branch || !job.baseSha) return undefined;
  return { cwd: job.worktreePath, branch: job.branch, baseSha: job.baseSha, owned: true };
}

export const getTeam = Effect.fn("AgentTeams.getTeam")(function* (deps: Services, id: ThreadId) {
  const team = (yield* deps.store.read).teams.find((item) => item.threadId === id);
  if (!team) return yield* new AgentTeamError({ reason: "missing" });
  return team;
});

export const patchTask = Effect.fn("AgentTeams.patchTask")(function* (
  deps: Services,
  threadId: ThreadId,
  taskId: string,
  patch: (job: Job, now: number, team: Team) => Job | undefined,
) {
  const now = yield* Clock.currentTimeMillis;
  return yield* deps.store.change(threadId, (team) => {
    const current = team.tasks.find((job) => job.id === taskId);
    if (!current) return new AgentTeamError({ reason: "missing" });
    const updated = patch(current, now, team);
    if (updated === undefined) return new AgentTeamError({ reason: "unavailable" });
    return current === updated ? team : replaceJob(team, updated);
  });
});

export function queueAgain(job: Job, now: number, note: string): Job {
  const {
    delegateId: _delegate,
    expectedDelegateId: _pending,
    remoteChild: _remote,
    deliverySha: _delivery,
    pausedByTeam: _paused,
    ...prior
  } = job;
  return {
    ...prior,
    ...(job.childThreadId
      ? { previousChildren: [...(job.previousChildren ?? []), job.childThreadId] }
      : {}),
    status: "queued",
    childThreadId: null,
    model: null,
    progress: [job.progress, note].filter(Boolean).join("\n").slice(-32000),
    commits: [],
    changedPaths: [],
    verification: "",
    updatedAt: now,
    eventAt: now,
  };
}

export const observeTask = Effect.fn("AgentTeams.observeTask")(function* (
  deps: Services,
  task: Pick<
    OrchestrationV2Subagent,
    "origin" | "id" | "threadId" | "status" | "progress" | "result" | "updatedAt"
  >,
) {
  if (task.origin !== "app_owned") return;
  const team = (yield* deps.store.read).teams.find((item) => item.threadId === task.threadId);
  const job = team?.tasks.find((item) => item.delegateId === task.id);
  if (!team || !job || !occupying(job)) return;
  const eventAt = DateTime.toEpochMillis(task.updatedAt);
  const terminal =
    task.status === "completed" ||
    task.status === "failed" ||
    task.status === "cancelled" ||
    task.status === "interrupted";
  if (!terminal && (job.eventAt ?? 0) >= eventAt) return;
  const child =
    task.status === "failed" && job.childThreadId && deps.threads
      ? yield* deps.threads.getThreadShell(job.childThreadId).pipe(Effect.orElseSucceed(() => null))
      : null;
  const limited = child?.status === "failed" && child.lastErrorClass === "usage_limit";
  if (limited && job.status === "waiting" && (job.eventAt ?? 0) >= eventAt) return;
  const update = task.result?.trim() || task.progress?.trim();
  const tree = checkout(job);
  const delivery =
    task.status === "completed" && tree && team.integration
      ? yield* deps.git.delivery({ integration: team.integration, task: tree }).pipe(Effect.result)
      : undefined;
  yield* patchTask(deps, task.threadId, job.id, (current, now, state) => {
    if (
      current.delegateId !== task.id ||
      !occupying(current) ||
      (!terminal && (current.eventAt ?? 0) >= eventAt)
    )
      return current;
    const next = {
      ...current,
      updatedAt: now,
      eventAt,
      progress: update
        ? current.progress.endsWith(update)
          ? current.progress
          : [current.progress, update].filter(Boolean).join("\n").slice(-32000)
        : current.progress,
    };
    if (limited) return { ...next, status: "waiting" };
    if (!terminal) return { ...next, status: task.status === "waiting" ? "waiting" : "working" };
    if (task.status === "cancelled") return { ...next, status: "cancelled" };
    if (task.status !== "completed") {
      if (
        !state.enabled ||
        state.status !== "running" ||
        current.attempts > state.settings.retries
      ) {
        return { ...next, status: "blocked" };
      }
      return queueAgain(next, now, "Resume from the existing checkout and verify prior changes.");
    }
    if (!delivery || delivery._tag === "Failure") {
      return {
        ...next,
        status: "blocked",
        progress: (
          next.progress +
          "\nDelivery: " +
          (delivery?.failure.reason ?? "missing checkout")
        ).slice(-32000),
      };
    }
    const { headSha, commits, changedPaths } = delivery.success;
    return { ...next, status: "review", commits, changedPaths, deliverySha: headSha };
  });
});

type Verdict = {
  readonly taskId: string;
  readonly verification: string;
  readonly deliverySha?: string;
  readonly approvePaths?: readonly string[];
};

export const accept = Effect.fn("AgentTeams.accept")(function* (
  deps: Services,
  threadId: ThreadId,
  input: Verdict,
) {
  const team = yield* getTeam(deps, threadId);
  const job = team.tasks.find((item) => item.id === input.taskId);
  if (!job || !team.integration) return yield* new AgentTeamError({ reason: "missing" });
  if (job.status === "merged" || job.status === "completed") return team;
  if (
    (!["running", "draining", "blocked"].includes(team.status) &&
      !(team.status === "paused" && team.message.startsWith("Team budget reached."))) ||
    !["review", "merging"].includes(job.status)
  ) {
    return yield* new AgentTeamError({ reason: "blocked" });
  }
  const task = checkout(job);
  const integration = team.integration;
  if (!task || !job.deliverySha || !input.verification.trim())
    return yield* new AgentTeamError({ reason: "validation" });
  const deliverySha = job.deliverySha;
  if (input.deliverySha !== deliverySha) return yield* new AgentTeamError({ reason: "conflict" });
  const allowed = (file: string) =>
    withinScope(file, job.paths) || input.approvePaths?.includes(file) === true;
  if (!job.changedPaths.every(allowed)) return yield* new AgentTeamError({ reason: "permission" });
  if (
    job.changedPaths.some(
      (path) =>
        !withinScope(path, job.paths) &&
        team.tasks.some(
          (other) =>
            other.id !== job.id &&
            occupying(other) &&
            other.paths.length > 0 &&
            withinScope(path, other.paths),
        ),
    )
  )
    return yield* new AgentTeamError({ reason: "conflict" });
  const verification = input.verification.trim();
  const empty = task.baseSha === deliverySha;
  const pending = yield* patchTask(deps, threadId, job.id, (current, now, state) => {
    if (current !== job || state.status !== team.status) return undefined;
    return {
      ...job,
      verification,
      approvedPaths: input.approvePaths ?? [],
      status: empty ? "completed" : "merging",
      updatedAt: now,
    };
  });
  const cleanup = Effect.fn("AgentTeams.cleanup")(function* (
    saved: Team,
    receipt?: Git.MergeReceipt,
  ) {
    if (!team.settings.cleanup) return saved;
    const removed = yield* deps.git
      .cleanup({ integration, task, ...(receipt ? { receipt } : {}) })
      .pipe(Effect.orElseSucceed(() => false));
    if (!removed) return saved;
    return yield* patchTask(deps, threadId, job.id, (item) => ({ ...item, worktreePath: null }));
  });
  if (empty) return yield* cleanup(pending);
  const merged = yield* deps.git
    .merge({
      integration,
      task,
      deliverySha,
      strategy: team.settings.strategy,
      validate: ({ changedPaths }) => Effect.succeed(changedPaths.every(allowed)),
    })
    .pipe(
      Effect.tapError((cause) =>
        patchTask(deps, threadId, job.id, (item, now) => ({
          ...item,
          status: "review",
          updatedAt: now,
          progress: [item.progress, "Merge: " + cause.reason, ...(cause.paths ?? [])]
            .join("\n")
            .slice(-32000),
        })).pipe(Effect.ignore),
      ),
      Effect.mapError(gitFailure),
    );
  const updatedAt = yield* Clock.currentTimeMillis;
  const saved = yield* deps.store.change(threadId, (current) => {
    const item = current.tasks.find((task) => task.id === job.id);
    if (!item || item.deliverySha !== deliverySha)
      return new AgentTeamError({ reason: "conflict" });
    return {
      ...replaceJob(current, { ...item, status: "merged", receipt: merged, updatedAt }),
      integrationHead: merged.afterSha,
    };
  });
  return yield* cleanup(saved, merged);
});

export const revert = Effect.fn("AgentTeams.revert")(function* (
  deps: Services,
  threadId: ThreadId,
  id: string,
) {
  const team = yield* getTeam(deps, threadId);
  const job = team.tasks.find((item) => item.id === id);
  if (team.delivered || !job?.receipt || job.status !== "merged" || !team.integration)
    return yield* new AgentTeamError({ reason: "invalid" });
  if (
    team.tasks.some(
      (item) =>
        item.dependencies.includes(id) &&
        item.status !== "queued" &&
        item.status !== "skipped" &&
        item.status !== "reverted",
    )
  )
    return yield* new AgentTeamError({ reason: "blocked" });
  const reverted = yield* deps.git
    .revert({
      integration: team.integration,
      receipt: job.receipt,
      validate: ({ changedPaths }) =>
        Effect.succeed(changedPaths.every((file) => job.changedPaths.includes(file))),
    })
    .pipe(Effect.mapError(gitFailure));
  const now = yield* Clock.currentTimeMillis;
  return yield* deps.store.change(threadId, (current) => ({
    ...replaceJob(current, { ...job, status: "reverted", updatedAt: now }),
    status: current.enabled ? "running" : "off",
    integrationHead: reverted.afterSha,
  }));
});

export const finish = Effect.fn("AgentTeams.finish")(function* (
  deps: Services,
  id: ThreadId,
  message: string,
  deliver: boolean,
) {
  const team = yield* getTeam(deps, id);
  if (team.delivered) return team;
  if (!team.tasks.length || !team.tasks.every(done) || !team.integration)
    return yield* new AgentTeamError({ reason: "blocked" });
  const integration = team.integration;
  const state = yield* deps.git.inspect(integration.cwd).pipe(Effect.mapError(gitFailure));
  if (!state.headSha || state.branch !== integration.branch || state.dirtyPaths.length)
    return yield* new AgentTeamError({ reason: "dirty" });
  if (team.integrationHead && team.integrationHead !== state.headSha)
    return yield* new AgentTeamError({ reason: "conflict" });
  if (deliver && !integration.sourceBranch) return yield* new AgentTeamError({ reason: "invalid" });
  const receipt =
    deliver && integration.sourceBranch
      ? yield* deps.git
          .deliver({
            integration,
            targetBranch: integration.sourceBranch,
            expectedTargetSha: integration.sourceSha,
            deliverySha: state.headSha,
            strategy: team.settings.strategy,
            validate: ({ headSha }) => Effect.succeed(headSha !== integration.sourceSha),
          })
          .pipe(Effect.mapError(gitFailure))
      : undefined;
  return yield* deps.store.change(id, (current) => {
    if (!current.tasks.every(done)) return new AgentTeamError({ reason: "busy" });
    return {
      ...current,
      status: "completed",
      message: message || current.message,
      ...(receipt ? { delivered: receipt, deliveredToSource: true } : {}),
    };
  });
});
