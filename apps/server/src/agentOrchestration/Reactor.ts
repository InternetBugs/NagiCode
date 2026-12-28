import type { AgentTeamError, OrchestrationV2DomainEvent, ThreadId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ServerActivation from "../serverActivation.ts";
import { reconcile } from "./AgentTeams.ts";
import { interrupt, send, wake, type Runtime } from "./controls.ts";
import * as Git from "./git.ts";
import * as Resources from "./Resources.ts";
import { accept, getTeam, observeTask, patchTask, queueAgain } from "./lifecycle.ts";
import { canReserve, done, occupying, type Team } from "./team.ts";
import * as TeamStore from "./TeamStore.ts";

const warn = (error: AgentTeamError) =>
  Effect.logWarning("Agent team operation failed", { reason: error.reason });

export const observe = Effect.fn("AgentTeams.observe")(function* (
  deps: Runtime,
  event: OrchestrationV2DomainEvent,
) {
  if (event.type === "thread.deleted") return yield* deps.store.forget(event.threadId);
  if (event.type === "subagent.updated" && event.payload.origin === "app_owned") {
    yield* deps.store.withLock(event.payload.threadId, observeTask(deps, event.payload));
  }
});

const recoverMerge = Effect.fn("AgentTeams.recoverMerge")(function* (deps: Runtime, team: Team) {
  for (const job of team.tasks) {
    if (job.status !== "merging" || !job.deliverySha) continue;
    yield* accept(deps, team.threadId, {
      taskId: job.id,
      deliverySha: job.deliverySha,
      verification: job.verification,
      approvePaths: job.approvedPaths ?? [],
    }).pipe(Effect.catch(warn));
  }
});

export const recover = Effect.fn("AgentTeams.recover")(function* (
  deps: Runtime,
  request: Resources.Recovery,
) {
  const { threadId, taskId, childThreadId, model, reason } = request;
  const team = yield* getTeam(deps, threadId);
  if (!team.enabled || !["ready", "running"].includes(team.status)) return;
  if (taskId === null) {
    if (reason === "timeout") {
      if ((team.leadRetries ?? 0) >= team.settings.retries) {
        yield* deps.store.change(threadId, (state) => ({
          ...state,
          status: "blocked",
          message: "The coordinator did not respond after recovery.",
        }));
        return;
      }
      yield* deps.store.change(threadId, (state) => ({
        ...state,
        leadRetries: (state.leadRetries ?? 0) + 1,
      }));
    }
    yield* send(
      deps,
      threadId,
      "[Agent team] Resume after " + reason + ". Check the persisted plan and continue the goal.",
      { model, mode: reason === "timeout" ? "restart" : "auto" },
    );
    return;
  }
  const job = team.tasks.find((item) => item.id === taskId);
  if (!job || !childThreadId || job.childThreadId !== childThreadId || !occupying(job)) return;
  if (reason === "timeout")
    yield* interrupt(deps, threadId, "No task activity after the recovery interval.", job);
  const updated = yield* patchTask(deps, threadId, taskId, (current, now) => {
    if (current.childThreadId !== childThreadId || !occupying(current)) return current;
    if (reason === "timeout" && current.attempts > team.settings.retries)
      return { ...current, status: "blocked", updatedAt: now };
    return {
      ...queueAgain(
        current,
        now,
        "Continue the task after " + reason + " and check the existing changes.",
      ),
      model: model ?? current.model,
    };
  });
  if (updated !== team)
    yield* wake(deps, updated, "Task " + taskId + " requires attention after " + reason + ".");
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const engine = yield* Orchestrator.OrchestratorV2;
    const store = yield* TeamStore.TeamStore;
    const threads = yield* ThreadManagement.ThreadManagementService;
    const git = yield* Git.AgentOrchestrationGit;
    const settings = yield* ServerSettings.ServerSettingsService;
    const deps = { store, threads, git };
    const resources = yield* Resources.make;
    const restore = Effect.fn("AgentTeams.restore")(function* (
      threadId: ThreadId,
      startup: boolean,
    ) {
      const original = yield* getTeam(deps, threadId);
      if (!["running", "draining", "blocked"].includes(original.status)) return;
      const team = yield* reconcile(deps, original);
      if (team.tasks.some((task) => task.status === "merging")) yield* recoverMerge(deps, team);
      const draining = team.status === "draining";
      if ((!draining && (!team.enabled || team.status !== "running")) || !team.tasks.length) return;
      const shell = yield* threads.getThreadShell(threadId).pipe(Effect.orElseSucceed(() => null));
      if (
        !shell ||
        shell.deletedAt ||
        shell.archivedAt ||
        shell.activeRunId ||
        shell.latestRunStopRequested
      )
        return;
      if (startup) {
        const config = yield* settings.getSettings.pipe(Effect.orElseSucceed(() => null));
        if (!(
          config?.projectSettingsOverrides[shell.projectId]?.continueThreadsAfterServerUpdate ??
          config?.continueThreadsAfterServerUpdate
        )) {
          yield* store.change(threadId, (current) => ({ ...current, status: "paused" }));
          return;
        }
      }
      const now = yield* Clock.currentTimeMillis;
      for (const job of team.tasks) {
        if (
          job.status !== "starting" ||
          job.delegateId ||
          (!startup && now - job.updatedAt < 60000)
        )
          continue;
        yield* patchTask(deps, threadId, job.id, (current, time) =>
          current === job
            ? {
                ...job,
                status: job.attempts > team.settings.retries ? "blocked" : "failed",
                updatedAt: time,
                progress:
                  "The earlier dispatch ended before a child was recorded. Check its receipt before retrying.",
              }
            : current,
        );
      }
      const ledger = yield* store.read;
      const current = ledger.teams.find((item) => item.threadId === threadId);
      if (!current || (current.status !== "running" && current.status !== "draining")) return;
      const ready =
        current.tasks.some(
          (job) => job.status === "review" || canReserve(ledger, current, job, now) === null,
        ) || current.tasks.every(done);
      if (!ready || (!startup && current.revision === current.lastWakeRevision)) return;
      if (!startup && current.tasks.some((item) => now - item.updatedAt < 60000)) return;
      yield* wake(deps, current, "The coordinator has pending work.");
      yield* store.change(threadId, (latest) => ({
        ...latest,
        lastWakeRevision: latest.revision + 1,
        lastWakeAt: now,
      }));
    });
    const sweep = Effect.fn("AgentTeams.sweep")(function* (startup: boolean) {
      const recoveries = yield* resources
        .check()
        .pipe(Effect.catch((error) => warn(error).pipe(Effect.as([]))));
      for (const request of recoveries) {
        yield* store.withLock(request.threadId, recover(deps, request)).pipe(Effect.catch(warn));
      }
      const { teams } = yield* store.read;
      for (const team of teams) {
        if (!team.tasks.length || (!team.enabled && team.status !== "draining")) continue;
        yield* store
          .withLock(team.threadId, restore(team.threadId, startup))
          .pipe(Effect.catch(warn));
      }
    });
    yield* ServerActivation.forkParked(
      engine.streamDomainEvents.pipe(
        Stream.runForEach((event) =>
          resources
            .observe(event)
            .pipe(Effect.catch(warn), Effect.andThen(observe(deps, event)), Effect.catch(warn)),
        ),
        Effect.catch((error) => Effect.logError("Agent team event stream ended", { error })),
      ),
    );
    yield* ServerActivation.forkParked(
      Effect.gen(function* () {
        yield* sweep(true).pipe(Effect.catch(warn));
        return yield* Effect.forever(
          Effect.sleep("1 minute").pipe(Effect.andThen(sweep(false)), Effect.catch(warn)),
        );
      }),
    );
  }),
);
