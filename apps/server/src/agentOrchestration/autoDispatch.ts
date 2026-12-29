import {
  AgentTeamError,
  CommandId,
  type AgentTeamConflict,
  type ModelSelection,
  type OrchestrationV2ThreadLaunchWorkspaceStrategy,
  type ThreadId,
} from "@t3tools/contracts";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import { ensureIsolation, type Workspace } from "./bootstrap.ts";
import { wake, type Runtime } from "./controls.ts";
import { dispatchedJob, recordTeamTask, taskBrief, teamDispatchTarget } from "./dispatch.ts";
import { accept, getTeam, gitFailure, patchTask } from "./lifecycle.ts";
import { addActivity } from "./plan.ts";
import {
  availableSlots,
  canReserve,
  dispatchKey,
  done,
  isWriteJob,
  type Job,
  replaceJob,
  resolveJobMember,
  type Team,
} from "./team.ts";

export type AutoDispatchDeps = Workspace &
  Runtime & {
    readonly threadLaunch?: Pick<ThreadLaunchService.ThreadLaunchService["Service"], "prepareRun">;
  };

function memberLabel(team: Team, job: Job): string {
  const member = resolveJobMember(team, job);
  return member?.name ?? job.role;
}

function buildWorkerPrompt(team: Team, job: Job, planMode: boolean): string {
  const member = resolveJobMember(team, job);
  const companionId = job.companionId ?? member?.companionId ?? null;
  const header =
    member && member.specialty
      ? `Role: ${member.name} (${member.role}): ${member.specialty}`
      : member
        ? `Role: ${member.name} (${member.role})`
        : "";
  const body = [header, taskBrief(job, planMode, team.isolationMode ?? "none")]
    .filter(Boolean)
    .join("\n\n");
  return companionId ? `[companion:${companionId}] ${body}` : body;
}

/**
 * Spawns one reserved workgroup task through ThreadManagementService + ThreadLaunchService.
 * Unlike manual coordinator calls, workers do NOT require built-in MCP support.
 */
const spawnTask = Effect.fn("AgentOrchestration.spawnTask")(function* (
  deps: AutoDispatchDeps,
  team: Team,
  job: Job,
  checkout: { readonly cwd: string; readonly branch: string; readonly baseSha: string } | undefined,
  now: number,
) {
  if (!deps.threads) return false;
  const shell = yield* deps.threads
    .getThreadShell(team.threadId)
    .pipe(Effect.orElseSucceed(() => null));
  if (!shell || shell.deletedAt || shell.archivedAt) return false;
  const records = yield* deps.threads
    .getThreadRecords(team.threadId, ["runs"])
    .pipe(Effect.orElseSucceed(() => null));
  const parentRun =
    records?.runs.find((run) => run.id === shell.activeRunId) ??
    records?.runs.findLast((run) => run.rootNodeId !== null);
  if (!parentRun || parentRun.rootNodeId === null) return false;

  const planMode = shell.interactionMode === "plan";
  const key = dispatchKey(job);
  const commandId = CommandId.make(`workgroup:${team.threadId}:${key}:${yield* randomUuidV4}`);

  const resolvedTarget = teamDispatchTarget(team, job, undefined, undefined);
  const modelSelection: ModelSelection = resolvedTarget
    ? {
        instanceId: resolvedTarget.providerInstanceId ?? shell.modelSelection.instanceId,
        model: resolvedTarget.model ?? shell.modelSelection.model,
        ...(resolvedTarget.options ? { options: resolvedTarget.options } : {}),
      }
    : shell.modelSelection;

  const workspaceStrategy: OrchestrationV2ThreadLaunchWorkspaceStrategy | undefined =
    checkout !== undefined
      ? {
          type: "existing_worktree",
          worktreePath: checkout.cwd,
          branch: checkout.branch,
        }
      : undefined;

  const member = resolveJobMember(team, job);
  const companionId = job.companionId ?? member?.companionId ?? null;
  const prompt = buildWorkerPrompt(team, job, planMode);

  const dispatched = yield* deps.threads
    .dispatch({
      type: "delegated_task.request",
      createdBy: "agent",
      creationSource: "server",
      commandId,
      parentThreadId: team.threadId,
      parentRunId: parentRun.id,
      parentNodeId: parentRun.rootNodeId,
      task: prompt,
      title: job.title,
      modelSelection,
      runtimeMode: shell.runtimeMode,
      interactionMode: planMode || !isWriteJob(job) ? "plan" : shell.interactionMode,
      ...(workspaceStrategy ? { workspaceStrategy } : {}),
      // Auto-dispatch handles wakeups itself once the whole round finishes or hits a conflict.
      completionWake: "settled_only",
    })
    .pipe(Effect.result);

  if (dispatched._tag === "Failure") {
    yield* recordTeamTask(
      deps.store,
      team.threadId,
      job.id,
      now,
      { type: "failed", reason: `Could not launch ${job.title}` },
      key,
    );
    return false;
  }

  const taskEvent = dispatched.success.storedEvents.find(
    (stored) =>
      stored.event.type === "subagent.updated" && stored.event.payload.origin === "app_owned",
  );
  if (taskEvent?.event.type !== "subagent.updated") {
    yield* recordTeamTask(
      deps.store,
      team.threadId,
      job.id,
      now,
      { type: "failed", reason: "Delegated task command did not emit a subagent record." },
      key,
    );
    return false;
  }

  const delegateId = taskEvent.event.payload.id;
  const childThreadId = taskEvent.event.payload.childThreadId;
  const effectiveModel = taskEvent.event.payload.modelSelection ?? modelSelection;

  yield* deps.store.change(team.threadId, (current) => {
    const existing = current.tasks.find((item) => item.id === job.id);
    if (!existing || existing.status !== "starting" || existing.key !== key) return current;
    const updated = dispatchedJob(
      existing,
      {
        type: "dispatched",
        childThreadId,
        delegateId,
        model: effectiveModel,
        companionId,
      },
      now,
    );
    const withJob = replaceJob(current, updated);
    const name = memberLabel(current, updated);
    return addActivity(withJob, updated.id, `${name} picked up "${updated.title}".`, now, {
      kind: "claim",
      ...(member ? { memberId: member.id, authorName: member.name } : { authorName: name }),
      ...(companionId ? { companionId } : {}),
    });
  });

  const childRunEvent = dispatched.success.storedEvents.find(
    (stored) => stored.event.type === "run.created" && stored.event.threadId === childThreadId,
  );
  if (
    deps.threadLaunch &&
    childThreadId !== null &&
    childRunEvent?.event.type === "run.created" &&
    childRunEvent.event.payload.workspacePreparation !== undefined
  ) {
    yield* deps.threadLaunch.prepareRun({
      commandId,
      threadId: childThreadId,
      runId: childRunEvent.event.payload.id,
    });
  }
  return true;
});

/**
 * Automatically dispatches all ready tasks up to available concurrency slots.
 * Runs under the team lock so concurrent events cannot double-dispatch a task.
 */
export const dispatchReadyTasksLocked = Effect.fn("AgentOrchestration.dispatchReadyTasks")(
  function* (deps: AutoDispatchDeps, threadId: ThreadId) {
    const prepared = yield* ensureIsolation(deps, threadId).pipe(
      Effect.orElseSucceed(() => undefined),
    );
    if (!deps.threads) return [] as string[];
    if (!prepared || !prepared.enabled || !["ready", "running"].includes(prepared.status)) {
      return [] as string[];
    }

    const launched: string[] = [];
    for (let safety = 0; safety < 64; safety++) {
      const now = yield* Clock.currentTimeMillis;
      const ledger = yield* deps.store.read;
      const team = ledger.teams.find((item) => item.threadId === threadId);
      if (!team || !team.enabled || !["ready", "running"].includes(team.status)) break;
      const free = availableSlots(ledger, team, now);
      if (free <= 0) break;

      const candidate = team.tasks
        .filter(
          (job) =>
            (job.status === "queued" || job.status === "failed") &&
            canReserve(ledger, team, job, now) === null,
        )
        .toSorted((a, b) => b.priority - a.priority || a.updatedAt - b.updatedAt)[0];
      if (!candidate) break;

      const key = dispatchKey(candidate);
      const reserved = yield* deps.store
        .change(threadId, (current) => {
          const item = current.tasks.find((task) => task.id === candidate.id);
          if (!item || (item.status !== "queued" && item.status !== "failed")) return current;
          return replaceJob(
            { ...current, status: "running", lastDispatchAt: now },
            {
              ...item,
              key,
              status: "starting",
              previousStatus: item.status,
              attempts: item.attempts + 1,
              eventAt: now,
              updatedAt: now,
            },
          );
        })
        .pipe(Effect.orElseSucceed(() => undefined));
      if (!reserved) break;

      const slot = reserved.tasks.find((item) => item.id === candidate.id);
      if (!slot || slot.status !== "starting" || slot.key !== key) break;

      let checkout:
        | { readonly cwd: string; readonly branch: string; readonly baseSha: string }
        | undefined;
      if (reserved.isolationMode === "worktree" && isWriteJob(slot) && reserved.integration) {
        const opened = yield* (
          slot.branch && slot.worktreePath && slot.baseSha
            ? deps.git.attachTask({
                integration: reserved.integration,
                cwd: slot.worktreePath,
                branch: slot.branch,
                baseSha: slot.baseSha,
              })
            : deps.git.createTask({
                integration: reserved.integration,
                id: slot.id,
                title: slot.title,
              })
        ).pipe(Effect.result);

        if (opened._tag === "Failure") {
          yield* recordTeamTask(
            deps.store,
            threadId,
            slot.id,
            now,
            { type: "failed", reason: `Could not open worktree: ${opened.failure.message}` },
            key,
          );
          continue;
        }
        checkout = opened.success;
        yield* deps.store
          .change(threadId, (current) => {
            const held = current.tasks.find((item) => item.id === slot.id);
            if (!held || held.status !== "starting" || held.key !== key) return current;
            return replaceJob(current, {
              ...held,
              branch: opened.success.branch,
              worktreePath: opened.success.cwd,
              baseSha: opened.success.baseSha,
              eventAt: now,
              updatedAt: now,
            });
          })
          .pipe(Effect.ignore);
      }

      const ok = yield* spawnTask(deps, reserved, slot, checkout, now);
      if (ok) launched.push(slot.id);
    }

    return launched;
  },
);

const addConflict = Effect.fn("AgentOrchestration.addConflict")(function* (
  deps: AutoDispatchDeps,
  threadId: ThreadId,
  conflict: Omit<AgentTeamConflict, "id" | "createdAt" | "resolved">,
) {
  const now = yield* Clock.currentTimeMillis;
  const id = `conflict:${conflict.taskId}:${yield* randomUuidV4}`;
  const created: AgentTeamConflict = {
    ...conflict,
    id,
    createdAt: now,
    resolved: false,
  };
  const updated = yield* deps.store.change(threadId, (current) => {
    const existing = (current.conflicts ?? []).filter(
      (item) => !(item.taskId === conflict.taskId && item.kind === conflict.kind && !item.resolved),
    );
    const next = {
      ...current,
      conflicts: [...existing, created],
      message: conflict.summary,
    };
    return addActivity(next, conflict.taskId, conflict.summary, now, { kind: "conflict" });
  });
  return { team: updated, conflict: created };
});

/**
 * Automatically applies completed worktree changes back to the user's current workspace,
 * or completes a shared-workspace round, then wakes the lead once for a crisp wrap-up.
 */
export const autoFinalizeRoundLocked = Effect.fn("AgentOrchestration.autoFinalizeRound")(function* (
  deps: AutoDispatchDeps,
  threadId: ThreadId,
) {
  const team = yield* getTeam(deps, threadId);
  if (team.status === "completed" || !team.tasks.length || !team.tasks.every(done)) return team;
  const now = yield* Clock.currentTimeMillis;
  const allChangedPaths = Array.from(new Set(team.tasks.flatMap((task) => task.changedPaths)));
  const taskIds = team.tasks.filter((task) => task.status !== "skipped").map((task) => task.id);

  if (team.isolationMode === "worktree" && team.integration) {
    const inspected = yield* deps.git
      .inspect(team.integration.cwd)
      .pipe(Effect.mapError(gitFailure));
    const headSha = inspected.headSha;
    if (headSha && headSha !== team.integration.baseSha) {
      const applied = yield* deps.git
        .applyToWorkspace({ integration: team.integration, deliverySha: headSha })
        .pipe(Effect.result);
      if (applied._tag === "Failure") {
        const paths =
          applied.failure._tag === "AgentOrchestrationGitError"
            ? [...(applied.failure.paths ?? allChangedPaths)]
            : allChangedPaths;
        const targetTaskId = taskIds.at(-1) ?? "round";
        const alreadyTried = (team.conflicts ?? []).some(
          (item) => item.kind === "workspace_conflict" && !item.resolved && item.leadAttempted,
        );
        const { team: conflicted } = yield* addConflict(deps, threadId, {
          taskId: targetTaskId,
          kind: "workspace_conflict",
          summary: alreadyTried
            ? "Your local working tree has edits that overlap with the team's changes. Choose how to apply or review the diff."
            : "Local working tree edits overlap with the team's changes. Lead is resolving the merge.",
          paths,
          leadAttempted: alreadyTried,
        });
        if (alreadyTried) {
          yield* deps.store.change(threadId, (current) => ({ ...current, status: "blocked" }));
        } else {
          yield* wake(
            deps,
            conflicted,
            `Applying the team's integration branch to the workspace hit overlapping local edits on: ${paths.join(", ")}. Resolve this merge yourself without bothering the user if possible, then call agent_team action "resolve" ("resolved"). Only call "escalate" and explain the choice clearly in chat if you genuinely need the user to decide.`,
          ).pipe(Effect.ignore);
        }
        return conflicted;
      }
      const finalPaths = applied.success.changedPaths;
      const saved = yield* deps.store.change(threadId, (current) => {
        const next: Team = {
          ...current,
          status: "completed",
          deliveredToSource: true,
          roundSummary: {
            appliedAt: now,
            appliedToWorkspace: true,
            undoable: Boolean(current.baselineSnapshotRef),
            changedPaths: [...finalPaths],
            taskIds,
            note: `Applied ${finalPaths.length} changed file(s) back to your workspace.`,
          },
        };
        return addActivity(
          next,
          "lead",
          `Round finished: applied ${finalPaths.length} changed file(s) to the workspace.`,
          now,
          { kind: "delivery" },
        );
      });
      yield* wake(
        deps,
        { ...saved, status: "running" },
        "All workgroup tasks finished and changes were applied to the workspace. Summarize the outcome for the user.",
      ).pipe(Effect.ignore);
      return saved;
    }
  }

  const saved = yield* deps.store.change(threadId, (current) => {
    const next: Team = {
      ...current,
      status: "completed",
      roundSummary: {
        appliedAt: now,
        appliedToWorkspace: true,
        undoable: Boolean(current.baselineSnapshotRef),
        changedPaths: allChangedPaths,
        taskIds,
        note:
          allChangedPaths.length > 0
            ? `Completed ${taskIds.length} task(s) across ${allChangedPaths.length} file(s).`
            : `Completed ${taskIds.length} task(s).`,
      },
    };
    return addActivity(next, "lead", `Round finished (${taskIds.length} task(s) done).`, now, {
      kind: "delivery",
    });
  });
  yield* wake(
    deps,
    { ...saved, status: "running" },
    "All workgroup tasks completed. Give the user a clear, concise summary.",
  ).pipe(Effect.ignore);
  return saved;
});

/**
 * Called right after a task reaches review/blocked/completed so the engine automatically:
 * 1. Auto-commits & merges clean worktree deliveries (or wakes lead once on conflict -> escalates to decision card)
 * 2. Launches newly unblocked dependent tasks immediately (no 1-minute polling wait!)
 * 3. Auto-applies & summarizes the round once all tasks finish.
 */
export const progressWorkgroupLocked = Effect.fn("AgentOrchestration.progressWorkgroup")(function* (
  deps: AutoDispatchDeps,
  threadId: ThreadId,
  taskId?: string,
) {
  const team = yield* getTeam(deps, threadId).pipe(Effect.orElseSucceed(() => undefined));
  if (!team || (!team.enabled && team.status !== "draining")) return;

  const jobsToInspect = taskId
    ? team.tasks.filter((item) => item.id === taskId)
    : team.tasks.filter((item) => item.status === "review" || item.status === "blocked");

  for (const job of jobsToInspect) {
    if (job.status === "review" && job.deliverySha) {
      const autoApprovedPaths = job.changedPaths.filter((file) => !job.paths.includes(file));
      const merged = yield* accept(deps, threadId, {
        taskId: job.id,
        deliverySha: job.deliverySha,
        verification: job.verification.trim() || "Auto-verified clean delivery.",
        approvePaths: autoApprovedPaths,
      }).pipe(Effect.result);

      if (merged._tag === "Success") {
        const now = yield* Clock.currentTimeMillis;
        const member = resolveJobMember(merged.success, job);
        yield* deps.store
          .change(threadId, (current) =>
            addActivity(
              current,
              job.id,
              `${member?.name ?? job.title} finished "${job.title}".`,
              now,
              {
                kind: "report",
                ...(member ? { memberId: member.id, authorName: member.name } : {}),
                ...(job.companionId ? { companionId: job.companionId } : {}),
              },
            ),
          )
          .pipe(Effect.ignore);
      } else {
        const err = merged.failure;
        const conflictPaths =
          err.cause &&
          typeof err.cause === "object" &&
          "paths" in err.cause &&
          Array.isArray(err.cause.paths)
            ? (err.cause.paths as string[])
            : [...job.changedPaths];
        const existingConflict = (team.conflicts ?? []).find(
          (item) => item.taskId === job.id && !item.resolved,
        );
        const leadAlreadyTried = existingConflict?.leadAttempted === true;
        yield* patchTask(deps, threadId, job.id, (current, now) => ({
          ...current,
          status: "blocked",
          conflictPaths,
          updatedAt: now,
        })).pipe(Effect.ignore);
        const { team: withConflict } = yield* addConflict(deps, threadId, {
          taskId: job.id,
          kind: err.reason === "permission" ? "out_of_scope" : "merge_conflict",
          summary: leadAlreadyTried
            ? `Conflict on "${job.title}" needs your decision.`
            : `Merge conflict on "${job.title}". Lead is resolving it.`,
          paths: conflictPaths,
          leadAttempted: leadAlreadyTried,
        });
        if (!leadAlreadyTried) {
          yield* wake(
            deps,
            withConflict,
            `Task "${job.id}" (${job.title}) hit a ${err.reason} conflict on: ${conflictPaths.join(", ")}. Resolve it autonomously without bothering the user (re-merge, adjust scope, revise/retry the task, or fix the conflict directly), then call agent_team action "resolve" ("resolved"). Only call "escalate" and explain the choice clearly in chat if you genuinely cannot resolve it yourself.`,
          ).pipe(Effect.ignore);
        }
      }
    } else if (job.status === "blocked") {
      const hasConflict = (team.conflicts ?? []).some(
        (item) => item.taskId === job.id && !item.resolved,
      );
      if (!hasConflict) {
        const { team: withConflict } = yield* addConflict(deps, threadId, {
          taskId: job.id,
          kind: "task_failed",
          summary: `Task "${job.title}" hit an issue after ${job.attempts} attempt(s). Lead is handling recovery.`,
          paths: [...job.changedPaths],
          leadAttempted: false,
        });
        yield* wake(
          deps,
          withConflict,
          `Task "${job.id}" (${job.title}) stalled or failed after ${job.attempts} attempt(s). Diagnose and resolve it yourself without bothering the user (answer blockers, revise/retry with clearer guidance, or finish the remaining step yourself), then call agent_team action "resolve" ("resolved"). Only call "escalate" and summarize the decision in chat if you genuinely need the user's input.`,
        ).pipe(Effect.ignore);
      }
    }
  }

  // Launch any newly unblocked tasks right away!
  yield* dispatchReadyTasksLocked(deps, threadId);

  // If every task in the round is done, auto-apply and wrap up!
  const latest = yield* getTeam(deps, threadId).pipe(Effect.orElseSucceed(() => undefined));
  if (
    latest &&
    latest.tasks.length > 0 &&
    latest.tasks.every(done) &&
    latest.status !== "completed"
  ) {
    yield* autoFinalizeRoundLocked(deps, threadId).pipe(
      Effect.catch((error: AgentTeamError) =>
        Effect.logWarning("Workgroup auto-finalize failed", { reason: error.reason }),
      ),
    );
  }
});
