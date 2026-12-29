import {
  AgentTeamError,
  isDelegatedAppThread,
  type OrchestrationV2DomainEvent,
  type ThreadId,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as CompanionMemory from "../companion/Memory.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerActivation from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import { reconcile } from "./AgentTeams.ts";
import {
  dispatchReadyTasksLocked,
  progressWorkgroupLocked,
  type AutoDispatchDeps,
} from "./autoDispatch.ts";
import { interrupt, send, wake } from "./controls.ts";
import * as Git from "./git.ts";
import { accept, getTeam, observeTask, patchTask, queueAgain } from "./lifecycle.ts";
import * as Resources from "./Resources.ts";
import * as TeamStore from "./TeamStore.ts";
import { canReserve, done, occupying, type Team } from "./team.ts";

const warn = (error: AgentTeamError) =>
  Effect.logWarning("Agent team operation failed", { reason: error.reason });

const observe = Effect.fn("AgentTeams.observe")(function* (
  deps: AutoDispatchDeps,
  event: OrchestrationV2DomainEvent,
) {
  if (event.type === "thread.deleted") return yield* deps.store.forget(event.threadId);
  if (event.type === "subagent.updated" && event.payload.origin === "app_owned") {
    yield* deps.store.withLock(
      event.payload.threadId,
      Effect.gen(function* () {
        const finishedTaskId = yield* observeTask(deps, event.payload);
        if (finishedTaskId !== undefined) {
          // Immediately merge clean results, launch dependent tasks, or finish the round — zero polling delay!
          yield* progressWorkgroupLocked(deps, event.payload.threadId, finishedTaskId);
        }
      }),
    );
  }
});

const recoverMerge = Effect.fn("AgentTeams.recoverMerge")(function* (
  deps: AutoDispatchDeps,
  team: Team,
) {
  for (const job of team.tasks) {
    if (job.status !== "merging" || !job.deliverySha) continue;
    yield* accept(deps, team.threadId, {
      taskId: job.id,
      deliverySha: job.deliverySha,
      verification: job.verification || "Recovered clean merge.",
      approvePaths: job.approvedPaths ?? [],
    }).pipe(Effect.catch(warn));
  }
});

const recover = Effect.fn("AgentTeams.recover")(function* (
  deps: AutoDispatchDeps,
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
      "[Workgroup] Resume after " + reason + ". Check the persisted plan and continue the goal.",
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
  if (updated !== team) {
    yield* progressWorkgroupLocked(deps, threadId, taskId);
  }
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const engine = yield* Orchestrator.OrchestratorV2;
    const store = yield* TeamStore.TeamStore;
    const threads = yield* ThreadManagement.ThreadManagementService;
    const git = yield* Git.AgentOrchestrationGit;
    const settings = yield* ServerSettings.ServerSettingsService;
    const projects = yield* Effect.serviceOption(ProjectService.ProjectService);
    const threadLaunch = yield* Effect.serviceOption(ThreadLaunchService.ThreadLaunchService);
    const companionMemory = yield* Effect.serviceOption(CompanionMemory.Memory);
    const adapters = yield* Effect.serviceOption(ProviderAdapterRegistry.ProviderAdapterRegistryV2);

    const source = Effect.fn("AgentTeamReactor.source")(function* (threadId: ThreadId) {
      const shell = yield* threads.getThreadShell(threadId).pipe(Effect.orElseSucceed(() => null));
      if (!shell || shell.deletedAt) return yield* new AgentTeamError({ reason: "missing" });
      if (isDelegatedAppThread(shell)) return yield* new AgentTeamError({ reason: "permission" });
      if (shell.worktreePath)
        return {
          cwd: shell.worktreePath,
          title: shell.title,
          instanceId: shell.providerInstanceId,
        };
      if (Option.isNone(projects)) return yield* new AgentTeamError({ reason: "missing" });
      const project = yield* projects.value
        .getById(shell.projectId)
        .pipe(Effect.orElseSucceed(() => Option.none()));
      if (Option.isNone(project)) return yield* new AgentTeamError({ reason: "missing" });
      return {
        cwd: project.value.workspaceRoot,
        title: shell.title,
        instanceId: shell.providerInstanceId,
      };
    });

    const deps: AutoDispatchDeps = {
      store,
      threads,
      git,
      serverSettings: settings,
      ...(Option.isSome(threadLaunch) ? { threadLaunch: threadLaunch.value } : {}),
      ...(Option.isSome(companionMemory) ? { companionMemory: companionMemory.value } : {}),
      ...(Option.isSome(adapters) ? { adapters: adapters.value } : {}),
      source,
    };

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
      if (!shell || shell.deletedAt || shell.archivedAt || shell.latestRunStopRequested) return;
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
                  "The earlier dispatch ended before a child was recorded. Re-queuing automatically.",
              }
            : current,
        );
      }

      // First try auto-progressing / auto-dispatching directly without waking the lead unnecessarily.
      yield* progressWorkgroupLocked(deps, threadId);

      const ledger = yield* store.read;
      const current = ledger.teams.find((item) => item.threadId === threadId);
      if (!current || (current.status !== "running" && current.status !== "draining")) return;
      if (shell.activeRunId) return;
      const ready =
        current.tasks.some(
          (job) => job.status === "review" || canReserve(ledger, current, job, now) === null,
        ) || current.tasks.every(done);
      if (!ready || (!startup && current.revision === current.lastWakeRevision)) return;
      if (!startup && current.tasks.some((item) => now - item.updatedAt < 60000)) return;
      yield* dispatchReadyTasksLocked(deps, threadId);
      const after = yield* getTeam(deps, threadId);
      if (after.tasks.some((job) => job.status === "review")) {
        yield* wake(deps, after, "The workgroup has pending reviews.");
        yield* store.change(threadId, (latest) => ({
          ...latest,
          lastWakeRevision: latest.revision + 1,
          lastWakeAt: now,
        }));
      }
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
