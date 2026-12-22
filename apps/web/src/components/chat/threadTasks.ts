import type {
  ThreadRunSummary,
  ThreadStructureVisibleTurnItem,
} from "@t3tools/client-runtime/state/models";
import { deriveThreadTitleSeed } from "@t3tools/client-runtime/operations";
import { resolveUserMessagePresentation } from "@t3tools/client-runtime/user-message";
import type { OrchestrationV2PlanStep } from "@t3tools/contracts";
import type { ToolCallVisibility } from "@t3tools/contracts/settings";
import { msg } from "gt-react";
import type { MessageResolver } from "../../i18n/messages";
import type { TaskListPlan } from "../../session-logic";

export interface ThreadTaskActivity {
  readonly run: ThreadRunSummary;
  readonly items: readonly ThreadStructureVisibleTurnItem[];
  readonly waiting: boolean;
}

type TaskRow = Omit<OrchestrationV2PlanStep, "status"> & {
  readonly status: OrchestrationV2PlanStep["status"] | "failed" | "stopped";
};

function requestTask({ run, items }: ThreadTaskActivity, resolve: MessageResolver): TaskRow[] {
  // Wait for work to start so conversational replies don't create a checklist.
  let hasWork = false;
  for (let index = items.length - 1; index >= 0; index--) {
    const { item } = items[index]!;
    if (item.runId !== run.runId) continue;
    if (item.type === "user_message") {
      if (item.inputIntent !== "turn_start" && item.inputIntent !== "queued_turn") continue;
      if (!hasWork || item.idleCompaction || item.workflowScript) return [];
      const { text } = resolveUserMessagePresentation({
        ...item,
        role: "user",
        id: item.messageId,
      });
      if (!text.trim() && !item.attachments.length) return [];
      return [
        {
          id: item.messageId,
          text: deriveThreadTitleSeed({ text, attachments: item.attachments }, resolve),
          status: run.status === "completed" ? "completed" : "running",
        },
      ];
    }
    if (
      item.type === "command_execution" ||
      item.type === "file_change" ||
      item.type === "file_search" ||
      item.type === "web_search" ||
      item.type === "dynamic_tool" ||
      item.type === "subagent"
    )
      hasWork = true;
  }
  return [];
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
  resolve: MessageResolver,
) {
  const { run } = activity;
  if (run.status === "queued" || run.status === "rolled_back") return null;
  const planned = plan?.runId === run.runId && plan.steps.length > 0;
  if (!planned && (visibility === "hideAll" || visibility === "zen")) return null;
  const rows = planned ? plan.steps : requestTask(activity, resolve);
  if (!rows.length) return null;
  const ended = run.completedAt !== null;
  const waiting = !ended && (activity.waiting || run.status === "waiting");
  const endStatus = run.status === "failed" ? "failed" : "stopped";
  const steps = ended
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
