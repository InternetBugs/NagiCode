import {
  type CompanionProfile,
  ScheduledTaskId,
  ThreadId,
  type OrchestrationV2AppThread,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import { companionPrompt } from "./companion.ts";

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
