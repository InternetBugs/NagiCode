import type { CompanionPortraitAction, RunId } from "@t3tools/contracts";
import type { ThreadStructureVisibleTurnItem } from "./state/models.ts";

export const WORK_ACTION_DELAY_MS = 1_500;
export const SLEEPY_AFTER_MS = 5 * 60_000;
export const SLEEP_AFTER_MS = 15 * 60_000;

export function isRestingAction(action: CompanionPortraitAction) {
  return action === "idle" || action === "success" || action === "failed" || action === "happy";
}

export function reactionRemainingMs(completedAt: number | null, now: number) {
  if (completedAt === null || !Number.isFinite(completedAt)) return 0;
  return Math.max(0, Math.min(8_000, completedAt + 8_000 - now));
}

export function companionAction(input: {
  waiting: boolean;
  working: boolean;
  status?: string | undefined;
  runId: RunId | undefined;
  items: readonly ThreadStructureVisibleTurnItem[];
  latestMessage?: string | undefined;
}): CompanionPortraitAction {
  if (input.waiting || input.status === "waiting") return "waiting";
  if (!input.working) {
    if (input.status === "failed") return "failed";
    if (
      input.status === "completed" &&
      /^(?:谢谢|辛苦了|好耶|太棒了|太好了|thank you|thanks|great job)/iu.test(
        input.latestMessage?.trimStart() ?? "",
      )
    )
      return "happy";
    return input.status === "completed" ? "success" : "idle";
  }
  // Progress updates between tools don't signal a new reasoning step.
  const activity = input.items.findLast(
    ({ item }) =>
      item.type !== "todo_list" &&
      item.type !== "checkpoint" &&
      item.type !== "notification" &&
      item.type !== "system_notice",
  )?.item;
  if (!activity || activity.runId !== input.runId) return "thinking";
  switch (activity.type) {
    case "command_execution":
      return "running";
    case "web_search":
      return "searching";
    case "file_search":
      return "reading";
    case "file_change":
      return "coding";
    default:
      return "thinking";
  }
}
