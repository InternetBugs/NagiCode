import { DEFAULT_SPEECH_POST_PROCESSING_PROMPT } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { buildTranscriptionPostProcessingPrompt } from "../../apps/server/src/textGeneration/TranscriptionPostProcessing.ts";
import { runTextGenerationEval } from "../shared/textGeneration.ts";
import { cases } from "./cases.ts";

await runTextGenerationEval(cases, (service, fixture, input) => {
  const start = fixture.before.length;
  const prompt = buildTranscriptionPostProcessingPrompt(
    "instructions" in fixture ? fixture.instructions : DEFAULT_SPEECH_POST_PROCESSING_PROMPT,
    fixture.transcript,
    {
      text: fixture.before + fixture.selection + fixture.after,
      selection: { start, end: start + fixture.selection.length },
    },
    fixture.cue,
  );
  return service
    .generateTranscriptionPostProcessing({ ...input, prompt })
    .pipe(Effect.map((result) => result.transcription));
});
