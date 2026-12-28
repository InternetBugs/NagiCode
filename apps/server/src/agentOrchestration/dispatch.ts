import {
  AgentTeamError,
  type ModelSelection,
  type OrchestratorMcpTarget,
  type ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as Git from "./git.ts";
import { canReserve, type Job, type Ledger, type Team } from "./team.ts";
import type * as TeamStore from "./TeamStore.ts";

export interface DispatchRequest {
  readonly callerThreadId: ThreadId;
  readonly clientRequestId: string | undefined;
  readonly isolation: "shared" | "worktree" | undefined;
  readonly remote: boolean;
  /** A replay of a delegation whose command already has a receipt. */
  readonly isRetry: boolean;
}

export interface Refusal {
  readonly code: "capability_denied" | "invalid_request";
  readonly message: string;
}

export type DispatchDecision =
  | { readonly type: "passthrough" }
  | { readonly type: "refuse"; readonly refusal: Refusal }
  | { readonly type: "reuse"; readonly team: Team; readonly job: Job }
  | { readonly type: "reserve"; readonly team: Team; readonly job: Job };

const refuse = (code: Refusal["code"], message: string): DispatchDecision => ({
  type: "refuse",
  refusal: { code, message },
});

const reasonMessages: Partial<Record<AgentTeamError["reason"], string>> = {
  blocked:
    "This task cannot start yet: the team must be running and every task it depends on must be finished.",
  permission: "That environment is not on the team's list of allowed environments.",
  capacity:
    "No free slot: the team is at its concurrency, budget or task limit. Wait for a running task to finish.",
  busy: "That task has already been dispatched; send it instructions or wait for its result instead.",
  conflict:
    "Another running task owns one of this task's paths. Change the plan so the paths do not overlap.",
};

const reasonMessage = (reason: AgentTeamError["reason"]): string =>
  reasonMessages[reason] ?? "This task cannot start right now.";

/** A refusal as a reason the store's error type can carry; its text rides in the error's cause. */
export function refusalReason(code: Refusal["code"]): AgentTeamError["reason"] {
  return code === "capability_denied" ? "permission" : "invalid";
}

/** Whether `delegate_task` from this thread runs under a team plan, and with which task. */
export function gateDispatch(
  ledger: Ledger,
  request: DispatchRequest,
  now: number,
): DispatchDecision {
  if (
    ledger.teams.some((team) =>
      team.tasks.some((job) => job.childThreadId === request.callerThreadId),
    )
  ) {
    return refuse(
      "capability_denied",
      "This thread is a team task, and only the main window dispatches work. Report progress or ask for help with the agent_team tool instead.",
    );
  }
  const team = ledger.teams.find((item) => item.threadId === request.callerThreadId);
  if (team === undefined || !team.enabled) return { type: "passthrough" };
  if (request.isRetry) {
    // A replay is never refused: it continues the team task whose command was accepted, and any
    // other accepted command (one from before the team existed) replays as it did then.
    const started = team.tasks.find((item) => item.id === request.clientRequestId);
    return started !== undefined &&
      started.branch !== null &&
      started.worktreePath !== null &&
      started.baseSha !== undefined
      ? { type: "reuse", team, job: started }
      : { type: "passthrough" };
  }
  if (team.integration === undefined) {
    return refuse(
      "invalid_request",
      "The team has no integration worktree; turn orchestration off and on again.",
    );
  }
  if (request.remote) {
    return refuse("invalid_request", "A team task cannot run on another machine yet.");
  }
  if (request.isolation !== "worktree") {
    return refuse(
      "invalid_request",
      'A team task must run in its own worktree: pass isolation: "worktree".',
    );
  }
  if (request.clientRequestId === undefined) {
    return refuse(
      "invalid_request",
      "Pass the planned task's id as clientRequestId, so the dispatch is bound to that task and safe to retry.",
    );
  }
  const job = team.tasks.find((item) => item.id === request.clientRequestId);
  if (job === undefined) {
    return refuse(
      "invalid_request",
      `The team has no task "${request.clientRequestId}". Add it to the plan with the agent_team tool first.`,
    );
  }
  const reason = canReserve(ledger, team, job, now);
  if (reason !== null) return refuse("invalid_request", reasonMessage(reason));
  return { type: "reserve", team, job };
}

/** The checkout a task works in: its own from the integration head, or the one a failed attempt left behind. */
export function openTaskCheckout(
  git: Git.AgentOrchestrationGit["Service"],
  team: Team,
  job: Job,
): Effect.Effect<Git.TaskCheckout, Git.AgentOrchestrationGitError> {
  const integration = team.integration;
  if (integration === undefined) {
    return Effect.fail(new Git.AgentOrchestrationGitError({ reason: "invalid-checkout" }));
  }
  if (job.branch !== null && job.worktreePath !== null && job.baseSha !== undefined) {
    return git.attachTask({
      integration,
      cwd: job.worktreePath,
      branch: job.branch,
      baseSha: job.baseSha,
    });
  }
  return git.createTask({ integration, id: job.id, title: job.title });
}

/** The task while it holds a slot, before its worktree exists. */
export function slotJob(job: Job, now: number, isRetry: boolean): Job {
  return {
    ...job,
    status: "starting",
    previousStatus: job.status,
    attempts: isRetry ? job.attempts : job.attempts + 1,
    eventAt: now,
    updatedAt: now,
  };
}

/** The same task once its checkout is known. */
export function checkoutJob(job: Job, checkout: Git.TaskCheckout, now: number): Job {
  return {
    ...job,
    branch: checkout.branch,
    worktreePath: checkout.cwd,
    baseSha: checkout.baseSha,
    eventAt: now,
    updatedAt: now,
  };
}

export function dispatchedJob(
  job: Job,
  binding: { readonly childThreadId: ThreadId | null; readonly delegateId: string },
  now: number,
): Job {
  return {
    ...job,
    status: "working",
    childThreadId: binding.childThreadId,
    delegateId: binding.delegateId,
    eventAt: now,
    updatedAt: now,
  };
}

export function failedJob(job: Job, reason: string, now: number): Job {
  return {
    ...job,
    status: "failed",
    progress: `${job.progress}${job.progress.length === 0 ? "" : "\n"}Dispatch failed: ${reason}`,
    eventAt: now,
    updatedAt: now,
  };
}

export type TeamTaskOutcome =
  | { readonly type: "reserved"; readonly checkout: Git.TaskCheckout }
  | {
      readonly type: "dispatched";
      readonly childThreadId: ThreadId | null;
      readonly delegateId: string;
    }
  | { readonly type: "failed"; readonly reason: string };

/** Notes what happened to a task after its dispatch started. Never fails: a lost record must not mask the dispatch's own result. */
export function recordTeamTask(
  store: TeamStore.TeamStore["Service"],
  threadId: ThreadId,
  taskId: string,
  now: number,
  outcome: TeamTaskOutcome,
): Effect.Effect<void> {
  return store
    .change(threadId, (team) => {
      const job = team.tasks.find((item) => item.id === taskId);
      if (job === undefined) return team;
      const updated =
        outcome.type === "failed"
          ? failedJob(job, outcome.reason, now)
          : outcome.type === "reserved"
            ? checkoutJob(job, outcome.checkout, now)
            : dispatchedJob(job, outcome, now);
      return { ...team, tasks: team.tasks.with(team.tasks.indexOf(job), updated) };
    })
    .pipe(
      Effect.asVoid,
      Effect.catch((error) =>
        Effect.logWarning("Unable to record a team task's dispatch outcome.", {
          reason: error.reason,
        }),
      ),
    );
}

export interface TeamTask {
  readonly team: Team;
  /** The task as the plan had it when the gate ran. */
  readonly job: Job;
  /** Absent for a replay, which continues the command that was already accepted. */
  readonly checkout: Git.TaskCheckout | undefined;
}

/**
 * Binds a dispatch to its team task: the slot is taken under the store's own lock, so two calls
 * for one slot cannot both pass the gate, and the checkout is opened outside that lock because
 * the store's decide step must stay pure.
 */
export const reserveTeamTask = Effect.fn("AgentOrchestration.reserveTeamTask")(function* (
  store: TeamStore.TeamStore["Service"],
  git: Git.AgentOrchestrationGit["Service"],
  request: DispatchRequest,
  now: number,
) {
  const seen: { decision: DispatchDecision | undefined } = { decision: undefined };
  yield* store.change(request.callerThreadId, (team, ledger) => {
    const decision = gateDispatch(ledger, request, now);
    seen.decision = decision;
    if (decision.type === "reserve") {
      return {
        ...team,
        tasks: team.tasks.with(team.tasks.indexOf(decision.job), slotJob(decision.job, now, false)),
      };
    }
    if (decision.type === "refuse") {
      return new AgentTeamError({
        reason: refusalReason(decision.refusal.code),
        cause: decision.refusal.message,
      });
    }
    return team;
  });
  const decision = seen.decision;
  if (decision?.type === "reuse") {
    return { team: decision.team, job: decision.job, checkout: undefined };
  }
  if (decision?.type !== "reserve") return undefined;
  const { team, job } = decision;
  const checkout = yield* openTaskCheckout(git, team, job).pipe(
    Effect.tapError((error) =>
      recordTeamTask(store, team.threadId, job.id, now, {
        type: "failed",
        reason: `Could not open the task's worktree: ${error.message}`,
      }),
    ),
  );
  yield* recordTeamTask(store, team.threadId, job.id, now, { type: "reserved", checkout });
  return { team, job, checkout };
});

/**
 * Which model a team task runs on, most specific first: the model the user reassigned it to, the
 * fallback configured for a failed attempt, the preset's model for the role, the companion's own
 * model, the orchestration default for the role, then what the main window inherited or asked for.
 * In orchestration mode the team owns model choice, so a `delegate_task` target is the last resort.
 */
export function teamDispatchTarget(
  team: Team,
  job: Job,
  requested: OrchestratorMcpTarget | undefined,
  companion: OrchestratorMcpTarget | undefined,
): OrchestratorMcpTarget | undefined {
  const fromModel = (model: ModelSelection | undefined): OrchestratorMcpTarget | undefined =>
    model === undefined
      ? undefined
      : {
          providerInstanceId: model.instanceId,
          model: model.model,
          ...(model.options === undefined ? {} : { options: model.options }),
        };
  const preset = team.settings.presets.find(({ name }) => name === team.preset);
  const fallback =
    job.attempts > 0 ? team.settings.fallbacks[job.role]?.[job.attempts - 1] : undefined;
  return (
    fromModel(job.model ?? undefined) ??
    fromModel(fallback) ??
    fromModel(preset?.models[job.role]) ??
    companion ??
    fromModel(job.companionId ? undefined : team.settings.models[job.role]) ??
    requested
  );
}

/** What the child is told about its task, on top of the task text it was given. */
export function taskBrief(job: Job): string {
  const lines = [`Team task "${job.id}": ${job.title}`, job.description];
  if (job.paths.length > 0) {
    lines.push(
      `You own these paths: ${job.paths.join(", ")}.`,
      "Another task may own the rest. If a change outside your paths is unavoidable, list it in your progress report instead of editing it, unless the main window told you to.",
    );
  }
  lines.push(
    "Do not delegate, start other agents, or run any tool that spawns work: the main window dispatches every task.",
    `Commit your work on this branch before you finish, and report what you did with the agent_team tool (action "progress", taskId "${job.id}").`,
  );
  return lines.join("\n\n");
}
