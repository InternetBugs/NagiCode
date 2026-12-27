import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import { resolveSubagentStopTarget } from "@t3tools/client-runtime/state/thread-subagents";
import {
  AuthOrchestrationOperateScope,
  isActiveCompanionTask,
  NodeId,
  type CompanionAssignment,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { SquareIcon } from "lucide-react";
import { useState } from "react";
import { useQuietThreadProjection } from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";

export function CompanionTask({
  environmentId,
  task,
  onOpen,
}: {
  environmentId: EnvironmentId;
  task: CompanionAssignment;
  onOpen?: (threadId: ThreadId) => void;
}) {
  const gt = useGT();
  const [stopping, setStopping] = useState(false);
  const parent = useQuietThreadProjection(scopeThreadRef(environmentId, task.threadId));
  const subagent = parent?.projection.subagents.find((candidate) => candidate.id === task.id);
  // The sidebar can open on an unloaded parent. Assignment ids are the parent's subagent node ids.
  const target = subagent
    ? subagent.runId === task.runId && subagent.childThreadId === task.childThreadId
      ? resolveSubagentStopTarget(subagent)
      : null
    : {
        kind: "subagent" as const,
        input: { threadId: task.threadId, subagentId: NodeId.make(task.id) },
      };
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const canStopWorkflow = useAtomValue(
    orchestrationEnvironment.stopWorkflow.permissionAtom(environmentId),
  );
  const interrupt = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  const stopWorkflow = useAtomCommand(orchestrationEnvironment.stopWorkflow, {
    reportFailure: false,
  });
  const stop = async () => {
    if (!target || stopping) return;
    setStopping(true);
    const command = target.kind === "workflow" ? stopWorkflow : interrupt;
    const result = await command({ environmentId, input: target.input });
    setStopping(false);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add({
        type: "error",
        title:
          target.kind === "workflow" ? gt`Could not stop workflow` : gt`Could not stop subagent`,
      });
    }
  };
  const child = task.childThreadId;
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1 break-words">{task.title || task.id}</span>
      {onOpen && child && (
        <Button size="compact" variant="ghost" onClick={() => onOpen(child)}>
          <T>View task</T>
        </Button>
      )}
      {isActiveCompanionTask(task) &&
        target &&
        (target.kind === "workflow" ? canStopWorkflow : canOperate) && (
          <Button
            variant="ghost-destructive"
            size="compact"
            disabled={stopping}
            onClick={() => void stop()}
          >
            <SquareIcon />
            {target.kind === "workflow" ? <T>Stop workflow</T> : <T>Stop subagent</T>}
          </Button>
        )}
    </div>
  );
}
