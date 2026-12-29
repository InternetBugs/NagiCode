import {
  AgentTeamError,
  type AgentTeamActivityKind,
  type AgentTeamToolInput,
  type AgentTeamToolResult,
  type ThreadId,
} from "@t3tools/contracts";
import {
  dispatchKey,
  type Job,
  type Ledger,
  newJob,
  occupying,
  resolveJobMember,
  type Team,
  validatePlan,
} from "./team.ts";

type PlanInput = Extract<AgentTeamToolInput, { readonly action: "plan" }>;
type ProgressInput = Extract<AgentTeamToolInput, { readonly action: "progress" }>;
type BanterInput = Extract<AgentTeamToolInput, { readonly action: "banter" }>;

export interface TeamToolRefusal {
  readonly reason: AgentTeamError["reason"];
  readonly message: string;
}

const isTeamToolRefusal = (value: Team | TeamToolRefusal): value is TeamToolRefusal =>
  "reason" in value;

export const OFF_MESSAGE =
  "Workgroup mode is off for this chat. Add a member in the chat header or mention someone with @ first; for a one-off child task, use delegate_task on its own.";

const OFF: TeamToolRefusal = { reason: "blocked", message: OFF_MESSAGE };

const PROGRESS_MAX = 32_000;
const PROGRESS_TAIL = 600;
const MAX_ACTIVITY_ENTRIES = 60;
const MAX_CONSECUTIVE_BANTER = 2;

/** The team a thread belongs to: its own, or the one whose task it runs. */
export function locateTeam(
  ledger: Ledger,
  threadId: ThreadId,
): { readonly team: Team; readonly task: Job | undefined } | undefined {
  const own = ledger.teams.find((team) => team.threadId === threadId);
  if (own !== undefined) return { team: own, task: undefined };
  for (const team of ledger.teams) {
    const task = team.tasks.find((job) => job.childThreadId === threadId);
    if (task !== undefined) return { team, task };
  }
  return undefined;
}

export function applyPlan(
  team: Team,
  callerThreadId: ThreadId,
  input: PlanInput,
  now: number,
): Team | TeamToolRefusal {
  if (!team.enabled) return OFF;
  if (team.threadId !== callerThreadId) {
    return {
      reason: "permission",
      message: 'Only the main window plans the team. A task reports with action "progress".',
    };
  }
  if (team.status === "paused" || team.status === "stopped" || team.status === "completed") {
    return { reason: "blocked", message: "Resume the team before changing its plan." };
  }
  if (
    input.tasks.some((job) => job.id.length > 256) ||
    new Set(input.tasks.map((job) => job.id)).size !== input.tasks.length
  ) {
    return {
      reason: "invalid",
      message: "Use unique task identifiers no longer than 256 characters.",
    };
  }
  const started = team.tasks.filter((job) => job.status !== "queued" || job.attempts > 0);
  const startedIds = new Set(started.map((job) => job.id));
  const tasks = [
    ...started,
    ...input.tasks
      .filter((task) => !startedIds.has(task.id))
      .map((task) => {
        const draft = newJob(task, now);
        const member = resolveJobMember(team, draft);
        return {
          ...draft,
          memberId: draft.memberId ?? member?.id ?? null,
          companionId: draft.companionId ?? member?.companionId ?? null,
          ...(team.integration ? { goalBranch: team.integration.branch } : {}),
        };
      }),
  ];
  if (!validatePlan(tasks)) {
    return {
      reason: "invalid",
      message:
        "The plan has duplicate task ids, or a task depends on an unknown task or on a cycle of tasks. Fix the plan and submit it again.",
    };
  }
  const next: Team = {
    ...team,
    goal: input.goal,
    tasks,
    roundSummary: null,
    status: team.status === "ready" ? "running" : team.status,
  };
  return addActivity(next, "lead", `Plan ready: ${input.goal} (${tasks.length} tasks)`, now, {
    kind: "plan",
  });
}

/** Records what a task's own agent or the main window reports on a task. */
export function applyProgress(
  team: Team,
  callerThreadId: ThreadId,
  input: ProgressInput,
  now: number,
): Team | TeamToolRefusal {
  if (!team.enabled && team.status !== "draining") return OFF;
  const own = team.tasks.find((job) => job.childThreadId === callerThreadId);
  const task = input.taskId === undefined ? own : team.tasks.find((job) => job.id === input.taskId);
  if (task === undefined) {
    return input.taskId === undefined
      ? { reason: "invalid", message: "Pass the task's id." }
      : { reason: "missing", message: `The team has no task "${input.taskId}".` };
  }
  if (callerThreadId !== team.threadId && own?.id !== task.id) {
    return {
      reason: "permission",
      message: "A task can only report on itself. The main window reports for other tasks.",
    };
  }
  if (callerThreadId !== team.threadId && !occupying(task)) {
    return { reason: "blocked", message: "This assignment is no longer active." };
  }
  const text = input.text?.trim();
  const updated: Job = {
    ...task,
    progress:
      text === undefined || text.length === 0 ? task.progress : appendProgress(task.progress, text),
    verification: input.verification ?? task.verification,
    eventAt: now,
    updatedAt: now,
  };
  const next = { ...team, tasks: team.tasks.with(team.tasks.indexOf(task), updated) };
  if (!own || !text) return next;
  const member = resolveJobMember(team, own);
  return addActivity(next, own.id, text, now, {
    kind: "progress",
    ...(member ? { memberId: member.id, authorName: member.name } : {}),
    ...(own.companionId ? { companionId: own.companionId } : {}),
  });
}

/** Records a short in-character workgroup banter/cheer/claim line, capped to avoid spam loops. */
export function applyBanter(
  team: Team,
  callerThreadId: ThreadId,
  input: BanterInput,
  now: number,
): Team | TeamToolRefusal {
  if (!team.enabled && team.status !== "draining") return OFF;
  const text = input.text.trim();
  if (!text) return { reason: "invalid", message: "Banter text cannot be empty." };
  const recent = (team.activity ?? []).slice(-MAX_CONSECUTIVE_BANTER);
  if (
    input.kind !== "claim" &&
    input.kind !== "handoff" &&
    recent.length >= MAX_CONSECUTIVE_BANTER &&
    recent.every((entry) => entry.kind === "banter")
  ) {
    // Cap consecutive casual banter so the chat stays lively without endless loops.
    return team;
  }
  const own = team.tasks.find((job) => job.childThreadId === callerThreadId);
  const member =
    (input.memberId ? team.members?.find((item) => item.id === input.memberId) : undefined) ??
    (own ? resolveJobMember(team, own) : undefined);
  return addActivity(team, own?.id ?? member?.id ?? "lead", text, now, {
    kind: input.kind ?? "banter",
    ...(input.toMemberId ? { toTaskId: input.toMemberId } : {}),
    ...(member ? { memberId: member.id, authorName: member.name } : {}),
    ...(member?.companionId ? { companionId: member.companionId } : {}),
  });
}

export interface ActivityMeta {
  readonly toTaskId?: string | undefined;
  readonly kind?: AgentTeamActivityKind | undefined;
  readonly memberId?: string | undefined;
  readonly companionId?: string | undefined;
  readonly authorName?: string | undefined;
}

export function addActivity(
  team: Team,
  fromTaskId: string,
  text: string,
  at: number,
  metaOrToTaskId?: string | ActivityMeta,
): Team {
  const meta: ActivityMeta =
    typeof metaOrToTaskId === "string" ? { toTaskId: metaOrToTaskId } : (metaOrToTaskId ?? {});
  const entry = {
    revision: team.revision + 1,
    fromTaskId,
    text: text.slice(0, 2000),
    at,
    ...(meta.toTaskId ? { toTaskId: meta.toTaskId } : {}),
    ...(meta.kind ? { kind: meta.kind } : {}),
    ...(meta.memberId ? { memberId: meta.memberId } : {}),
    ...(meta.companionId ? { companionId: meta.companionId } : {}),
    ...(meta.authorName ? { authorName: meta.authorName } : {}),
  };
  return {
    ...team,
    activity: [...(team.activity ?? []).slice(-(MAX_ACTIVITY_ENTRIES - 1)), entry],
  };
}

function appendProgress(existing: string, text: string): string {
  const next = existing.length === 0 ? text : `${existing}\n${text}`;
  return next.length > PROGRESS_MAX ? next.slice(next.length - PROGRESS_MAX) : next;
}

export function toolResult(
  team: Team,
  caller: ThreadId = team.threadId,
  autoDispatched?: readonly string[],
): AgentTeamToolResult {
  const openConflicts = (team.conflicts ?? []).filter((conflict) => !conflict.resolved);
  return {
    goal: team.goal,
    status: team.status,
    ...(team.isolationMode ? { isolationMode: team.isolationMode } : {}),
    branch: team.branch,
    available:
      caller === team.threadId
        ? Math.max(0, team.concurrency - team.tasks.filter(occupying).length)
        : 0,
    ...(autoDispatched && autoDispatched.length > 0 ? { autoDispatched: [...autoDispatched] } : {}),
    ...(caller === team.threadId && team.members && team.members.length > 0
      ? {
          members: team.members.map(({ id, name, role, kind, companionId }) => ({
            id,
            name,
            role,
            kind,
            companionId,
          })),
        }
      : {}),
    ...(openConflicts.length > 0 ? { conflicts: openConflicts } : {}),
    ...(caller === team.threadId
      ? {}
      : {
          peers: team.tasks
            .filter(
              (job) =>
                job.childThreadId !== caller &&
                occupying(job) &&
                (job.childThreadId || job.remoteChild),
            )
            .map(({ id, title }) => ({ id, title })),
        }),
    tasks: team.tasks
      .filter((job) => caller === team.threadId || job.childThreadId === caller)
      .toSorted((left, right) => right.priority - left.priority)
      .map((job) => ({
        id: job.id,
        ...(caller === team.threadId && (job.status === "queued" || job.status === "failed")
          ? { clientRequestId: dispatchKey(job) }
          : {}),
        title: job.title,
        status: job.status,
        ...(job.memberId ? { memberId: job.memberId } : {}),
        ...(job.companionId ? { companionId: job.companionId } : {}),
        childThreadId: job.childThreadId,
        progress: job.progress.slice(-PROGRESS_TAIL),
        verification: job.verification.slice(-PROGRESS_TAIL),
        branch: job.branch,
        worktreePath: job.worktreePath,
        ...(job.deliverySha === undefined ? {} : { deliverySha: job.deliverySha }),
        changedPaths: job.changedPaths,
      })),
  };
}

/** The store fails with AgentTeamError alone, so a refusal's code and message must survive in its reason and cause. */
const teamToolError = (refusal: TeamToolRefusal): AgentTeamError =>
  new AgentTeamError({ reason: refusal.reason, cause: refusal.message });

export const decided = (result: Team | TeamToolRefusal): Team | AgentTeamError =>
  isTeamToolRefusal(result) ? teamToolError(result) : result;

export function refusalFailureCode(
  error: AgentTeamError,
): "capability_denied" | "invalid_request" | "task_not_found" | "orchestration_error" {
  if (error.reason === "persistence") return "orchestration_error";
  return error.reason === "invalid"
    ? "invalid_request"
    : error.reason === "missing"
      ? "task_not_found"
      : "capability_denied";
}

export const refusalMessage = (error: AgentTeamError): string =>
  typeof error.cause === "string" ? error.cause : `Agent orchestration: ${error.reason}`;
