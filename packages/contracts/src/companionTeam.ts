import * as Schema from "effect/Schema";
import { ProjectId, ThreadId, RunId } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { AgentTeamTask } from "./agentTeam.ts";
import { CompanionAuthor } from "./companion.ts";
import { activeCompanionId, companionRoster, type ServerSettings } from "./settings.ts";

const Id = CompanionAuthor.fields.id;
const Nickname = Schema.String.check(Schema.isMaxLength(60));
const ShortText = Schema.String.check(Schema.isMaxLength(500));
const Score = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }));
export const CompanionRole = Schema.Struct({
  id: Id,
  nickname: Schema.optionalKey(Nickname),
  expertise: ShortText,
  model: Schema.NullOr(ModelSelection),
});
export type CompanionRole = typeof CompanionRole.Type;
export const CompanionPerspective = Schema.Struct({
  id: Id,
  nickname: Nickname,
  impression: ShortText,
  affection: Score,
  trust: Score,
  intimacy: Score,
});
export type CompanionPerspective = typeof CompanionPerspective.Type;
export const CompanionRelationship = Schema.Struct({
  first: CompanionPerspective,
  second: CompanionPerspective,
  kind: Schema.Literals(["friends", "close", "partners", "custom"]),
  description: ShortText,
  natural: Schema.Boolean,
  limit: Schema.Literals(["free", "close", "partners", "custom"]),
  boundary: ShortText,
  privateChat: Schema.Boolean,
});
export type CompanionRelationship = typeof CompanionRelationship.Type;
export const CompanionTeamLine = Schema.Struct({
  author: Schema.NullOr(CompanionAuthor),
  text: ShortText,
  at: Schema.Number,
  kind: Schema.Literals([
    "invite",
    "accept",
    "progress",
    "report",
    "praise",
    "comfort",
    "reply",
    "private",
    "mention",
    "answer",
  ]),
});
export type CompanionTeamLine = typeof CompanionTeamLine.Type;
export const CompanionAssignment = Schema.Struct({
  id: Schema.String,
  threadId: ThreadId,
  projectId: ProjectId,
  runId: Schema.NullOr(RunId),
  childThreadId: Schema.NullOr(ThreadId),
  lead: CompanionAuthor,
  helper: CompanionAuthor,
  title: ShortText,
  scope: Schema.optionalKey(
    Schema.Struct({
      role: AgentTeamTask.fields.role,
      paths: AgentTeamTask.fields.paths,
    }),
  ),
  status: Schema.Literals(["working", "waiting", "completed", "failed", "cancelled"]),
  at: Schema.Number,
  progress: ShortText,
  lines: Schema.Array(CompanionTeamLine),
  settled: Schema.Boolean,
});
export type CompanionAssignment = typeof CompanionAssignment.Type;

export function isActiveCompanionTask(task: CompanionAssignment) {
  return !task.settled && (task.status === "working" || task.status === "waiting");
}

export function companionTaskTarget(
  assignments: readonly CompanionAssignment[],
  {
    threadId,
    leadId,
    helperId,
    invited,
    assignmentId,
  }: {
    threadId: ThreadId;
    leadId: string;
    helperId: string;
    invited: boolean;
    assignmentId?: string | null | undefined;
  },
) {
  const related = assignments.filter(
    (task) =>
      task.threadId === threadId &&
      task.lead.id === leadId &&
      task.helper.id === helperId &&
      task.status !== "cancelled",
  );
  const tasks = related.filter((task) => task.runId !== null || task.childThreadId !== null);
  const active = tasks.filter(isActiveCompanionTask);
  const choices = active.length ? active : tasks;
  const chat = invited
    ? related.find((task) => task.runId === null && task.childThreadId === null)
    : undefined;
  if (assignmentId !== undefined) {
    // null pins an invitation-only conversation even if a task starts during composition.
    const task =
      assignmentId === null || assignmentId === chat?.id
        ? chat
        : tasks.find((item) => item.id === assignmentId);
    const reason = task || (assignmentId === null && invited) ? null : "task_unavailable";
    return { choices, task, reason } as const;
  }
  if (choices.length > 1) return { choices, task: undefined, reason: "choose_task" } as const;
  return { choices, task: choices[0] ?? chat, reason: null } as const;
}

export function companionDialogue(tasks: readonly CompanionAssignment[]) {
  const lines = tasks
    .flatMap((task) => task.lines)
    .filter((line) => line.kind !== "private")
    .sort((a, b) => a.at - b.at);
  const latest = new Map<string, CompanionTeamLine>();
  for (const line of lines) {
    if (line.author) latest.set(line.author.id, line);
  }
  return { lines, latest, speaker: lines.at(-1)?.author?.id };
}

export const CompanionRelationshipEvent = Schema.Struct({
  id: Schema.String,
  firstId: Id,
  secondId: Id,
  at: Schema.Number,
  reason: ShortText,
  relationship: CompanionRelationship,
});
export const CompanionTeam = Schema.Struct({
  revision: Schema.Int,
  members: Schema.optionalKey(
    Schema.Record(
      ThreadId,
      Schema.Struct({
        leadId: Schema.NullOr(Id),
        invited: Schema.Array(Id),
      }),
    ),
  ),
  authors: Schema.optionalKey(
    Schema.Record(ThreadId, Schema.Record(RunId, Schema.NullOr(CompanionAuthor))),
  ),
  privateChat: Schema.Boolean,
  roles: Schema.Array(CompanionRole),
  relationships: Schema.Array(CompanionRelationship),
  history: Schema.Array(CompanionRelationshipEvent),
  assignments: Schema.Array(CompanionAssignment),
});
export type CompanionTeam = typeof CompanionTeam.Type;
export const DEFAULT_COMPANION_TEAM: CompanionTeam = {
  revision: 0,
  privateChat: false,
  roles: [],
  relationships: [],
  history: [],
  assignments: [],
};
export const CompanionMention = Schema.Struct({
  threadId: ThreadId,
  helperId: Id,
  assignmentId: Schema.optionalKey(Schema.NullOr(Schema.NonEmptyString)),
  text: ShortText.check(Schema.isMinLength(1)),
});
export type CompanionMention = typeof CompanionMention.Type;
export const CompanionMentionFailure = Schema.Literals([
  "choose_task",
  "task_unavailable",
  "not_invited",
  "budget",
  "removed",
  "disabled",
  "timeout",
  "no_model",
  "failed",
]);
export type CompanionMentionFailure = typeof CompanionMentionFailure.Type;
export const CompanionMentionResult = Schema.Union([
  Schema.Struct({ team: CompanionTeam }),
  Schema.Struct({ reason: CompanionMentionFailure }),
]);
export type CompanionMentionResult = typeof CompanionMentionResult.Type;

export const CompanionTeamCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("read"), threadId: Schema.optionalKey(ThreadId) }),
  Schema.Struct({ type: Schema.Literal("directory") }),
  Schema.Struct({
    type: Schema.Literal("members"),
    threadId: ThreadId,
    action: Schema.Literals(["lead", "invite", "remove", "disable"]),
    companionId: Schema.String.check(Schema.isMaxLength(160)),
  }),
  Schema.Struct({
    type: Schema.Literal("save"),
    relationship: CompanionRelationship,
    revision: Schema.Int,
  }),
  Schema.Struct({ type: Schema.Literal("role"), role: CompanionRole, revision: Schema.Int }),
  Schema.Struct({ type: Schema.Literal("privacy"), enabled: Schema.Boolean, revision: Schema.Int }),
  Schema.Struct({ type: Schema.Literal("reset"), firstId: Id, secondId: Id, revision: Schema.Int }),
  Schema.Struct({
    type: Schema.Literal("forget"),
    threadId: ThreadId,
    assignmentId: Schema.String,
    revision: Schema.Int,
  }),
  Schema.Struct({
    type: Schema.Literal("mention"),
    ...CompanionMention.fields,
  }),
]);
export type CompanionTeamCommand = typeof CompanionTeamCommand.Type;

export function threadCompanions(
  settings: Pick<ServerSettings, "companion" | "companionLibrary">,
  team: CompanionTeam | null | undefined,
  threadId: ThreadId,
) {
  const roster = companionRoster(settings);
  const saved = team?.members?.[threadId];
  const id = saved ? saved.leadId : activeCompanionId(settings);
  const character = id && settings.companion?.enabled ? roster.get(id) : null;
  const leadId = character ? id : null;
  const profile =
    character && settings.companion
      ? {
          ...character,
          enabled: true,
          subagentPersonaEnabled: settings.companion.subagentPersonaEnabled,
        }
      : null;
  const invited = (saved?.invited ?? []).filter(
    (helper) => helper !== leadId && roster.has(helper),
  );
  const active = new Set<string>();
  for (const task of team?.assignments ?? []) {
    if (
      task.threadId === threadId &&
      task.helper.id !== leadId &&
      isActiveCompanionTask(task) &&
      roster.has(task.helper.id)
    ) {
      active.add(task.helper.id);
    }
  }
  return { leadId, profile, invited, active: [...active] };
}

export function companionRunAuthor(
  team: CompanionTeam | null | undefined,
  threadId: ThreadId,
  runId: RunId,
) {
  return team?.authors?.[threadId]?.[runId];
}

export function sameCompanionPair(a: string, b: string, first: string, second: string) {
  return (a === first && b === second) || (a === second && b === first);
}

export function companionRole(team: CompanionTeam, id: string): CompanionRole {
  return team.roles.find((role) => role.id === id) ?? { id, expertise: "", model: null };
}

export function companionAddress(team: CompanionTeam, peer: CompanionAuthor, override?: string) {
  return override?.trim() || companionRole(team, peer.id).nickname?.trim() || peer.name;
}

export function companionRelationship(
  team: CompanionTeam,
  a: string,
  b: string,
): CompanionRelationship {
  const saved = team.relationships.find(({ first, second }) =>
    sameCompanionPair(a, b, first.id, second.id),
  );
  if (saved)
    return saved.first.id === a ? saved : { ...saved, first: saved.second, second: saved.first };
  const perspective = { nickname: "", impression: "", affection: 50, trust: 50, intimacy: 30 };
  return {
    first: { id: a, ...perspective },
    second: { id: b, ...perspective },
    kind: "friends",
    description: "",
    natural: false,
    limit: "free",
    boundary: "",
    privateChat: false,
  };
}
