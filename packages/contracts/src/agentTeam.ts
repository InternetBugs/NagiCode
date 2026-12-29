import * as Schema from "effect/Schema";
import { EnvironmentId, ThreadId } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";

const Id = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512));
const Label = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500));
const Description = Schema.String.check(Schema.isMaxLength(32_000));
const Positive = Schema.Int.check(Schema.isGreaterThan(0));
const Concurrency = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }));
export const AgentTeamStrategy = Schema.Literals(["merge", "squash", "rebase"]);
export const AgentTeamRole = Schema.Literals([
  "implementation",
  "research",
  "review",
  "design",
  "test",
  "general",
]);
export type AgentTeamRole = typeof AgentTeamRole.Type;
export const AgentTeamIsolationMode = Schema.Literals(["none", "worktree"]);
export type AgentTeamIsolationMode = typeof AgentTeamIsolationMode.Type;
const Models = Schema.Record(Schema.String, ModelSelection);
const Preset = Schema.Struct({
  name: Label,
  members: Schema.Array(Id),
  roles: Schema.Record(Schema.String, Label),
  models: Models,
  concurrency: Concurrency,
});

export const AgentTeamMember = Schema.Struct({
  id: Id,
  kind: Schema.Literals(["companion", "role"]),
  name: Label,
  role: AgentTeamRole,
  specialty: Schema.optionalKey(Description),
  model: Schema.NullOr(ModelSelection),
  companionId: Schema.NullOr(Id),
});
export type AgentTeamMember = typeof AgentTeamMember.Type;

export const AgentTeamActivityKind = Schema.Literals([
  "plan",
  "claim",
  "progress",
  "handoff",
  "banter",
  "report",
  "conflict",
  "delivery",
  "message",
]);
export type AgentTeamActivityKind = typeof AgentTeamActivityKind.Type;

export const AgentTeamActivityEntry = Schema.Struct({
  revision: Schema.Int,
  at: Schema.Number,
  fromTaskId: Id,
  toTaskId: Schema.optionalKey(Id),
  text: Description,
  kind: Schema.optionalKey(AgentTeamActivityKind),
  memberId: Schema.optionalKey(Id),
  companionId: Schema.optionalKey(Id),
  authorName: Schema.optionalKey(Label),
});
export type AgentTeamActivityEntry = typeof AgentTeamActivityEntry.Type;

export const AgentTeamConflict = Schema.Struct({
  id: Id,
  taskId: Id,
  kind: Schema.Literals(["merge_conflict", "task_failed", "out_of_scope", "workspace_conflict"]),
  summary: Description,
  paths: Schema.Array(Schema.String),
  leadAttempted: Schema.Boolean,
  resolved: Schema.Boolean,
  createdAt: Schema.Number,
});
export type AgentTeamConflict = typeof AgentTeamConflict.Type;

export const AgentTeamRoundSummary = Schema.Struct({
  appliedAt: Schema.Number,
  appliedToWorkspace: Schema.Boolean,
  undoable: Schema.Boolean,
  changedPaths: Schema.Array(Schema.String),
  taskIds: Schema.Array(Id),
  note: Description,
});
export type AgentTeamRoundSummary = typeof AgentTeamRoundSummary.Type;

export const AgentTeamSettings = Schema.Struct({
  concurrency: Concurrency,
  environmentLimit: Schema.NullOr(Positive),
  strategy: AgentTeamStrategy,
  cleanup: Schema.Boolean,
  retries: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10 })),
  checkAfterMinutes: Positive,
  recoverAfterMinutes: Positive,
  maxTokens: Schema.NullOr(Positive),
  maxCost: Schema.NullOr(Schema.Finite.check(Schema.isGreaterThan(0))),
  maxMinutes: Schema.NullOr(Positive),
  maxTasks: Schema.NullOr(Positive),
  models: Models,
  fallbacks: Schema.Record(Schema.String, Schema.Array(ModelSelection)),
  presets: Schema.Array(Preset),
  remoteEnvironments: Schema.Array(EnvironmentId),
  notifications: Schema.Boolean,
});
export type AgentTeamSettings = typeof AgentTeamSettings.Type;
export const DEFAULT_AGENT_TEAM_SETTINGS: AgentTeamSettings = {
  concurrency: 5,
  environmentLimit: null,
  strategy: "merge",
  cleanup: true,
  retries: 2,
  checkAfterMinutes: 10,
  recoverAfterMinutes: 20,
  maxTokens: null,
  maxCost: null,
  maxMinutes: null,
  maxTasks: null,
  models: {},
  fallbacks: {},
  presets: [],
  remoteEnvironments: [],
  notifications: true,
};

export const AgentTeamTask = Schema.Struct({
  id: Id,
  title: Label,
  role: AgentTeamRole,
  status: Schema.Literals([
    "queued",
    "starting",
    "working",
    "waiting",
    "review",
    "merging",
    "merged",
    "completed",
    "paused",
    "blocked",
    "failed",
    "cancelled",
    "skipped",
    "reverted",
  ]),
  description: Description,
  paths: Schema.Array(Id),
  dependencies: Schema.Array(Id),
  priority: Schema.Int,
  childThreadId: Schema.NullOr(ThreadId),
  remoteChild: Schema.optionalKey(
    Schema.Struct({ environmentId: EnvironmentId, threadId: ThreadId, label: Schema.String }),
  ),
  environmentId: Schema.NullOr(EnvironmentId),
  companionId: Schema.NullOr(Id),
  memberId: Schema.optionalKey(Schema.NullOr(Id)),
  writeAccess: Schema.optionalKey(Schema.Boolean),
  conflictPaths: Schema.optionalKey(Schema.Array(Schema.String)),
  model: Schema.NullOr(ModelSelection),
  branch: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  commits: Schema.Array(Schema.String),
  changedPaths: Schema.Array(Schema.String),
  progress: Description,
  verification: Description,
  attempts: Schema.Int,
  updatedAt: Schema.Number,
});
export type AgentTeamTask = typeof AgentTeamTask.Type;

export function isWriteTeamRole(role: AgentTeamRole): boolean {
  return role !== "research" && role !== "review";
}

export const BUILTIN_WORKGROUP_ROLES: readonly AgentTeamMember[] = [
  {
    id: "role:frontend",
    kind: "role",
    name: "Frontend",
    role: "implementation",
    specialty: "UI, components, styling, and client state",
    model: null,
    companionId: null,
  },
  {
    id: "role:backend",
    kind: "role",
    name: "Backend",
    role: "implementation",
    specialty: "APIs, server services, persistence, and data flow",
    model: null,
    companionId: null,
  },
  {
    id: "role:reviewer",
    kind: "role",
    name: "Reviewer",
    role: "review",
    specialty: "Code review, edge cases, and regressions",
    model: null,
    companionId: null,
  },
  {
    id: "role:tester",
    kind: "role",
    name: "Tester",
    role: "test",
    specialty: "Verification, test coverage, and repro checks",
    model: null,
    companionId: null,
  },
  {
    id: "role:researcher",
    kind: "role",
    name: "Researcher",
    role: "research",
    specialty: "Codebase exploration, docs, and architecture analysis",
    model: null,
    companionId: null,
  },
  {
    id: "role:designer",
    kind: "role",
    name: "Designer",
    role: "design",
    specialty: "Interaction flow, layout polish, and visual hierarchy",
    model: null,
    companionId: null,
  },
];

export function agentTeamRevertBlockers(tasks: readonly AgentTeamTask[], taskId: string) {
  return tasks.filter(
    (task) =>
      task.dependencies.includes(taskId) &&
      task.status !== "queued" &&
      task.status !== "skipped" &&
      task.status !== "reverted",
  );
}

export const AgentTeamState = Schema.Struct({
  threadId: Schema.NullOr(ThreadId),
  revision: Schema.Int,
  settings: AgentTeamSettings,
  enabled: Schema.Boolean,
  status: Schema.Literals([
    "off",
    "ready",
    "running",
    "draining",
    "paused",
    "stopped",
    "blocked",
    "completed",
  ]),
  goal: Description,
  concurrency: Concurrency,
  preset: Schema.NullOr(Label),
  members: Schema.optionalKey(Schema.Array(AgentTeamMember)),
  isolationMode: Schema.optionalKey(AgentTeamIsolationMode),
  baselineSnapshotRef: Schema.optionalKey(Schema.NullOr(Schema.String)),
  roundSummary: Schema.optionalKey(Schema.NullOr(AgentTeamRoundSummary)),
  conflicts: Schema.optionalKey(Schema.Array(AgentTeamConflict)),
  branch: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  sourceBranch: Schema.NullOr(Schema.String),
  deliveredToSource: Schema.optionalKey(Schema.Boolean),
  startedAt: Schema.NullOr(Schema.Number),
  tokens: Schema.Number,
  cost: Schema.NullOr(Schema.Number),
  message: Description,
  tasks: Schema.Array(AgentTeamTask),
  activity: Schema.optionalKey(Schema.Array(AgentTeamActivityEntry)),
});
export type AgentTeamState = typeof AgentTeamState.Type;

export const AgentTeamBootstrap = Schema.Struct({
  concurrency: Concurrency,
  preset: Schema.NullOr(Label),
  includeChanges: Schema.optionalKey(Schema.Boolean),
  members: Schema.optionalKey(Schema.Array(AgentTeamMember)),
});
export type AgentTeamBootstrap = typeof AgentTeamBootstrap.Type;

export const AgentTeamAction = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("configure"),
    threadId: ThreadId,
    enabled: Schema.Boolean,
    concurrency: Schema.optionalKey(Concurrency),
    preset: Schema.optionalKey(Schema.NullOr(Label)),
    includeChanges: Schema.optionalKey(Schema.Boolean),
    members: Schema.optionalKey(Schema.Array(AgentTeamMember)),
  }),
  Schema.Struct({
    type: Schema.Literal("members"),
    threadId: ThreadId,
    action: Schema.Literals(["add", "update", "remove", "apply_preset", "clear"]),
    member: Schema.optionalKey(AgentTeamMember),
    memberId: Schema.optionalKey(Id),
    presetName: Schema.optionalKey(Label),
  }),
  Schema.Struct({
    type: Schema.Literal("mention"),
    threadId: ThreadId,
    memberId: Id,
    text: Description,
  }),
  Schema.Struct({
    type: Schema.Literal("resolve_conflict"),
    threadId: ThreadId,
    conflictId: Id,
    resolution: Schema.Literals(["keep_theirs", "keep_ours", "retry", "skip", "lead_resolve"]),
  }),
  Schema.Struct({
    type: Schema.Literal("undo_round"),
    threadId: ThreadId,
  }),
  Schema.Struct({
    type: Schema.Literal("settings"),
    settings: AgentTeamSettings,
  }),
  Schema.Struct({
    type: Schema.Literals(["pause", "resume", "stop", "deliver", "keep"]),
    threadId: ThreadId,
  }),
  Schema.Struct({
    type: Schema.Literal("task"),
    threadId: ThreadId,
    taskId: Id,
    action: Schema.Literals([
      "pause",
      "resume",
      "stop",
      "retry",
      "skip",
      "review",
      "revert",
      "message",
      "priority",
      "reassign",
    ]),
    text: Schema.optionalKey(Description),
    priority: Schema.optionalKey(Schema.Int),
    model: Schema.optionalKey(ModelSelection),
    companionId: Schema.optionalKey(Id),
    memberId: Schema.optionalKey(Id),
  }),
]);
export type AgentTeamAction = typeof AgentTeamAction.Type;

const PlannedTask = Schema.Struct({
  id: Id,
  title: Label,
  description: Description,
  role: Schema.optionalKey(AgentTeamRole),
  memberId: Schema.optionalKey(Id),
  companionId: Schema.optionalKey(Id),
  writeAccess: Schema.optionalKey(Schema.Boolean),
  paths: Schema.optionalKey(Schema.Array(Id)),
  dependencies: Schema.optionalKey(Schema.Array(Id)),
  priority: Schema.optionalKey(Schema.Int),
});

export const AgentTeamToolInput = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("plan"),
    goal: Label,
    tasks: Schema.Array(PlannedTask),
  }),
  Schema.Struct({ action: Schema.Literal("status") }),
  Schema.Struct({
    action: Schema.Literal("message"),
    taskId: Schema.optionalKey(Id),
    text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2000)),
  }),
  Schema.Struct({
    action: Schema.Literal("banter"),
    memberId: Schema.optionalKey(Id),
    toMemberId: Schema.optionalKey(Id),
    kind: Schema.optionalKey(Schema.Literals(["claim", "banter", "handoff"])),
    text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
  }),
  Schema.Struct({
    action: Schema.Literal("resolve"),
    conflictId: Schema.optionalKey(Id),
    taskId: Schema.optionalKey(Id),
    resolution: Schema.Literals(["resolved", "escalate"]),
    summary: Schema.optionalKey(Label),
  }),
  Schema.Struct({ action: Schema.Literal("finish"), text: Label }),
  Schema.Struct({
    action: Schema.Literal("accept"),
    taskId: Id,
    verification: Label,
    deliverySha: Schema.optionalKey(Schema.String),
    approvePaths: Schema.optionalKey(Schema.Array(Id)),
  }),
  Schema.Struct({ action: Schema.Literal("revise"), taskId: Id, text: Label }),
  Schema.Struct({
    action: Schema.Literal("progress"),
    taskId: Schema.optionalKey(Id),
    text: Schema.optionalKey(Description),
    verification: Schema.optionalKey(Description),
  }),
]);
export type AgentTeamToolInput = typeof AgentTeamToolInput.Type;

export const AgentTeamToolResult = Schema.Struct({
  goal: Schema.String,
  status: AgentTeamState.fields.status,
  isolationMode: Schema.optionalKey(AgentTeamIsolationMode),
  branch: Schema.NullOr(Schema.String),
  /** Free concurrency slots, so the main window knows how many tasks it may start. */
  available: Schema.Int,
  autoDispatched: Schema.optionalKey(Schema.Array(Id)),
  members: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Id,
        name: Label,
        role: AgentTeamRole,
        kind: Schema.Literals(["companion", "role"]),
        companionId: Schema.NullOr(Id),
      }),
    ),
  ),
  conflicts: Schema.optionalKey(Schema.Array(AgentTeamConflict)),
  peers: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Id, title: Label }))),
  tasks: Schema.Array(
    Schema.Struct({
      id: Id,
      clientRequestId: Schema.optionalKey(Id),
      title: Label,
      status: AgentTeamTask.fields.status,
      memberId: Schema.optionalKey(Schema.NullOr(Id)),
      companionId: Schema.optionalKey(Schema.NullOr(Id)),
      childThreadId: Schema.NullOr(ThreadId),
      progress: Schema.String,
      verification: Schema.String,
      branch: Schema.NullOr(Schema.String),
      worktreePath: Schema.NullOr(Schema.String),
      deliverySha: Schema.optionalKey(Schema.String),
      changedPaths: Schema.Array(Schema.String),
    }),
  ),
});
export type AgentTeamToolResult = typeof AgentTeamToolResult.Type;

export class AgentTeamError extends Schema.TaggedError<AgentTeamError>()("AgentTeamError", {
  reason: Schema.Literals([
    "unavailable",
    "unsupported_provider",
    "missing",
    "dirty",
    "not_git",
    "busy",
    "permission",
    "capacity",
    "blocked",
    "conflict",
    "invalid",
    "persistence",
    "validation",
  ]),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    if (this.reason === "unsupported_provider")
      return "This provider cannot run an agent team. Choose a provider with built-in MCP support.";
    return `Agent orchestration: ${this.reason}`;
  }
}
