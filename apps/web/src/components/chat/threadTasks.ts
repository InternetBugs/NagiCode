import type {
  ThreadRunSummary,
  ThreadStructureVisibleTurnItem,
} from "@t3tools/client-runtime/state/models";
import { isCompleteTurnItemRow } from "@t3tools/client-runtime/state/threads";
import { workEntryHiddenByToolCallVisibility } from "@t3tools/client-runtime/work-log/presentation";
import type { OrchestrationV2PlanStep } from "@t3tools/contracts";
import type { ToolCallVisibility } from "@t3tools/contracts/settings";
import { msg } from "gt-react";
import type { MessageResolver } from "../../i18n/messages";
import {
  projectedWorkEntry,
  workEntryDisplayIndicatesToolFailure,
  type TaskListPlan,
  type WorkLogEntry,
} from "../../session-logic";
import { liveWorkEntryLabel } from "./MessagesTimeline.logic";

export interface ThreadTaskActivity {
  readonly run: ThreadRunSummary;
  readonly items: readonly ThreadStructureVisibleTurnItem[];
  readonly waiting: boolean;
}

type TaskRow = Omit<OrchestrationV2PlanStep, "status"> & {
  readonly status: OrchestrationV2PlanStep["status"] | "failed" | "stopped";
};

function toolStatus(entry: WorkLogEntry, run: ThreadRunSummary): TaskRow["status"] {
  const state = entry.toolLifecycleStatus;
  if (state === "stopped" || state === "declined" || state === "idle") return "stopped";
  if (workEntryDisplayIndicatesToolFailure(entry)) return "failed";
  if (state === "completed") return "completed";
  if (run.completedAt === null) return "running";
  return run.status === "failed" ? "failed" : "stopped";
}

function recentTools(
  activity: ThreadTaskActivity,
  visibility: ToolCallVisibility,
  workspaceRoot: string | undefined,
  windowsHost: boolean,
  resolve: MessageResolver,
) {
  const { run, items } = activity;
  if (visibility === "hideAll" || visibility === "zen") return [];

  const steps: TaskRow[] = [];
  for (let index = items.length - 1; index >= 0 && steps.length < 4; index--) {
    const row = items[index]!;
    if (row.item.runId !== run.runId) continue;
    if (
      row.item.type === "user_message" &&
      (row.item.inputIntent === "turn_start" || row.item.inputIntent === "queued_turn")
    )
      break;
    if (!isCompleteTurnItemRow(row)) continue;
    switch (row.item.type) {
      case "command_execution":
      case "file_change":
      case "file_search":
      case "web_search":
      case "dynamic_tool":
      case "subagent":
        break;
      default:
        continue;
    }
    const entry = projectedWorkEntry(row, resolve);
    if (workEntryHiddenByToolCallVisibility(entry, visibility)) continue;
    const status = toolStatus(entry, run);
    const displayEntry =
      (status === "stopped" || status === "failed") && entry.toolLifecycleStatus !== "declined"
        ? { ...entry, toolLifecycleStatus: status }
        : entry;
    steps.push({
      id: entry.id,
      text:
        row.item.type === "subagent"
          ? row.item.title || resolve(msg("Subagent"))
          : liveWorkEntryLabel(displayEntry, workspaceRoot, false, resolve, windowsHost),
      status,
    });
  }
  return steps.reverse();
}

export const taskStatusLabels = {
  pending: msg({ context: "task step that has not started" })`Pending`,
  running: msg("Running"),
  completed: msg("Completed"),
  stopped: msg({ context: "agent status" })`Stopped`,
  failed: msg("Failed"),
};

export function threadTasks(
  activity: ThreadTaskActivity,
  plan: TaskListPlan | null,
  visibility: ToolCallVisibility,
  workspaceRoot: string | undefined,
  windowsHost: boolean,
  resolve: MessageResolver,
) {
  const { run } = activity;
  if (run.status === "queued" || run.status === "rolled_back") return null;
  const planned = plan?.runId === run.runId;
  const rows = planned
    ? plan.steps
    : recentTools(activity, visibility, workspaceRoot, windowsHost, resolve);
  if (!rows.length) return null;
  const ended = run.completedAt !== null;
  const waiting = !ended && (activity.waiting || run.status === "waiting");
  const endStatus = run.status === "failed" ? "failed" : "stopped";
  const steps =
    planned && ended
      ? rows.map((row): TaskRow => (row.status === "running" ? { ...row, status: endStatus } : row))
      : rows;
  const done = steps.filter((step) => step.status === "completed").length;
  const current = ended
    ? undefined
    : (steps.find((step) => step.status === "running") ??
      steps.find((step) => step.status === "pending"));
  const notice = waiting
    ? resolve(msg("Waiting for you"))
    : ended && run.status !== "completed"
      ? resolve(taskStatusLabels[endStatus])
      : null;
  const status = notice ?? (ended ? resolve(taskStatusLabels.completed) : resolve(msg("Working")));
  const summary =
    planned && notice
      ? notice
      : (current?.text ??
        (planned && done === steps.length ? resolve(msg("All done")) : steps.at(-1)?.text));
  return { planned, steps, done, current, status, summary, notice };
}

export type ThreadTasks = NonNullable<ReturnType<typeof threadTasks>>;
