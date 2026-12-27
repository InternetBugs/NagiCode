import { progressHookPrelude, writeProgressFile } from "@t3tools/provider-acp/server/progress";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

const antigravityProgressHook = `${progressHookPrelude}
const fs = require("node:fs");
const legacyHooks = require("node:path").resolve(__dirname, "../../hooks.json");

function recentSteps(path) {
  const fd = fs.openSync(path, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const length = Math.min(size, 256 * 1024);
    const buffer = Buffer.alloc(length);
    const bytes = fs.readSync(fd, buffer, 0, length, size - length);
    const lines = buffer.toString("utf8", 0, bytes).split("\\n");
    if (length < size) lines.shift();
    return lines;
  } finally {
    fs.closeSync(fd);
  }
}

function markedDone(call) {
  if (call.name !== "update_steps") return false;
  const steps = call.args?.steps;
  const items = typeof steps === "string" ? JSON.parse(steps) : steps;
  return Array.isArray(items) && items.some(step => step.status === "done");
}

function progress(event) {
  if (event.hookEventName !== "PreInvocation") return;
  if (event.rootConversationId && event.rootConversationId !== event.conversationId) return;
  if (process.env.NAGICODE_AGY_PROGRESS !== "1") return;
  if (skipProgress(event.lastUserInput)) return;
  const schedule = progressSchedule(fs.readFileSync);
  if (!schedule) return;
  const { silentRounds, retryRounds, silenceMs } = schedule;
  // A local hook may have been added after the first chat installed the plugin.
  if (fs.existsSync(legacyHooks) && fs.readFileSync(legacyHooks, "utf8").includes('"nagicode-progress"')) return;
  if (event.invocationNum === 0) return opening;

  let rounds = 0;
  let milestone = false;
  for (const line of recentSteps(event.transcriptPath).reverse()) {
    if (!line.trim()) continue;
    const step = JSON.parse(line);
    const spoke = step.type === "PLANNER_RESPONSE" && step.content?.trim();
    const nudged = step.type === "SYSTEM_MESSAGE" && step.content?.includes("[NagiCode check-in]");
    if (spoke || nudged || step.type === "USER_INPUT") {
      const overdue = Date.now() - Date.parse(step.created_at) >= silenceMs;
      const limit = spoke && !milestone ? silentRounds : retryRounds;
      if (rounds >= limit || overdue) return reminder;
      return;
    }
    if (step.type !== "PLANNER_RESPONSE" || !step.tool_calls?.length) continue;
    if (rounds === 0) milestone = step.tool_calls.some(markedDone);
    rounds++;
    if (rounds >= silentRounds) return reminder;
  }
}

let result = {};
try {
  const message = progress(JSON.parse(fs.readFileSync(0, "utf8")));
  if (message) result = { injectSteps: [{ systemMessage: { systemMessage: message } }] };
} catch {
  // A missing or partially flushed transcript must not interrupt the next tool.
}
process.stdout.write(JSON.stringify(result));
`;

const plugin = "nagicode-progress";
const encodeConfig = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

export const installAntigravityProgress = Effect.fn("Antigravity.installProgress")(
  function* (profile: { geminiHome: string; platform: NodeJS.Platform; nodeExecutable: string }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const config = path.join(profile.geminiHome, "config");
    const existing = path.join(config, "hooks.json");
    if (yield* fs.exists(existing)) {
      const hooks = yield* fs.readFileString(existing);
      if (hooks.includes('"nagicode-progress"')) return;
    }

    // The isolated profile discovers plugins separately from the user's hooks.json.
    const directory = path.join(config, "plugins", plugin);
    const script = path.join(directory, "progress.cjs");
    const windows = profile.platform === "win32";
    const args = [profile.nodeExecutable, script];
    if (windows && args.some((arg) => /["%!\r\n]/.test(arg))) return;
    const command = args
      .map((arg) =>
        windows ? '"' + arg.replaceAll("\\", "/") + '"' : "'" + arg.replaceAll("'", "'\\''") + "'",
      )
      .join(" ");
    const hooks = { [plugin]: { PreInvocation: [{ type: "command", command, timeout: 5 }] } };
    yield* writeProgressFile(script, antigravityProgressHook);
    yield* writeProgressFile(path.join(directory, "hooks.json"), yield* encodeConfig(hooks));
    yield* writeProgressFile(
      path.join(directory, "plugin.json"),
      yield* encodeConfig({
        name: plugin,
        version: "1.0.0",
        description: "NagiCode task progress",
      }),
    );
  },
);
