import { DEFAULT_COMPANION_PROFILE } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { buildCompanionMemoryPrompt } from "../../apps/server/src/companion/recall.ts";
import { runTextGenerationEval } from "../shared/textGeneration.ts";
import { cases } from "./cases.ts";

await runTextGenerationEval(cases, (service, fixture, input) => {
  const prompt = buildCompanionMemoryPrompt(DEFAULT_COMPANION_PROFILE, fixture.message);
  return service
    .generateCompanionMemory({ ...input, prompt })
    .pipe(Effect.map((result) => JSON.stringify(result.notes)));
});
