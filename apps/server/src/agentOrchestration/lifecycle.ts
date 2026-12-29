import {
  AgentTeamError,
  agentTeamRevertBlockers,
  type OrchestrationV2Subagent,
  type ThreadId,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import type { ThreadManagementServiceShape } from "../orchestration-v2/ThreadManagementService.ts";
import type * as Git from "./git.ts";
import { addActivity } from "./plan.ts";
import type * as TeamStore from "./TeamStore.ts";
import {
  done,
  isWriteJob,
  occupying,
  replaceJob,
  resolveJobMember,
  withinScope,
  type Job,
  type Team,
} from "./team.ts";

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

function checkout(job: Job): Git.TaskCheckout | undefined {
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
    conflictPaths: _conflictPaths,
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
): Effect.fn.Return<string | undefined, AgentTeamError> {
  if (task.origin !== "app_owned") return undefined;
  const team = (yield* deps.store.read).teams.find((item) => item.threadId === task.threadId);
  const job = team?.tasks.find((item) => item.delegateId === task.id);
  if (!team || !job || !occupying(job)) return undefined;
  const eventAt = DateTime.toEpochMillis(task.updatedAt);
  const terminal =
    task.status === "completed" ||
    task.status === "failed" ||
    task.status === "cancelled" ||
    task.status === "interrupted";
  if (!terminal && (job.eventAt ?? 0) >= eventAt) return undefined;
  const child =
    task.status === "failed" && job.childThreadId && deps.threads
      ? yield* deps.threads.getThreadShell(job.childThreadId).pipe(Effect.orElseSucceed(() => null))
      : null;
  const limited = child?.status === "failed" && child.lastErrorClass === "usage_limit";
  if (limited && job.status === "waiting" && (job.eventAt ?? 0) >= eventAt) return undefined;
  const update = task.result?.trim() || task.progress?.trim();
  const tree = checkout(job);
  const usesWorktree = Boolean(tree && team.integration);

  if (task.status === "completed" && usesWorktree && tree && team.integration && isWriteJob(job)) {
    // Auto-commit any clean edits the member left uncommitted so forgetting `git commit` never stalls.
    yield* deps.git
      .commitWorktreeChanges({
        integration: team.integration,
        task: tree,
        message: `Workgroup task: ${job.title}`,
      })
      .pipe(Effect.ignore);
  }

  const delivery =
    task.status === "completed" && usesWorktree && tree && team.integration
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
    if (!usesWorktree) {
      // Shared workspace or read-only task completes immediately without a worktree checkout.
      return { ...next, status: "completed" };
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

  if (terminal && task.status === "completed" && !usesWorktree) {
    const now = yield* Clock.currentTimeMillis;
    const member = resolveJobMember(team, job);
    yield* deps.store
      .change(task.threadId, (current) =>
        addActivity(
          current,
          job.id,
          `${member?.name ?? job.title} completed "${job.title}".`,
          now,
          {
            kind: "report",
            ...(member ? { memberId: member.id, authorName: member.name } : {}),
            ...(job.companionId ? { companionId: job.companionId } : {}),
          },
        ),
      )
      .pipe(Effect.ignore);
  }

  return terminal ? job.id : undefined;
});

type Verdict = {
  readonly taskId: string;
  readonly verification: string;
  readonly deliverySha?: string;
  readonly approvePaths?: readonly string[];
  readonly preferTheirs?: boolean;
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
    !["review", "merging", "blocked"].includes(job.status)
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
      ...(input.preferTheirs ? { preferTheirs: true } : {}),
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
    const item = current.tasks.find((entry) => entry.id === job.id);
    if (!item || item.deliverySha !== deliverySha)
      return new AgentTeamError({ reason: "conflict" });
    return {
      ...replaceJob(current, {
        ...item,
        status: "merged",
        receipt: merged,
        conflictPaths: [],
        updatedAt,
      }),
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
  if (agentTeamRevertBlockers(team.tasks, id).length)
    return yield* new AgentTeamError({ reason: "blocked" });
  if (team.roundSummary?.appliedToWorkspace) {
    yield* deps.git
      .revertReceiptFromWorkspace({
        integration: team.integration,
        receipt: job.receipt,
      })
      .pipe(Effect.mapError(gitFailure));
  }
  const reverted = yield* deps.git
    .revert({
      integration: team.integration,
      receipt: job.receipt,
      validate: ({ changedPaths }) =>
        Effect.succeed(changedPaths.every((file) => job.changedPaths.includes(file))),
    })
    .pipe(Effect.mapError(gitFailure));
  const now = yield* Clock.currentTimeMillis;
  return yield* deps.store.change(threadId, (current) => {
    const next = {
      ...replaceJob(current, { ...job, status: "reverted", updatedAt: now }),
      status: current.enabled ? ("running" as const) : ("off" as const),
      integrationHead: reverted.afterSha,
    };
    return addActivity(next, job.id, `Reverted changes from "${job.title}".`, now, {
      kind: "delivery",
    });
  });
});

export const undoRound = Effect.fn("AgentTeams.undoRound")(function* (
  deps: Services,
  threadId: ThreadId,
) {
  const team = yield* getTeam(deps, threadId);
  const ref = team.baselineSnapshotRef;
  const cwd = team.baselineSourceCwd ?? team.integration?.sourceCwd;
  if (!ref || !cwd) return yield* new AgentTeamError({ reason: "invalid" });
  yield* deps.git.restoreBaseline({ cwd, ref }).pipe(Effect.mapError(gitFailure));
  const now = yield* Clock.currentTimeMillis;
  return yield* deps.store.change(threadId, (current) => {
    const next: Team = {
      ...current,
      status: current.enabled ? "ready" : "off",
      deliveredToSource: false,
      roundSummary: current.roundSummary
        ? {
            ...current.roundSummary,
            appliedToWorkspace: false,
            undoable: false,
            note: "Restored workspace back to the pre-round snapshot.",
          }
        : null,
      tasks: current.tasks.map((job) =>
        job.status === "merged" || job.status === "completed"
          ? { ...job, status: "reverted" as const, updatedAt: now }
          : job,
      ),
    };
    return addActivity(
      next,
      "lead",
      "Undid the whole round and restored the workspace snapshot.",
      now,
      {
        kind: "delivery",
      },
    );
  });
});

export const finish = Effect.fn("AgentTeams.finish")(function* (
  deps: Services,
  id: ThreadId,
  message: string,
  deliver: boolean,
) {
  const team = yield* getTeam(deps, id);
  if (team.delivered) return team;
  if (!team.tasks.length || !team.tasks.every(done))
    return yield* new AgentTeamError({ reason: "blocked" });
  if (!team.integration) {
    return yield* deps.store.change(id, (current) => ({
      ...current,
      status: "completed",
      message: message || current.message,
    }));
  }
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
