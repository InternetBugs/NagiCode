import type { AgentTeamError, ModelSelection, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as Git from "./git.ts";
import { applicableModel, canReserve, type Job, type Ledger, type Team } from "./team.ts";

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
  | { readonly type: "reserve"; readonly team: Team; readonly ledger: Ledger; readonly job: Job };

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
  if (request.isRetry) return { type: "reuse", team, job };
  const reason = canReserve(ledger, team, job, now);
  if (reason !== null) return refuse("invalid_request", reasonMessage(reason));
  return { type: "reserve", team, ledger, job };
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

export function reservedJob(
  job: Job,
  checkout: Git.TaskCheckout,
  now: number,
  isRetry: boolean,
): Job {
  return {
    ...job,
    status: "starting",
    branch: checkout.branch,
    worktreePath: checkout.cwd,
    baseSha: checkout.baseSha,
    previousStatus: job.status,
    attempts: isRetry ? job.attempts : job.attempts + 1,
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

export function teamModel(team: Team, job: Job): ModelSelection | undefined {
  return job.model ?? applicableModel(team, job);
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
