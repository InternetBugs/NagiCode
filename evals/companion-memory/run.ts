import { DEFAULT_COMPANION_PROFILE, BUILT_IN_COMPANION_PROFILES } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { buildCompanionMemoryPrompt, diaryPrompt } from "../../apps/server/src/companion/recall.ts";
import { teammateProfile, teamSpeechPrompt } from "../../apps/server/src/companion/team.ts";
import { runTextGenerationEval } from "../shared/textGeneration.ts";
import { cases } from "./cases.ts";

await runTextGenerationEval(cases, (service, fixture, input) => {
  if (fixture.id === "thank-teammate") {
    const peer = BUILT_IN_COMPANION_PROFILES.hare.name;
    const identity = teammateProfile(DEFAULT_COMPANION_PROFILE, peer, "晴");
    const prompt = teamSpeechPrompt(
      identity.name,
      "Thank your helper directly. Praise one concrete contribution from the completed work in your own voice. Combine related results.",
      JSON.stringify({
        identity,
        peer,
        tasks: [{ status: "completed", progress: fixture.message }],
      }),
      false,
      false,
    );
    return service
      .generateCompanionReaction({ ...input, prompt })
      .pipe(Effect.map((result) => result.text));
  }
  const writing = fixture.id === "diary-ownership";
  const prompt = writing
    ? diaryPrompt(DEFAULT_COMPANION_PROFILE, "2026-12-23", [{ user: fixture.message }])
    : buildCompanionMemoryPrompt(fixture.message);
  return service
    .generateCompanionMemory({ ...input, prompt })
    .pipe(Effect.map((result) => JSON.stringify(writing ? result.diary : result.notes)));
});
