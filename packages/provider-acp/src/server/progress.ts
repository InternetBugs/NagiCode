import type { AgentProgressFrequency } from "@t3tools/contracts";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

// A companion's memories can quote output constraints from earlier tasks.
const companionPreface =
  /^(?:Only if delegating is appropriate and allowed|Use this profile for conversational tone only)[\s\S]*?\r?\n\r?\n/gm;
const quietRequests = [
  /(?:^|[，。！,.\s]|全程|保持|请|請)[静靜]默(?:$|[，。！,.\s]|执行|執行|完成|操作|处理|處理)|默默(?:执行|執行)/,
  /(?:不要|不用|别|別|无需|無需|禁止|不必)(?:再|主动|主動|中途|任何|发送|發送|输出|輸出|汇报|匯報|回报|报告|報告|回報|更新|显示|顯示|播报|說明|说明)*[进進]度/,
  /[只仅僅](?:需|要|能)?(?:回复|回覆|回|答|说|說|返回|輸出|输出|提供|显示|顯示|[给給](?:我|出|最|结|結)|最终结果|最終結果)/,
  /\b(?:silently|stay silent|work quietly|no (?:progress|status|interim|intermediate) (?:updates?|reports?|messages?)|(?:don't|do not|never) (?:report|narrate|share) progress)\b/,
  /\b(?:(?:only|just) (?:output|return|print|reply|respond|give me)|(?:output|return|print|reply|respond|answer) (?:with )?(?:only|just|exactly)|(?:json|yaml|xml|csv|code|diff|final(?: answer| result)?)[ -]only|(?:respond|reply) (?:in|with) (?:valid |strict )?json)\b/,
];
const quiet = new RegExp(quietRequests.map((pattern) => pattern.source).join("|"), "i");

const opening =
  "[NagiCode progress] For multi-step work, write one short sentence to the user before the first tool call. Include the call in that same response. Report a concrete result and the next action at each milestone, change of direction or long wait. Use visible chat text in the user's language. Skip updates for direct answers, silent tasks and restricted output.";
const reminder =
  "[NagiCode check-in] If more work remains, write a brief visible progress update now in the user's language. State what you learned and what comes next, then call the next tool in this same response. A checklist alone is insufficient. Honor silent or restricted output requests. If finished, give the final answer.";

// These hooks run in the provider's process, outside the server bundle.
export const progressHookPrelude = [
  "const opening = " + JSON.stringify(opening) + ";",
  "const reminder = " + JSON.stringify(reminder) + ";",
  "const companionPreface = " + companionPreface.toString() + ";",
  "const quiet = " + quiet.toString() + ";",
  `function progressSchedule(readFileSync) {
  const file = process.env.NAGICODE_PROGRESS_FILE;
  try {
    const silentRounds = file ? Number(readFileSync(file, "utf8")) : 6;
    if (![3, 6, 12].includes(silentRounds)) return;
    return { silentRounds, retryRounds: silentRounds / 3, silenceMs: silentRounds * 10_000 };
  } catch {
    return;
  }
}`,
  String.raw`function skipProgress(prompt = "") {
  const request = prompt.match(/<user_request>([\s\S]*?)<\/user_request>/)?.[1] ?? prompt;
  const text = request.split("\n\nUser message:\n").at(-1)
    .replace(/<external_(\w+)[^>]*>[\s\S]*?<\/external_\1>/g, "")
    .split("<runtime_info>")[0].replace(companionPreface, "").trimStart();
  return text.startsWith("/") || quiet.test(text);
}`,
].join("\n");

export const writeProgressFile = Effect.fn("AcpProgress.writeFile")(function* (
  filePath: string,
  contents: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const previous = yield* fs
    .readFileString(filePath)
    .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined));
  if (previous !== contents) yield* writeFileStringAtomically({ filePath, contents });
});

export function makeProgressReporter(
  prompt: string,
  startedAt: number,
  rounds: AgentProgressFrequency,
) {
  const text = prompt.replace(companionPreface, "");
  if (text.trimStart().startsWith("/") || quiet.test(text)) return undefined;
  const chinese = /\p{Script=Han}/u.test(text);
  const labels = new Map([
    ["read", chinese ? "读取" : "Read"],
    ["edit", chinese ? "编辑" : "Edit"],
    ["execute", chinese ? "命令" : "Command"],
    ["search", chinese ? "搜索" : "Search"],
  ]);
  const counts = new Map<string, number>();
  const completedIds = new Set<string>();
  let completed = 0;
  let lastUpdate = startedAt;
  let reported = false;
  return {
    spoke(now: number) {
      counts.clear();
      completed = 0;
      lastUpdate = now;
      reported = false;
    },
    completedTool(id: string, kind: string | undefined, now: number) {
      if (completedIds.has(id)) return;
      completedIds.add(id);
      const label = labels.get(kind ?? "") ?? (chinese ? "其他" : "Other");
      counts.set(label, (counts.get(label) ?? 0) + 1);
      completed++;
      // ACP exposes tool calls, not model rounds. Throttle bursts of parallel completions.
      const silentFor = now - lastUpdate;
      const burst = !reported && completed >= rounds + rounds / 3 && silentFor >= rounds * 2_500;
      if (!burst && silentFor < rounds * 10_000) return;
      lastUpdate = now;
      reported = true;
      const summary = chinese
        ? `NagiCode 进度 · 已完成 ${completed} 次工具调用`
        : `NagiCode progress · Tool calls completed: ${completed}`;
      return [summary, ...Array.from(counts, ([name, count]) => `${name} × ${count}`)].join(" · ");
    },
  };
}
