import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { EnvironmentId, MessageId, ProjectId, ThreadId } from "./baseSchemas.ts";

const ShortId = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160));
const Hour = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 }));
const LocalDay = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));
export const CompanionAuthor = Schema.Struct({
  id: ShortId,
  name: Schema.String.check(Schema.isMaxLength(60)),
});
export type CompanionAuthor = typeof CompanionAuthor.Type;
export const CompanionSource = Schema.Struct({
  environmentId: EnvironmentId,
  projectId: ProjectId,
  threadId: ThreadId,
  messageId: MessageId,
  author: Schema.NullOr(CompanionAuthor),
  date: Schema.String,
});
export type CompanionSource = typeof CompanionSource.Type;
export const CompanionMemoryKind = Schema.Literals([
  "preference",
  "experience",
  "work",
  "impression",
  "temporary",
]);
export const CompanionNote = Schema.Struct({
  id: ShortId,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
  author: Schema.optionalKey(CompanionAuthor),
  sources: Schema.optionalKey(Schema.Array(CompanionSource)),
  history: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({ text: Schema.String.check(Schema.isMaxLength(500)), date: Schema.String }),
    ),
  ),
  importance: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 5 }))),
  archived: Schema.optionalKey(Schema.Boolean),
  expiresAt: Schema.optionalKey(Schema.String),
  date: Schema.String.check(Schema.isMaxLength(35)),
  locked: Schema.Boolean,
  favorite: Schema.Boolean,
  kind: CompanionMemoryKind,
});
export type CompanionNote = typeof CompanionNote.Type;
export const CompanionDiary = Schema.Struct({
  id: ShortId,
  day: LocalDay,
  date: Schema.String,
  author: CompanionAuthor,
  title: Schema.String.check(Schema.isMaxLength(160)),
  mood: Schema.String.check(Schema.isMaxLength(80)),
  body: Schema.String.check(Schema.isMaxLength(8000)),
  favorite: Schema.Boolean,
  draft: Schema.Boolean,
  memoryIds: Schema.Array(ShortId),
  sources: Schema.Array(CompanionSource),
});
export type CompanionDiary = typeof CompanionDiary.Type;
export const CompanionArchive = Schema.Struct({
  version: Schema.Literal(2),
  notes: Schema.Array(CompanionNote),
  diaries: Schema.Array(CompanionDiary),
});
export type CompanionArchive = typeof CompanionArchive.Type;
export function companionSourceKey(source: CompanionSource) {
  return JSON.stringify([source.environmentId, source.threadId, source.messageId]);
}

export function companionForgetImpact(
  archive: Pick<CompanionArchive, "notes" | "diaries">,
  target: CompanionNote,
) {
  const sources = new Set(target.sources?.map(companionSourceKey));
  const related = (source: CompanionSource) => sources.has(companionSourceKey(source));
  const versions = new Set([target.text, ...(target.history ?? []).map((item) => item.text)]);
  const noteIds = new Set<string>();
  for (const note of archive.notes) {
    if (note.locked) continue;
    if (
      note.id === target.id ||
      (note.sources?.some(related) &&
        (versions.has(note.text) || note.history?.some((item) => versions.has(item.text))))
    ) {
      noteIds.add(note.id);
    }
  }
  const diaryIds = new Set(
    archive.diaries
      .filter((d) => d.memoryIds.some((id) => noteIds.has(id)) || d.sources.some(related))
      .map((d) => d.id),
  );
  return { noteIds, diaryIds };
}
export const COMPANION_OCCASIONS = [
  "open",
  "chat",
  "break",
  "success",
  "anniversary",
  "followUp",
  "diary",
] as const;
export const DEFAULT_COMPANION_DAILY_CALLS = 20;
export const DEFAULT_COMPANION_DAILY_TOKENS = 40_000;
export const CompanionPreferences = Schema.Struct({
  automatic: Schema.Boolean,
  reactionContext: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  reactionMinutes: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1440 })),
  ),
  reminders: Schema.Boolean,
  quietStart: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })),
  quietEnd: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })),
  intervalMinutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1440 })),
  mode: Schema.Literals(["economy", "balanced", "detailed"]),
  dailyCalls: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 5000 })),
  dailyTokens: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10000000 })),
  timeZone: Schema.String.check(Schema.isMaxLength(80)),
  diaryHour: Hour,
  dayStart: Hour,
  idleMinutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1440 })),
  excludedProjects: Schema.Array(ProjectId),
  privateThreads: Schema.Array(ThreadId),
  muted: Schema.Array(Schema.Literals(COMPANION_OCCASIONS)),
});
export type CompanionPreferences = typeof CompanionPreferences.Type;

export const DEFAULT_COMPANION_PREFERENCES: CompanionPreferences = {
  automatic: true,
  reactionContext: true,
  reminders: false,
  quietStart: 23,
  quietEnd: 8,
  intervalMinutes: 60,
  mode: "balanced",
  dailyCalls: DEFAULT_COMPANION_DAILY_CALLS,
  dailyTokens: DEFAULT_COMPANION_DAILY_TOKENS,
  timeZone: "",
  diaryHour: 23,
  dayStart: 4,
  idleMinutes: 30,
  excludedProjects: [],
  privateThreads: [],
  muted: [],
};
export const CompanionUsage = Schema.Struct({
  day: Schema.String,
  calls: Schema.Int,
  tokens: Schema.Int,
});
export const CompanionJournalStatus = Schema.Struct({
  teamRevision: Schema.optionalKey(Schema.Int),
  preferences: CompanionPreferences,
  ...CompanionUsage.fields,
  usage: Schema.Array(CompanionUsage),
  pending: Schema.Int,
  historyTotal: Schema.Int,
  historyPending: Schema.Int,
  paused: Schema.Boolean,
  retrying: Schema.Boolean,
  diaryProgress: Schema.optionalKey(
    Schema.Struct({
      id: ShortId,
      startedAt: Schema.Number,
      phase: Schema.Literals([
        "preparing",
        "writing",
        "saving",
        "dailyCalls",
        "dailyTokens",
        "timeout",
        "retrying",
      ]),
    }),
  ),
  revision: Schema.Int,
});
export type CompanionJournalStatus = typeof CompanionJournalStatus.Type;
export class CompanionJournalStreamError extends Schema.TaggedError<CompanionJournalStreamError>()(
  "CompanionJournalStreamError",
  {},
) {}
export const CompanionJournal = Schema.Struct({
  ...CompanionJournalStatus.fields,
  ...CompanionArchive.fields,
  queuedDiaryIds: Schema.optionalKey(Schema.Array(ShortId)),
  estimate: Schema.optionalKey(Schema.Int),
});
export type CompanionJournal = typeof CompanionJournal.Type;
export const CompanionGreetingLine = Schema.String.check(Schema.isMaxLength(160));
export const COMPANION_REACTION_KEYS = ["working", "success", "failed", "happy", "idle"] as const;
export type CompanionReaction = (typeof COMPANION_REACTION_KEYS)[number];
export const CompanionReactionRequest = Schema.Struct({
  mood: Schema.Literals(COMPANION_REACTION_KEYS),
  projectId: Schema.optionalKey(ProjectId),
  occasion: Schema.optionalKey(Schema.Literals(COMPANION_OCCASIONS)),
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
  Schema.Struct({ type: Schema.Literal("pause"), paused: Schema.Boolean }),
  Schema.Struct({
    type: Schema.Literal("diary"),
    action: Schema.Literals(["favorite", "delete", "generate"]),
    id: ShortId,
    revision: Schema.Int,
  }),
  Schema.Struct({ type: Schema.Literal("forget"), id: ShortId, revision: Schema.Int }),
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
    ...CompanionArchive.fields,
  }),
  Schema.Struct({
    type: Schema.Literal("history"),
    projectId: Schema.NullOr(ProjectId),
    threadId: Schema.NullOr(ThreadId),
    authorId: Schema.NullOr(ShortId),
    includeDiary: Schema.Boolean,
    preview: Schema.Boolean,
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

export const COMPANION_PACK_TIERS = ["standard", "hd"] as const;
export const CompanionPackTier = Schema.Literals(COMPANION_PACK_TIERS);
export type CompanionPackTier = typeof CompanionPackTier.Type;

export const CompanionPackStatus = Schema.Literals([
  "bundled",
  "not_installed",
  "downloading",
  "installed",
  "error",
]);
export type CompanionPackStatus = typeof CompanionPackStatus.Type;

export const CompanionPackFileName = Schema.String.check(
  Schema.isPattern(/^[a-z0-9_-]{1,64}\.mp4$/),
);
export type CompanionPackFileName = typeof CompanionPackFileName.Type;

export const CompanionPackActions = Schema.Record(CompanionPortraitAction, CompanionPackFileName);
export type CompanionPackActions = typeof CompanionPackActions.Type;

export const CompanionPackEntry = Schema.Struct({
  companionId: CompanionPortraitId,
  tier: CompanionPackTier,
  version: Schema.String.check(Schema.isMaxLength(32)),
  fileName: Schema.String.check(Schema.isMaxLength(128)),
  size: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  sha256: Schema.String.check(Schema.isMaxLength(64)),
  status: CompanionPackStatus,
  installedVersion: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(32))),
  installedSize: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  downloadedBytes: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  error: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(300))),
  actions: CompanionPackActions,
});
export type CompanionPackEntry = typeof CompanionPackEntry.Type;

export const CompanionPackCatalog = Schema.Struct({
  packs: Schema.Array(CompanionPackEntry),
  totalInstalledBytes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  defaultBaseUrl: Schema.String.check(Schema.isMaxLength(512)),
  customBaseUrl: Schema.NullOr(Schema.String.check(Schema.isMaxLength(512))),
  effectiveBaseUrl: Schema.String.check(Schema.isMaxLength(512)),
  envBaseUrlSet: Schema.Boolean,
});
export type CompanionPackCatalog = typeof CompanionPackCatalog.Type;

export const CompanionPackParams = Schema.Struct({
  companionId: CompanionPortraitId,
  tier: CompanionPackTier,
});
export type CompanionPackParams = typeof CompanionPackParams.Type;

export const CompanionPackFileParams = Schema.Struct({
  companionId: CompanionPortraitId,
  tier: CompanionPackTier,
  file: CompanionPackFileName,
});
export type CompanionPackFileParams = typeof CompanionPackFileParams.Type;

export const CompanionPackSourceUpdate = Schema.Struct({
  baseUrl: Schema.NullOr(Schema.String.check(Schema.isMaxLength(512))),
});
export type CompanionPackSourceUpdate = typeof CompanionPackSourceUpdate.Type;

export const MAX_COMPANION_BUNDLE_BYTES = 128 * 1024 * 1024;

export const CompanionCharacterImportResult = Schema.Struct({
  id: CompanionPortraitId,
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(60)),
  portraitCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
export type CompanionCharacterImportResult = typeof CompanionCharacterImportResult.Type;
