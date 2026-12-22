import {
  type CompanionProfile,
  type CompanionNote,
  ProjectId,
  ScheduledTaskId,
  ThreadId,
  type OrchestrationV2AppThread,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import { companionPrompt } from "./companion.ts";
import { localNotes, mergeNotes, recall } from "../companion/recall.ts";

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

it("limits model recall to global and current-project memories even without matching keywords", () => {
  const a = ProjectId.make("alpha");
  const b = ProjectId.make("beta");
  const entry: CompanionNote = {
    id: "language",
    kind: "work",
    text: "Use TypeScript",
    date: "2026-12-01",
    locked: true,
    favorite: true,
    projectId: a,
  };
  const global: CompanionNote = {
    ...entry,
    id: "drink",
    kind: "preference",
    projectId: null,
    text: "Tea",
  };
  const notes = mergeNotes(
    [entry, global],
    [
      { ...entry, text: "Use Python", date: "2026-12-12" },
      { ...entry, projectId: b, text: "Use Rust", favorite: false },
    ],
  );
  assert.sameMembers(recall(notes, b, "Which language?", true).memories, ["Tea", "Use Rust"]);
  assert.deepEqual(recall(notes, b, "Which language?", false).memories, ["Tea"]);
  assert.sameMembers(recall(notes, a, "TypeScript", false).memories, ["Tea", "Use TypeScript"]);
  assert.lengthOf(mergeNotes(notes, [{ ...entry, id: "repeat", text: "Use TypeScript!" }]), 3);
  assert.deepEqual(
    localNotes("我喜欢喝茶。这个项目用 TypeScript。").map((note) => note.kind),
    ["preference", "work"],
  );
  assert.isEmpty(localNotes("请记住我的 API key 是测试数据"));
});
