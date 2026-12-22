import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { ProjectId, ThreadId } from "./baseSchemas.ts";

export const CompanionNote = Schema.Struct({
  id: Schema.String.check(Schema.isMaxLength(120)),
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
  diary: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(500))),
  date: Schema.String.check(Schema.isMaxLength(35)),
  locked: Schema.Boolean,
  favorite: Schema.Boolean,
  kind: Schema.Literals(["preference", "experience", "work"]),
});
export type CompanionNote = typeof CompanionNote.Type;
export const DEFAULT_COMPANION_DAILY_CALLS = 20;
export const DEFAULT_COMPANION_DAILY_TOKENS = 40_000;
export const CompanionPreferences = Schema.Struct({
  automatic: Schema.Boolean,
  reactionContext: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  reminders: Schema.Boolean,
  quietStart: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })),
  quietEnd: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })),
  intervalMinutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1440 })),
  // Older hosts require these fields. A zero in either was an explicit local-only choice.
  dailyCalls: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 500 })).pipe(
    Schema.withDecodingDefault(Effect.succeed(DEFAULT_COMPANION_DAILY_CALLS)),
  ),
  dailyTokens: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })).pipe(
    Schema.withDecodingDefault(Effect.succeed(DEFAULT_COMPANION_DAILY_TOKENS)),
  ),
});
export type CompanionPreferences = typeof CompanionPreferences.Type;

export const CompanionJournalStatus = Schema.Struct({
  preferences: CompanionPreferences,
  calls: Schema.Int,
  tokens: Schema.Int.pipe(Schema.withDecodingDefault(Effect.succeed(0))),
  day: Schema.String,
  revision: Schema.Int,
});
export type CompanionJournalStatus = typeof CompanionJournalStatus.Type;
export class CompanionJournalStreamError extends Schema.TaggedError<CompanionJournalStreamError>()(
  "CompanionJournalStreamError",
  {},
) {}
export const CompanionJournal = Schema.Struct({
  ...CompanionJournalStatus.fields,
  notes: Schema.Array(CompanionNote),
});
export type CompanionJournal = typeof CompanionJournal.Type;
export const CompanionGreetingLine = Schema.String.check(Schema.isMaxLength(160));
export const COMPANION_REACTION_KEYS = ["working", "success", "failed", "happy", "idle"] as const;
export type CompanionReaction = (typeof COMPANION_REACTION_KEYS)[number];
export const CompanionReactionRequest = Schema.Struct({
  mood: Schema.Literals(COMPANION_REACTION_KEYS),
  threadId: Schema.optionalKey(ThreadId),
  activity: Schema.optionalKey(
    Schema.Literals(["thinking", "reading", "coding", "running", "searching"]),
  ),
  language: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(32))),
  previous: Schema.optionalKey(CompanionGreetingLine),
});
export type CompanionReactionRequest = typeof CompanionReactionRequest.Type;
export const CompanionReactionResponse = Schema.Struct({ text: CompanionGreetingLine });
export type CompanionReactionResponse = typeof CompanionReactionResponse.Type;
export const CompanionGreetings = Schema.Struct({
  project: Schema.optionalKey(CompanionGreetingLine),
  scratch: Schema.optionalKey(CompanionGreetingLine),
  noProject: Schema.optionalKey(CompanionGreetingLine),
  sleepy: Schema.optionalKey(CompanionGreetingLine),
  sleeping: Schema.optionalKey(CompanionGreetingLine),
  reminder: Schema.optionalKey(CompanionGreetingLine),
  working: Schema.optionalKey(CompanionGreetingLine),
  success: Schema.optionalKey(CompanionGreetingLine),
  failed: Schema.optionalKey(CompanionGreetingLine),
  happy: Schema.optionalKey(CompanionGreetingLine),
  idle: Schema.optionalKey(CompanionGreetingLine),
});
export type CompanionGreetings = typeof CompanionGreetings.Type;

export const CompanionGreetingsRequest = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(60)),
  address: Schema.String.check(Schema.isMaxLength(60)),
  personality: Schema.String.check(Schema.isMaxLength(1200)),
  style: Schema.String.check(Schema.isMaxLength(600)),
  background: Schema.String.check(Schema.isMaxLength(2000)),
  instructions: Schema.String.check(Schema.isMaxLength(2000)),
  language: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(32))),
});
export type CompanionGreetingsRequest = typeof CompanionGreetingsRequest.Type;

export const CompanionJournalCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("read") }),
  Schema.Struct({ type: Schema.Literal("save"), note: CompanionNote, revision: Schema.Int }),
  Schema.Struct({
    type: Schema.Literal("delete"),
    id: Schema.String,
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

export const COMPANION_PORTRAIT_ACTIONS = [
  "idle",
  "thinking",
  "reading",
  "coding",
  "searching",
  "running",
  "waiting",
  "success",
  "failed",
  "happy",
  "sleepy",
  "sleeping",
] as const;
export const CompanionPortraitAction = Schema.Literals(COMPANION_PORTRAIT_ACTIONS);
export type CompanionPortraitAction = typeof CompanionPortraitAction.Type;
export const CompanionPortraitContentType = Schema.Literals([
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
]);
export type CompanionPortraitContentType = typeof CompanionPortraitContentType.Type;
export const CompanionPortraitId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9-]{1,64}$/));
export const CompanionPortraitMetadata = Schema.Struct({
  companionId: CompanionPortraitId,
  action: CompanionPortraitAction,
  contentType: CompanionPortraitContentType,
  sheet: Schema.optionalKey(Schema.Boolean),
  preview: Schema.String.check(Schema.isMaxLength(2_000_000)),
  size: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  version: Schema.String.check(Schema.isMaxLength(64)),
});
export type CompanionPortraitMetadata = typeof CompanionPortraitMetadata.Type;
export const CompanionPortraitLibrary = Schema.Struct({
  portraits: Schema.Array(CompanionPortraitMetadata),
});
export type CompanionPortraitLibrary = typeof CompanionPortraitLibrary.Type;
export const CompanionPortraitUpload = Schema.Struct({
  companionId: CompanionPortraitId,
  action: CompanionPortraitAction,
  contentType: CompanionPortraitContentType,
  preview: Schema.String.check(Schema.isMaxLength(2_000_000)),
  data: Schema.String.check(Schema.isMaxLength(24_000_000)),
});
export type CompanionPortraitUpload = typeof CompanionPortraitUpload.Type;
export const CompanionPortraitParams = Schema.Struct({
  companionId: CompanionPortraitId,
  action: CompanionPortraitAction,
});
export const CompanionPortraitCompanionParams = Schema.Struct({
  companionId: CompanionPortraitId,
});
