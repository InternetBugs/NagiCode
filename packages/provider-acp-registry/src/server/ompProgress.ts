import { progressHookPrelude, writeProgressFile } from "@t3tools/provider-acp/server/progress";
import * as ProviderHost from "@t3tools/provider-core/server/ProviderHost";
import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

const ompProgressExtension = `${progressHookPrelude}

export default function progress(pi) {
  let active = false;
  let rounds = 0;
  let limit = retryRounds;
  let deadline = 0;

  function reset(nextLimit) {
    rounds = 0;
    limit = nextLimit;
    deadline = Date.now() + silenceMs;
  }

  pi.on("before_agent_start", (event, ctx) => {
    active = ctx.agent?.kind === "main" && !skipProgress(event.prompt);
    if (!active) return;
    reset(retryRounds);
    return { systemPrompt: [...event.systemPrompt, opening] };
  });

  pi.on("assistant_message", ({ message }) => {
    if (!active) return;
    if (message.content.some(block => block.type === "text" && block.text.trim())) {
      reset(silentRounds);
    } else {
      rounds++;
    }
  });

  pi.on("tool_result", (event, ctx) => {
    if (!active || ctx.agent?.kind !== "main") return;
    const milestone = event.toolName === "todo" && event.input?.op === "done" && !event.isError;
    if (rounds < (milestone ? retryRounds : limit) && Date.now() < deadline) return;
    reset(retryRounds);
    return { additionalContext: reminder };
  });
}
`;

export const ompProgressArgs = Effect.fn("Omp.progressArgs")(function* (
  args: readonly string[],
  environment: NodeJS.ProcessEnv,
) {
  if (
    args.some((arg) => arg === "--no-extensions" || /(?:^|[=\\/])nagicode-progress\.ts$/i.test(arg))
  ) {
    return args;
  }
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const host = yield* ProviderHost.ProviderHost;
  const home = environment.USERPROFILE || environment.HOME || (yield* HostProcess.HomeDirectory);
  const profileIndex = args.indexOf("--profile");
  const profile =
    (profileIndex >= 0 ? args[profileIndex + 1] : undefined) ??
    args.find((arg) => arg.startsWith("--profile="))?.slice("--profile=".length) ??
    environment.OMP_PROFILE;
  const agentDir = profile
    ? path.join(home, ".omp", "profiles", profile, "agent")
    : expandHomePath(environment.PI_CODING_AGENT_DIR || "~/.omp/agent", home);
  const legacy = path.join(agentDir, "extensions", "nagicode-progress.ts");
  if (yield* fs.exists(legacy)) return args;
  const extension = path.join(host.paths.stateDir, "providers", "omp", "nagicode-progress.ts");
  yield* writeProgressFile(extension, ompProgressExtension);
  return [...args, "--extension", extension];
});
