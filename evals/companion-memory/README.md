# Companion memory

Run the production memory prompt with the default companion and synthetic user messages. From `evals/`, use a configured Codex model or add `--provider opencode` for OpenCode 2.

```sh
pnpm companion-memory --model <model> --out runs/memory
pnpm companion-memory --model <model> --out runs/memory-new --baseline runs/memory/results.json
```

The default run makes fifteen short calls at the selected model's rates. Use `--case diary-correction --samples 1` for a single call. Review each pair in `review.json` against the rubric before opening `answer-key.json`. A case fails when at least half the replies fail to decode or violate the rubric. Add synthetic messages and their rubrics in `cases.ts`.
