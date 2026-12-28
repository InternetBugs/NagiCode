import {
  AgentTeamError,
  CommandId,
  isDelegatedAppThread,
  NodeId,
  type AgentTeamAction,
  type AgentTeamState,
  type AgentTeamToolInput,
  type AgentTeamToolResult,
  type ThreadId,
} from "@t3tools/contracts";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as Stream from "effect/Stream";

import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as RemoteDelegation from "../peer/RemoteDelegation.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { configure, configureLocked, type Workspace } from "./bootstrap.ts";
import { actOnTask, control, send, steerTask, wake, type Runtime } from "./controls.ts";
import { dispatchedJob } from "./dispatch.ts";
import * as Git from "./git.ts";
import { accept, finish, getTeam, observeTask, patchTask, queueAgain } from "./lifecycle.ts";
import {
  addActivity,
  applyPlan,
  applyProgress,
  decided,
  locateTeam,
  OFF_MESSAGE,
  toolResult,
} from "./plan.ts";
import * as TeamStore from "./TeamStore.ts";
import { availableSlots, leadModel, occupying, type Team } from "./team.ts";

export class AgentTeams extends Context.Service<
  AgentTeams,
  {
    readonly subscribe: (
      threadId: ThreadId | null,
    ) => Stream.Stream<AgentTeamState, AgentTeamError>;
    readonly act: (action: AgentTeamAction) => Effect.Effect<AgentTeamState, AgentTeamError>;
    readonly manage: (
      caller: ThreadId,
      input: AgentTeamToolInput,
      planMode: boolean,
    ) => Effect.Effect<AgentTeamToolResult, AgentTeamError>;
  }
>()("t3/agentOrchestration/AgentTeams") {}

type Deps = Workspace & Runtime;
const isTeamError = Schema.is(AgentTeamError);

const sourceOf = Effect.fn("AgentTeams.sourceOf")(function* (
  threads: ThreadManagementService.ThreadManagementServiceShape,
  projects: ProjectService.ProjectService["Service"],
  threadId: ThreadId,
) {
  const shell = yield* threads.getThreadShell(threadId).pipe(Effect.orElseSucceed(() => null));
  if (!shell || shell.deletedAt) return yield* new AgentTeamError({ reason: "missing" });
  if (isDelegatedAppThread(shell)) return yield* new AgentTeamError({ reason: "permission" });
  if (shell.worktreePath)
    return { cwd: shell.worktreePath, title: shell.title, instanceId: shell.providerInstanceId };
  const project = yield* projects
    .getById(shell.projectId)
    .pipe(Effect.orElseSucceed(() => Option.none()));
  if (Option.isNone(project)) return yield* new AgentTeamError({ reason: "missing" });
  return {
    cwd: project.value.workspaceRoot,
    title: shell.title,
    instanceId: shell.providerInstanceId,
  };
});

// Completion can arrive before the delegate call records its child id.
export const reconcile = Effect.fn("AgentTeams.reconcile")(function* (deps: Runtime, team: Team) {
  const ids = team.tasks.flatMap((job) => {
    const id = job.delegateId ?? job.expectedDelegateId;
    return occupying(job) && id ? [NodeId.make(id)] : [];
  });
  if (!deps.threads || !ids.length) return team;
  const records = yield* deps.threads
    .getThreadRecords(team.threadId, ["subagents"], { subagentIds: ids })
    .pipe(Effect.mapError((cause) => new AgentTeamError({ reason: "unavailable", cause })));
  for (const task of records.subagents) {
    const pending = team.tasks.find(
      (job) => job.status === "starting" && !job.delegateId && job.expectedDelegateId === task.id,
    );
    const model = task.modelSelection;
    if (pending && model && task.origin === "app_owned") {
      yield* patchTask(deps, team.threadId, pending.id, (current, now) =>
        current.status === "starting" && current.expectedDelegateId === task.id
          ? dispatchedJob(
              current,
              {
                type: "dispatched",
                childThreadId: task.childThreadId,
                remoteChild: task.remoteChild,
                delegateId: task.id,
                model,
                companionId: current.companionId,
              },
              now,
            )
          : current,
      );
    }
    yield* observeTask(deps, task);
  }
  return yield* getTeam(deps, team.threadId);
});

export const make = (deps: Deps) => {
  const act = Effect.fn("AgentTeams.act")(function* (action: AgentTeamAction) {
    switch (action.type) {
      case "settings":
        return yield* deps.store.configure(action.settings);
      case "configure": {
        const previous = (yield* deps.store.read).teams.find(
          (item) => item.threadId === action.threadId,
        );
        const team = yield* configure(deps, action);
        const model = leadModel(team.settings, team.preset);
        if (
          deps.threads &&
          team.enabled &&
          model &&
          (!previous?.enabled || previous.preset !== team.preset)
        ) {
          const shell = yield* deps.threads
            .getThreadShell(action.threadId)
            .pipe(Effect.mapError((cause) => new AgentTeamError({ reason: "unavailable", cause })));
          if (shell && !shell.activeRunId) {
            yield* deps.threads
              .dispatch({
                type: "thread.model-selection.set",
                commandId: CommandId.make("team-model:" + (yield* randomUuidV4)),
                threadId: action.threadId,
                modelSelection: model,
              })
              .pipe(
                Effect.mapError((cause) => new AgentTeamError({ reason: "unavailable", cause })),
              );
          }
        }
        if (previous && (!previous.enabled || team.concurrency > previous.concurrency))
          yield* wake(deps, team, "Dispatch slots are available.");
        return team;
      }
      case "pause":
      case "resume":
      case "stop":
        return yield* deps.store.withLock(
          action.threadId,
          control(deps, action.threadId, action.type),
        );
      case "deliver":
      case "keep":
        return yield* deps.store.withLock(
          action.threadId,
          finish(deps, action.threadId, "", action.type === "deliver"),
        );
      case "task":
        return yield* deps.store.withLock(action.threadId, actOnTask(deps, action));
    }
  });

  const manage = Effect.fn("AgentTeams.manage")(function* (
    caller: ThreadId,
    input: AgentTeamToolInput,
    planMode: boolean,
  ) {
    const located = locateTeam(yield* deps.store.read, caller);
    if (!located || (!located.team.enabled && located.team.status !== "draining"))
      return yield* new AgentTeamError({ reason: "blocked", cause: OFF_MESSAGE });
    const id = located.team.threadId;
    if (
      located.task &&
      input.action !== "progress" &&
      input.action !== "status" &&
      input.action !== "message"
    )
      return yield* new AgentTeamError({ reason: "permission" });
    const now = yield* Clock.currentTimeMillis;
    if (input.action === "progress") {
      const team = yield* deps.store.change(id, (current) =>
        decided(applyProgress(current, caller, input, now)),
      );
      return toolResult(team, caller);
    }
    return yield* deps.store.withLock(
      id,
      Effect.gen(function* () {
        const team = yield* reconcile(deps, yield* getTeam(deps, id));
        const ledger = yield* deps.store.read;
        switch (input.action) {
          case "status":
            return {
              ...toolResult(team, caller),
              available: located.task ? 0 : availableSlots(ledger, team, now),
            };
          case "message": {
            const from = team.tasks.find((job) => job.childThreadId === caller);
            if (!from || !occupying(from) || !["running", "draining"].includes(team.status))
              return yield* new AgentTeamError({ reason: "permission" });
            const text = input.text.trim();
            if (!text || input.taskId === from.id)
              return yield* new AgentTeamError({ reason: "invalid" });
            const note =
              '[Agent team] Technical note from task "' +
              from.id.replace(/["\s]+/gu, " ") +
              '": ' +
              text;
            if (input.taskId === undefined) {
              if (!deps.threads) return yield* new AgentTeamError({ reason: "unavailable" });
              yield* send(deps, id, note);
            } else {
              const recipient = team.tasks.find((job) => job.id === input.taskId);
              if (!recipient || !occupying(recipient))
                return yield* new AgentTeamError({ reason: "missing" });
              yield* steerTask(deps, team, recipient, note, false);
            }
            const saved = yield* deps.store.change(id, (current) =>
              addActivity(current, from.id, text, now, input.taskId),
            );
            return toolResult(saved, caller);
          }
          case "plan": {
            if (team.status === "completed") {
              if (input.goal === team.goal) return toolResult(team);
              const checked = decided(
                applyPlan({ ...team, status: "ready", tasks: [] }, caller, input, now),
              );
              if (isTeamError(checked)) return yield* checked;
              yield* configureLocked(
                deps,
                {
                  type: "configure",
                  threadId: id,
                  enabled: true,
                  preset: team.preset,
                  concurrency: team.concurrency,
                },
                true,
              );
            }
            const planned = yield* deps.store.change(id, (current) =>
              decided(applyPlan(current, caller, input, now)),
            );
            return {
              ...toolResult(planned),
              available: availableSlots(yield* deps.store.read, planned, now),
            };
          }
          case "accept": {
            const task = team.tasks.find((job) => job.id === input.taskId);
            if (planMode && task?.deliverySha !== task?.baseSha)
              return yield* new AgentTeamError({ reason: "permission" });
            return toolResult(yield* accept(deps, id, input));
          }
          case "revise":
            return toolResult(
              yield* patchTask(deps, id, input.taskId, (job, time) =>
                job.status === "review" ? queueAgain(job, time, input.text) : undefined,
              ),
            );
          case "finish":
            return toolResult(yield* finish(deps, id, input.text, false));
        }
      }),
    );
  });

  return AgentTeams.of({ subscribe: (threadId) => deps.store.subscribe(threadId), act, manage });
};

export const layer = Layer.effect(
  AgentTeams,
  Effect.gen(function* () {
    const store = yield* TeamStore.TeamStore;
    const git = yield* Git.AgentOrchestrationGit;
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const projects = yield* ProjectService.ProjectService;
    const remote = yield* RemoteDelegation.RemoteDelegation;
    const adapters = yield* ProviderAdapterRegistry.ProviderAdapterRegistryV2;
    return make({
      store,
      git,
      threads,
      adapters,
      steerRemote: remote.steerTeamTask,
      source: (threadId) => sourceOf(threads, projects, threadId),
    });
  }),
);
