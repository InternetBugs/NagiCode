import {
  DEFAULT_COMPANION_PREFERENCES,
  companionForgetImpact,
  EnvironmentId,
  ProjectId,
  MessageId,
  type CompanionProfile,
  type CompanionNote,
  ScheduledTaskId,
  ThreadId,
  type OrchestrationV2AppThread,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import { companionPrompt } from "./companion.ts";
import { localTime, mergeNotes, recall } from "../companion/recall.ts";

it("keeps persona details out of delegated, automatic and command input", () => {
  const profile = {
    name: "Nia",
    address: "Teacher",
    personality: "Quiet",
    style: "Precise",
    background: "",
    instructions: "",
    enabled: true,
  } satisfies CompanionProfile;
  const lineage: OrchestrationV2AppThread["lineage"] = {
    rootThreadId: ThreadId.make("thread"),
    parentThreadId: null,
    relationshipToParent: null,
  };
  const thread = { lineage };
  const user = { createdBy: "user", creationSource: "web" } as const;
  const text = "Explain the diff.";
  const prompt = companionPrompt(profile, thread, user, text);
  assert.include(prompt, "Nia");
  assert.include(prompt, "Every other person, animal, or fictional character");
  assert.isTrue(prompt.endsWith(text));
  assert.include(companionPrompt(profile, thread, user, text, ["Dark mode"]), "Dark mode");
  assert.equal(
    companionPrompt(profile, thread, { ...user, createdBy: "agent" }, text, ["Private"]),
    text,
  );
  assert.equal(companionPrompt(null, thread, user, text), text);
  assert.equal(companionPrompt({ ...profile, enabled: false }, thread, user, text), text);
  assert.equal(companionPrompt(profile, thread, user, "/compact"), "/compact");
  assert.equal(
    companionPrompt(
      profile,
      thread,
      { ...user, scheduledTaskId: ScheduledTaskId.make("schedule") },
      text,
    ),
    text,
  );
  assert.equal(
    companionPrompt(
      profile,
      { lineage: { ...lineage, relationshipToParent: "subagent" } },
      user,
      text,
    ),
    text,
  );
});

it("recalls memories across projects even without matching keywords", () => {
  const entry: CompanionNote = {
    id: "language",
    kind: "work",
    text: "Use TypeScript",
    date: "2026-12-01",
    locked: true,
    favorite: true,
  };
  const tea: CompanionNote = {
    ...entry,
    id: "drink",
    kind: "preference",
    text: "Tea",
  };
  const notes = mergeNotes(
    [entry, tea],
    [
      { ...entry, text: "Use Python", date: "2026-12-12" },
      { ...entry, id: "rust", text: "Use Rust", favorite: false },
    ],
  );
  assert.sameMembers(recall(notes).memories, ["Tea", "Use TypeScript", "Use Rust"]);
  assert.lengthOf(mergeNotes(notes, [{ ...entry, id: "repeat", text: "Use TypeScript!" }]), 3);
  assert.isEmpty(recall([{ ...entry, text: "请记住我的 API key 是测试数据" }]).memories);
});

it("retains the actual participant and hides other characters' impressions", () => {
  const author = { id: "a", name: "Ana" };
  const event: CompanionNote = {
    id: "trip",
    author,
    kind: "experience",
    date: "2026-12-01",
    favorite: false,
    locked: false,
    text: "The user visited the museum with Ana.",
  };
  const notes = [
    event,
    { ...event, id: "i", kind: "impression" as const, text: "personal impression" },
  ];
  assert.lengthOf(recall(notes, "", author).memories, 2);
  const other = recall(notes, "", { id: "b", name: "Bea" });
  assert.lengthOf(other.memories, 1);
  assert.include(other.memories[0]!, "Ana, you were absent");
  assert.equal(other.sharedDays, 0);
});
it("keeps a late-night exchange on the same diary day until the local cutoff", () => {
  const prefs = { ...DEFAULT_COMPANION_PREFERENCES, timeZone: "Asia/Seoul" };
  const clock = localTime(Date.parse("2026-12-23T18:59Z"), prefs);
  assert.equal(clock.diaryDay, "2026-12-23");
  assert.isTrue(clock.final);
  assert.equal(localTime(Date.parse("2026-12-23T19:00Z"), prefs).diaryDay, "2026-12-24");
});

it("forgets the selected fact without deleting separate facts, locked notes or another host's diary", () => {
  const author = { id: "a", name: "Ana" };
  const source = {
    environmentId: EnvironmentId.make("one"),
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    messageId: MessageId.make("message"),
    author,
    date: "2026-12-01",
  };
  const target: CompanionNote = {
    id: "language",
    kind: "preference",
    text: "User prefers TypeScript",
    date: source.date,
    sources: [source],
    locked: false,
    favorite: false,
  };
  const diary = {
    id: "one",
    day: source.date,
    date: source.date,
    sources: [source],
    author,
    title: "",
    body: "",
    mood: "",
    draft: true,
    favorite: false,
    memoryIds: [],
  };
  const impact = companionForgetImpact(
    {
      notes: [
        target,
        { ...target, id: "another", text: "User prefers dark mode" },
        { ...target, id: "locked", locked: true },
        { ...target, id: "copy" },
      ],
      diaries: [
        diary,
        { ...diary, id: "two", sources: [{ ...source, environmentId: EnvironmentId.make("two") }] },
      ],
    },
    target,
  );
  assert.sameMembers([...impact.noteIds], ["language", "copy"]);
  assert.sameMembers([...impact.diaryIds], ["one"]);
});
