import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { ProjectId, ThreadId } from "./baseSchemas.ts";

export const CompanionFeature = Schema.Literals(["memory", "embedding"]);
export type CompanionFeature = typeof CompanionFeature.Type;
export const CompanionChannel = Schema.Struct({
  feature: CompanionFeature,
  baseUrl: Schema.String.check(Schema.isMaxLength(512)),
  model: Schema.String.check(Schema.isMaxLength(150)),
});
export type CompanionChannel = typeof CompanionChannel.Type;
export const CompanionConfigure = Schema.Struct({
  ...CompanionChannel.fields,
  key: Schema.optionalKey(Schema.RedactedFromValue(Schema.String.check(Schema.isMaxLength(4096)))),
  remove: Schema.optionalKey(Schema.Boolean),
});
export type CompanionConfigure = typeof CompanionConfigure.Type;
export const CompanionNote = Schema.Struct({
  id: Schema.String.check(Schema.isMaxLength(120)),
  projectId: Schema.NullOr(ProjectId),
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
  diary: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(500))),
  date: Schema.String.check(Schema.isMaxLength(35)),
  locked: Schema.Boolean,
  favorite: Schema.Boolean,
  kind: Schema.Literals(["preference", "experience", "work"]),
});
export type CompanionNote = typeof CompanionNote.Type;
export const DEFAULT_COMPANION_DAILY_TOKENS = 40_000;
export const CompanionPreferences = Schema.Struct({
  automatic: Schema.Boolean,
  reminders: Schema.Boolean,
  quietStart: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })),
  quietEnd: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })),
  intervalMinutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1440 })),
  dailyCalls: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 500 })),
  dailyTokens: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })).pipe(
    Schema.withDecodingDefault(Effect.succeed(DEFAULT_COMPANION_DAILY_TOKENS)),
  ),
});
export type CompanionPreferences = typeof CompanionPreferences.Type;
export const CompanionJournal = Schema.Struct({
  notes: Schema.Array(CompanionNote),
  preferences: CompanionPreferences,
  calls: Schema.Int,
  tokens: Schema.Int.pipe(Schema.withDecodingDefault(Effect.succeed(0))),
  day: Schema.String,
  revision: Schema.Int,
});
export type CompanionJournal = typeof CompanionJournal.Type;
export const CompanionJournalCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("read") }),
  Schema.Struct({ type: Schema.Literal("save"), note: CompanionNote, revision: Schema.Int }),
  Schema.Struct({
    type: Schema.Literal("delete"),
    id: Schema.String,
    projectId: Schema.NullOr(ProjectId),
    revision: Schema.Int,
  }),
  Schema.Struct({
    type: Schema.Literal("settings"),
    preferences: CompanionPreferences,
    revision: Schema.Int,
  }),
  Schema.Struct({
    type: Schema.Literal("import"),
    notes: Schema.Array(CompanionNote).check(Schema.isMaxLength(2000)),
  }),
  Schema.Struct({
    type: Schema.Literal("history"),
    projectId: ProjectId,
    threadId: Schema.NullOr(ThreadId),
    from: Schema.Int,
    to: Schema.Int,
  }),
]);
export type CompanionJournalCommand = typeof CompanionJournalCommand.Type;
