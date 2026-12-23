import { DEFAULT_COMPANION_PROFILE } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { buildCompanionMemoryPrompt, diaryPrompt } from "../../apps/server/src/companion/recall.ts";
import { runTextGenerationEval } from "../shared/textGeneration.ts";
import { cases } from "./cases.ts";

await runTextGenerationEval(cases, (service, fixture, input) => {
  const writing = fixture.id === "diary-ownership";
  const prompt = writing
    ? diaryPrompt(DEFAULT_COMPANION_PROFILE, "2026-12-23", [{ user: fixture.message }])
    : buildCompanionMemoryPrompt(fixture.message);
  return service
    .generateCompanionMemory({ ...input, prompt })
    .pipe(Effect.map((result) => JSON.stringify(writing ? result.diary : result.notes)));
});
