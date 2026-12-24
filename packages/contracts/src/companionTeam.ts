import * as Schema from "effect/Schema";
import { ProjectId, ThreadId, RunId } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { CompanionAuthor } from "./companion.ts";

const Id = CompanionAuthor.fields.id;
const ShortText = Schema.String.check(Schema.isMaxLength(500));
const Score = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }));
export const CompanionRole = Schema.Struct({
  id: Id,
  expertise: ShortText,
  model: Schema.NullOr(ModelSelection),
});
export type CompanionRole = typeof CompanionRole.Type;
export const CompanionPerspective = Schema.Struct({
  id: Id,
  nickname: Schema.String.check(Schema.isMaxLength(60)),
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
  status: Schema.Literals(["working", "waiting", "completed", "failed", "cancelled"]),
  at: Schema.Number,
  progress: ShortText,
  lines: Schema.Array(CompanionTeamLine),
  settled: Schema.Boolean,
});
export type CompanionAssignment = typeof CompanionAssignment.Type;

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
export const CompanionTeamCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("read"), threadId: Schema.optionalKey(ThreadId) }),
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
    threadId: ThreadId,
    helperId: Id,
    text: ShortText.check(Schema.isMinLength(1)),
  }),
]);
export type CompanionTeamCommand = typeof CompanionTeamCommand.Type;

export function sameCompanionPair(a: string, b: string, first: string, second: string) {
  return (a === first && b === second) || (a === second && b === first);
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
