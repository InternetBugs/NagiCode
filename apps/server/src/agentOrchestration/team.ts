// oxlint-disable-next-line effecttsgo/node-builtin-import -- retry receipts must use the same bounded id in the prompt and dispatcher
import * as NodeCrypto from "node:crypto";
import {
  type AgentTeamError,
  type AgentTeamMember,
  AgentTeamSettings,
  AgentTeamState,
  AgentTeamStrategy,
  AgentTeamTask,
  isWriteTeamRole,
  type OrchestratorMcpTarget,
  ThreadId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

const Receipt = Schema.Struct({
  branch: Schema.String,
  beforeSha: Schema.String,
  afterSha: Schema.String,
  deliverySha: Schema.String,
  strategy: AgentTeamStrategy,
});
const Integration = Schema.Struct({
  cwd: Schema.String,
  branch: Schema.String,
  baseSha: Schema.String,
  sourceCwd: Schema.String,
  sourceBranch: Schema.NullOr(Schema.String),
  sourceSha: Schema.String,
});
const Job = Schema.Struct({
  ...AgentTeamTask.fields,
  key: Schema.optionalKey(Schema.String),
  delegateId: Schema.optionalKey(Schema.String),
  expectedDelegateId: Schema.optionalKey(Schema.String),
  goalBranch: Schema.optionalKey(Schema.String),
  baseSha: Schema.optionalKey(Schema.String),
  receipt: Schema.optionalKey(Receipt),
  deliverySha: Schema.optionalKey(Schema.String),
  pausedByTeam: Schema.optionalKey(Schema.Boolean),
  previousChildren: Schema.optionalKey(Schema.Array(ThreadId)),
  approvedPaths: Schema.optionalKey(Schema.Array(Schema.String)),
  previousStatus: Schema.optionalKey(AgentTeamTask.fields.status),
  eventAt: Schema.optionalKey(Schema.Number),
});
export type Job = typeof Job.Type;
export const Team = Schema.Struct({
  ...AgentTeamState.fields,
  threadId: ThreadId,
  tasks: Schema.Array(Job),
  integration: Schema.optionalKey(Integration),
  baselineSourceCwd: Schema.optionalKey(Schema.String),
  includeChanges: Schema.optionalKey(Schema.Boolean),
  usage: Schema.Record(
    Schema.String,
    Schema.Struct({ tokens: Schema.Number, cost: Schema.NullOr(Schema.Number) }),
  ),
  delivered: Schema.optionalKey(Receipt),
  integrationHead: Schema.optionalKey(Schema.String),
  lastWakeRevision: Schema.optionalKey(Schema.Number),
  lastWakeAt: Schema.optionalKey(Schema.Number),
  lastDispatchAt: Schema.optionalKey(Schema.Number),
  leadRetries: Schema.optionalKey(Schema.Number),
});
export type Team = typeof Team.Type;
export const Ledger = Schema.Struct({
  settings: AgentTeamSettings,
  teams: Schema.Array(Team),
});
export type Ledger = typeof Ledger.Type;
export interface Reservation {
  readonly threadId: ThreadId;
  readonly key: string;
  readonly clientRequestId?: string | undefined;
  readonly task: string;
  readonly title?: string | undefined;
  readonly role?: string | undefined;
  readonly target?: OrchestratorMcpTarget | undefined;
  readonly planMode: boolean;
  readonly paths?: readonly string[] | undefined;
  readonly dependencies?: readonly string[] | undefined;
}

export interface PlannedJob {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly role?: Job["role"] | undefined;
  readonly memberId?: string | undefined;
  readonly companionId?: string | undefined;
  readonly writeAccess?: boolean | undefined;
  readonly paths?: readonly string[] | undefined;
  readonly dependencies?: readonly string[] | undefined;
  readonly priority?: number | undefined;
}

export function initialTeam(threadId: ThreadId, settings: AgentTeamSettings): Team {
  return {
    threadId,
    settings,
    revision: 0,
    enabled: false,
    status: "off",
    goal: "",
    concurrency: settings.concurrency,
    preset: null,
    members: [],
    isolationMode: "none",
    baselineSnapshotRef: null,
    roundSummary: null,
    conflicts: [],
    branch: null,
    worktreePath: null,
    sourceBranch: null,
    startedAt: null,
    tokens: 0,
    cost: null,
    message: "",
    tasks: [],
    usage: {},
  };
}

export function newJob(plan: PlannedJob, now: number): Job {
  const role = plan.role ?? "implementation";
  return {
    id: plan.id,
    title: plan.title,
    description: plan.description,
    role,
    paths: plan.paths ?? [],
    dependencies: plan.dependencies ?? [],
    priority: plan.priority ?? 0,
    status: "queued",
    attempts: 0,
    progress: "",
    verification: "",
    updatedAt: now,
    childThreadId: null,
    environmentId: null,
    companionId: plan.companionId ?? null,
    memberId: plan.memberId ?? null,
    writeAccess: plan.writeAccess ?? isWriteTeamRole(role),
    model: null,
    branch: null,
    worktreePath: null,
    commits: [],
    changedPaths: [],
  };
}

export function isWriteJob(job: Pick<Job, "role" | "writeAccess">): boolean {
  return job.writeAccess ?? isWriteTeamRole(job.role);
}

export function needsWorktreeIsolation(
  tasks: readonly Pick<Job, "role" | "writeAccess" | "status">[],
) {
  return tasks.filter((task) => !done(task as Job) && isWriteJob(task)).length >= 2;
}

export function resolveJobMember(
  team: Pick<Team, "members">,
  job: Pick<Job, "memberId" | "companionId" | "role">,
): AgentTeamMember | undefined {
  const members = team.members ?? [];
  if (job.memberId) {
    const exact = members.find((item) => item.id === job.memberId);
    if (exact) return exact;
  }
  if (job.companionId) {
    const byCompanion = members.find((item) => item.companionId === job.companionId);
    if (byCompanion) return byCompanion;
  }
  return members.find((item) => item.role === job.role) ?? members[0];
}

export function occupying(task: Job) {
  return task.status === "working" || task.status === "starting" || task.status === "waiting";
}

export function done(task: Job) {
  return task.status === "merged" || task.status === "skipped" || task.status === "completed";
}

export function replaceJob(team: Team, job: Job): Team {
  const tasks = team.tasks.some((item) => item.id === job.id)
    ? team.tasks.map((item) => (item.id === job.id ? job : item))
    : [...team.tasks, job];
  const drained =
    team.status === "draining" &&
    tasks.every(
      (task) => !occupying(task) && task.status !== "review" && task.status !== "merging",
    );
  return { ...team, tasks, status: drained ? "off" : team.status };
}

export function validatePlan(tasks: readonly Job[]) {
  const byId = new Map(tasks.map((job) => [job.id, job]));
  if (tasks.length !== byId.size) return false;
  const finished = new Set<string>();
  const visiting = new Set<string>();
  function visit(id: string): boolean {
    if (finished.has(id)) return true;
    const job = byId.get(id);
    if (!job || visiting.has(id)) return false;
    visiting.add(id);
    if (!job.dependencies.every(visit)) return false;
    visiting.delete(id);
    finished.add(id);
    return true;
  }
  return tasks.every((job) => visit(job.id));
}

export function budgetReached(team: Team, now: number) {
  const { maxCost, maxTokens, maxMinutes } = team.settings;
  return (
    (maxCost !== null && team.cost !== null && team.cost >= maxCost) ||
    (maxTokens !== null && team.tokens >= maxTokens) ||
    (maxMinutes !== null && team.startedAt !== null && now - team.startedAt >= maxMinutes * 60_000)
  );
}

function normalizePath(path: string) {
  return path
    .replaceAll("\\", "/")
    .replace(/^\.\//, "")
    .replace(/\/(?:\*\*?)?$/, "");
}

export function withinScope(file: string, paths: readonly string[]) {
  const name = normalizePath(file);
  return (
    paths.length === 0 ||
    paths.some((path) => {
      const parent = normalizePath(path);
      return parent === "." || name === parent || name.startsWith(parent + "/");
    })
  );
}

function localRefusal(team: Team, task: Job, now: number): AgentTeamError["reason"] | null {
  if (!team.enabled || (team.status !== "running" && team.status !== "ready")) return "blocked";
  const { maxTasks, remoteEnvironments } = team.settings;
  if (task.environmentId && !remoteEnvironments.includes(task.environmentId)) return "permission";
  if (budgetReached(team, now)) return "capacity";
  const active = team.tasks.filter(occupying);
  if (
    active.length >= team.concurrency ||
    (maxTasks !== null &&
      task.attempts === 0 &&
      team.tasks.filter((item) => item.attempts > 0).length >= maxTasks)
  )
    return "capacity";
  if (task.status !== "queued" && task.status !== "failed") return "busy";
  if (!task.dependencies.every((id) => team.tasks.some((item) => item.id === id && done(item))))
    return "blocked";
  if (
    task.paths.length &&
    active.some(
      (item) =>
        item.paths.length &&
        (item.paths.some((path) => withinScope(path, task.paths)) ||
          task.paths.some((path) => withinScope(path, item.paths))),
    )
  )
    return "conflict";
  return null;
}

// Each waiting chat gets a turn before one coordinator can consume the remaining slots.
export function availableSlots(ledger: Ledger, team: Team, now: number) {
  if (!team.enabled || !["ready", "running"].includes(team.status) || budgetReached(team, now))
    return 0;
  const local = Math.max(0, team.concurrency - team.tasks.filter(occupying).length);
  const limit = ledger.settings.environmentLimit;
  if (limit === null || local === 0) return local;
  const free =
    limit - ledger.teams.reduce((count, item) => count + item.tasks.filter(occupying).length, 0);
  if (free <= 0) return 0;
  const waiting = ledger.teams
    .flatMap((other) => {
      // Release a turn if a woken coordinator could not return to dispatch.
      if (
        other.lastWakeAt &&
        other.lastWakeRevision === other.revision &&
        now - other.lastWakeAt > 120_000
      )
        return [];
      const ready = other.tasks.filter(
        (job) =>
          (job.status === "queued" || job.status === "failed") && !localRefusal(other, job, now),
      );
      if (!ready.length) return [];
      const since = Math.max(
        other.lastDispatchAt ?? 0,
        Math.min(...ready.map((job) => job.updatedAt)),
      );
      const priority =
        Math.max(...ready.map((job) => job.priority)) + Math.floor((now - since) / 60_000);
      return [{ id: other.threadId, since, priority }];
    })
    .sort((a, b) => b.priority - a.priority || a.since - b.since);
  const position = waiting.findIndex((item) => item.id === team.threadId);
  const ahead = position === -1 ? waiting.length : position;
  return Math.max(0, Math.min(local, free - ahead));
}

export function canReserve(
  ledger: Ledger,
  team: Team,
  task: Job,
  now: number,
): AgentTeamError["reason"] | null {
  return (
    localRefusal(team, task, now) ?? (availableSlots(ledger, team, now) > 0 ? null : "capacity")
  );
}

export function dispatchKey(job: Job): string {
  if (job.attempts === 0 && !job.goalBranch) return job.id;
  const key = job.goalBranch ? job.goalBranch + "\n" + job.id : job.id;
  const prefix = job.attempts === 0 ? "task" : "retry";
  return `${prefix}:${job.attempts + 1}:${NodeCrypto.hash("sha256", key, "hex")}`;
}

export function leadModel(settings: Team["settings"], preset: Team["preset"]) {
  return (
    settings.presets.find((entry) => entry.name === preset)?.models.lead ?? settings.models.lead
  );
}

export function teamContext(team: Team) {
  const preset = team.settings.presets.find(({ name }) => name === team.preset);
  const openConflicts = (team.conflicts ?? []).filter((conflict) => !conflict.resolved);
  return JSON.stringify({
    status: team.status,
    isolationMode: team.isolationMode ?? "none",
    goal: team.goal,
    branch: team.branch,
    cwd: team.worktreePath,
    concurrency: team.concurrency,
    available: Math.max(0, team.concurrency - team.tasks.filter(occupying).length),
    message: team.message,
    members:
      team.members && team.members.length > 0
        ? team.members.map((member) => ({
            id: member.id,
            name: member.name,
            kind: member.kind,
            role: member.role,
            specialty: member.specialty,
            companionId: member.companionId,
          }))
        : preset?.members,
    roles: preset?.roles,
    allowedEnvironments: team.settings.remoteEnvironments,
    ...(openConflicts.length > 0 ? { conflicts: openConflicts } : {}),
    tasks: team.tasks
      .toSorted((a, b) => b.priority - a.priority)
      .map((job) => ({
        id: job.id,
        ...(job.status === "queued" || job.status === "failed"
          ? { clientRequestId: dispatchKey(job) }
          : {}),
        memberId: job.memberId ?? null,
        companionId: job.companionId,
        title: job.title,
        role: job.role,
        writeAccess: isWriteJob(job),
        status: job.status,
        dependencies: job.dependencies,
        paths: job.paths,
        branch: job.branch,
        child: job.childThreadId,
        progress: job.progress.slice(-600),
        attempts: job.attempts,
        ...(job.status === "queued" ? { description: job.description.slice(0, 1200) } : {}),
      })),
  });
}
