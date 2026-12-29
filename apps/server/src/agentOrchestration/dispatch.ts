import {
  AgentTeamError,
  companionRunAuthor,
  threadCompanions,
  type ProjectId,
  type RunId,
  type EnvironmentId,
  type ModelSelection,
  type OrchestratorMcpTarget,
  type ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import type * as CompanionMemory from "../companion/Memory.ts";
import { chooseHelper } from "../companion/team.ts";
import type * as ServerSettings from "../serverSettings.ts";
import * as Git from "./git.ts";
import {
  canReserve,
  dispatchKey,
  isWriteJob,
  type Job,
  type Ledger,
  replaceJob,
  resolveJobMember,
  type Team,
} from "./team.ts";
import type * as TeamStore from "./TeamStore.ts";

export interface DispatchRequest {
  readonly callerThreadId: ThreadId;
  readonly expectedDelegateId?: string;
  readonly clientRequestId: string | undefined;
  readonly isolation: "shared" | "worktree" | undefined;
  readonly remote: boolean;
  readonly environmentId?: EnvironmentId | undefined;
  readonly planMode?: boolean;
  readonly parentThreadId?: ThreadId | null;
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
function refusalReason(code: Refusal["code"]): AgentTeamError["reason"] {
  return code === "capability_denied" ? "permission" : "invalid";
}

export { dispatchKey } from "./team.ts";

/** Whether `delegate_task` from this thread runs under a team plan, and with which task. */
export function gateDispatch(
  ledger: Ledger,
  request: DispatchRequest,
  now: number,
): DispatchDecision {
  if (
    ledger.teams.some(
      (team) =>
        (team.threadId === request.parentThreadId &&
          team.integration !== undefined &&
          (team.enabled || team.status === "draining")) ||
        team.tasks.some(
          (job) =>
            job.childThreadId === request.callerThreadId ||
            job.previousChildren?.includes(request.callerThreadId),
        ),
    )
  ) {
    return refuse(
      "capability_denied",
      "This thread is a team task, and only the main window dispatches work. Report progress or ask for help with the agent_team tool instead.",
    );
  }
  const team = ledger.teams.find((item) => item.threadId === request.callerThreadId);
  if (team === undefined) return { type: "passthrough" };
  if (request.isRetry) {
    // A replay is never refused: it continues the team task whose command was accepted, and any
    // other accepted command (one from before the team existed) replays as it did then.
    const started = team.tasks.find((item) => (item.key ?? item.id) === request.clientRequestId);
    return started !== undefined &&
      started.branch !== null &&
      started.worktreePath !== null &&
      started.baseSha !== undefined
      ? { type: "reuse", team, job: started }
      : { type: "passthrough" };
  }
  if (!team.enabled) {
    return team.status === "draining"
      ? refuse("capability_denied", "Orchestration is closing. Only existing work may finish.")
      : { type: "passthrough" };
  }
  if (request.clientRequestId === undefined) {
    return refuse(
      "invalid_request",
      "Pass the task’s current clientRequestId from agent_team status.",
    );
  }
  const job = team.tasks.find((item) => dispatchKey(item) === request.clientRequestId);
  if (job === undefined) {
    return refuse(
      "invalid_request",
      `The team has no task "${request.clientRequestId}". Add it to the plan with the agent_team tool first.`,
    );
  }
  const needsWorktree = team.isolationMode === "worktree" && isWriteJob(job);
  if (needsWorktree && team.integration === undefined) {
    return refuse(
      "invalid_request",
      "The team has no integration worktree; retry planning to initialize worktree isolation.",
    );
  }
  if (needsWorktree && request.isolation !== "worktree") {
    return refuse(
      "invalid_request",
      'This parallel write task needs its own worktree: pass isolation: "worktree".',
    );
  }
  if (request.planMode && job.role !== "research" && job.role !== "review") {
    return refuse("capability_denied", "Plan mode only allows research and review tasks.");
  }
  if (request.remote !== (request.environmentId !== undefined)) {
    return refuse("invalid_request", "Pass target.environmentId for a remote task.");
  }
  const assigned = { ...job, environmentId: request.environmentId ?? null };
  const reason = canReserve(ledger, team, assigned, now);
  if (reason !== null) {
    return refuse(
      reason === "permission" ? "capability_denied" : "invalid_request",
      reasonMessage(reason),
    );
  }
  return { type: "reserve", team, job: assigned };
}

/** The checkout a task works in: its own from the integration head, or the one a failed attempt left behind. */
function openTaskCheckout(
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
function slotJob(job: Job, now: number, isRetry: boolean): Job {
  return {
    ...job,
    key: dispatchKey(job),
    status: "starting",
    previousStatus: job.status,
    attempts: isRetry ? job.attempts : job.attempts + 1,
    eventAt: now,
    updatedAt: now,
  };
}

/** The same task once its checkout is known. */
function checkoutJob(job: Job, checkout: Git.TaskCheckout, now: number): Job {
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
  binding: Extract<TeamTaskOutcome, { type: "dispatched" }>,
  now: number,
): Job {
  return {
    ...job,
    status: "working",
    childThreadId: binding.childThreadId,
    ...(binding.remoteChild ? { remoteChild: binding.remoteChild } : {}),
    delegateId: binding.delegateId,
    model: binding.model,
    companionId: binding.companionId,
    eventAt: now,
    updatedAt: now,
  };
}

function failedJob(job: Job, reason: string, now: number): Job {
  return {
    ...job,
    status: "failed",
    progress:
      `${job.progress}${job.progress.length === 0 ? "" : "\n"}Dispatch failed: ${reason}`.slice(
        -32_000,
      ),
    eventAt: now,
    updatedAt: now,
  };
}

export type TeamTaskOutcome =
  | { readonly type: "reserved"; readonly checkout: Git.TaskCheckout }
  | {
      readonly type: "dispatched";
      readonly childThreadId: ThreadId | null;
      readonly remoteChild?: Job["remoteChild"];
      readonly delegateId: string;
      readonly model: ModelSelection;
      readonly companionId: string | null;
    }
  | { readonly type: "failed"; readonly reason: string };

/** Notes what happened to a task after its dispatch started. Never fails: a lost record must not mask the dispatch's own result. */
export function recordTeamTask(
  store: TeamStore.TeamStore["Service"],
  threadId: ThreadId,
  taskId: string,
  now: number,
  outcome: TeamTaskOutcome,
  key: string,
): Effect.Effect<void> {
  return store
    .change(threadId, (team) => {
      const job = team.tasks.find((item) => item.id === taskId);
      if (job?.key !== key || job.status !== "starting") return team;
      const updated =
        outcome.type === "failed"
          ? failedJob(job, outcome.reason, now)
          : outcome.type === "reserved"
            ? checkoutJob(job, outcome.checkout, now)
            : dispatchedJob(job, outcome, now);
      return replaceJob(
        team,
        updated.status === "failed" && updated.attempts > team.settings.retries
          ? { ...updated, status: "blocked" }
          : updated,
      );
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
export const reserveTeamTask = Effect.fn("AgentOrchestration.reserveTeamTask")(
  function* (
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
        return replaceJob(
          { ...team, lastDispatchAt: now },
          {
            ...slotJob(decision.job, now, false),
            ...(request.expectedDelegateId
              ? { expectedDelegateId: request.expectedDelegateId }
              : {}),
          },
        );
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
    const needsWorktree = team.isolationMode === "worktree" && isWriteJob(job) && team.integration;
    if (!needsWorktree) {
      return { team, job, checkout: undefined };
    }
    const checkout = yield* openTaskCheckout(git, team, job).pipe(
      Effect.tap((opened) =>
        job.environmentId === null
          ? Effect.void
          : git
              .inspect(opened.cwd)
              .pipe(
                Effect.flatMap((state) =>
                  state.headSha !== opened.baseSha ||
                  state.branch !== opened.branch ||
                  state.dirtyPaths.length > 0
                    ? Effect.fail(new Git.AgentOrchestrationGitError({ reason: "dirty" }))
                    : Effect.void,
                ),
              ),
      ),
      Effect.tapError((error) =>
        recordTeamTask(
          store,
          team.threadId,
          job.id,
          now,
          {
            type: "failed",
            reason: `Could not open the task's worktree: ${error.message}`,
          },
          dispatchKey(job),
        ),
      ),
    );
    yield* store.change(team.threadId, (current) => {
      const held = current.tasks.find((item) => item.id === job.id);
      if (held?.status !== "starting" || held.key !== dispatchKey(job))
        return new AgentTeamError({ reason: "busy" });
      return replaceJob(current, checkoutJob(held, checkout, now));
    });
    return { team, job, checkout };
  },
  (effect, store, _git, request) => store.withLock(request.callerThreadId, effect),
);

export const teamCompanion = Effect.fn("AgentOrchestration.teamCompanion")(function* (
  memory: CompanionMemory.Memory["Service"],
  settings: ServerSettings.ServerSettingsService["Service"],
  threadId: ThreadId,
  runId: RunId,
  projectId: ProjectId,
  job: Job,
  prompt: string,
  assignment: Team,
) {
  const config = yield* settings.getSettings;
  if (!config.companion?.enabled || !config.companion.subagentPersonaEnabled) return;
  const team = yield* memory.team({ type: "read" });
  if (!team) return;
  const author = companionRunAuthor(team, threadId, runId);
  const lead = author === undefined ? threadCompanions(config, team, threadId).leadId : author?.id;
  if (!lead) return;
  const preset = assignment.settings.presets.find(({ name }) => name === assignment.preset);
  const requested = job.companionId ? "[companion:" + job.companionId + "] " + prompt : prompt;
  const id = chooseHelper(config, team, lead, requested, threadId, preset, {
    projectId,
    role: job.role,
    paths: job.paths,
  });
  if (!id) return;
  const model = team.roles.find((role) => role.id === id)?.model;
  return {
    id,
    target: model
      ? {
          providerInstanceId: model.instanceId,
          model: model.model,
          ...(model.options ? { options: model.options } : {}),
        }
      : undefined,
  };
});

/** A recorded model describes the previous child. Only an unbound assignment overrides a fallback. */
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
  const member = resolveJobMember(team, job);
  const fallback =
    job.attempts > 0 ? team.settings.fallbacks[job.role]?.[job.attempts - 1] : undefined;
  return (
    fromModel(job.delegateId === undefined ? (job.model ?? undefined) : undefined) ??
    (requested?.model === undefined ? undefined : requested) ??
    fromModel(fallback) ??
    fromModel(member?.model ?? undefined) ??
    fromModel(preset?.models[job.role]) ??
    companion ??
    fromModel(team.settings.models[job.role]) ??
    requested
  );
}

/** What the child is told about its task, on top of the task text it was given. */
export function taskBrief(
  job: Job,
  planMode = false,
  isolationMode: "none" | "worktree" = "worktree",
): string {
  const lines = [`Workgroup task "${job.id}": ${job.title}`, job.description];
  if (job.progress)
    lines.push("Assignment notes and previous feedback:\n" + job.progress.slice(-4000));
  if (job.paths.length > 0) {
    lines.push(
      `You own these paths: ${job.paths.join(", ")}.`,
      "Another teammate may own the rest. If a change outside your paths is unavoidable, mention it in your final report instead of editing it.",
    );
  }
  const usesWorktree = isolationMode === "worktree" && isWriteJob(job);
  lines.push(
    "Do not delegate, start other agents, or run any tool that spawns work: the workgroup engine coordinates tasks.",
    planMode || !isWriteJob(job)
      ? "Research / review only. Report your findings clearly without editing files."
      : usesWorktree
        ? "Commit your work on this branch when finished (any remaining clean edits will also be auto-committed)."
        : "Apply your edits directly in the project workspace and verify them before reporting back.",
    job.environmentId === null
      ? `If agent_team is available, you can post short updates via action "progress" (taskId "${job.id}") and concise team replies via action "banter". Always summarize your result and verification in your final message.`
      : "Include your changes, verification, and any unfinished work in your final reply.",
  );
  return lines.join("\n\n");
}
