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

import * as CompanionMemory from "../companion/Memory.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as RemoteDelegation from "../peer/RemoteDelegation.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  dispatchReadyTasksLocked,
  progressWorkgroupLocked,
  type AutoDispatchDeps,
} from "./autoDispatch.ts";
import { configure, configureLocked, manageMembers } from "./bootstrap.ts";
import {
  actOnTask,
  control,
  mentionMember,
  resolveConflictAction,
  send,
  steerTask,
  type Runtime,
} from "./controls.ts";
import { dispatchedJob } from "./dispatch.ts";
import * as Git from "./git.ts";
import {
  accept,
  finish,
  getTeam,
  observeTask,
  patchTask,
  queueAgain,
  undoRound,
} from "./lifecycle.ts";
import {
  addActivity,
  applyBanter,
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

type Deps = AutoDispatchDeps;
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
      case "members":
        return yield* manageMembers(deps, action);
      case "mention":
        return yield* deps.store.withLock(action.threadId, mentionMember(deps, action));
      case "undo_round":
        return yield* deps.store.withLock(action.threadId, undoRound(deps, action.threadId));
      case "resolve_conflict":
        return yield* deps.store.withLock(
          action.threadId,
          Effect.gen(function* () {
            const updated = yield* resolveConflictAction(deps, action);
            if (action.resolution !== "lead_resolve") {
              yield* progressWorkgroupLocked(deps, action.threadId);
              return yield* getTeam(deps, action.threadId);
            }
            return updated;
          }),
        );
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
        if (team.enabled && (!previous?.enabled || team.concurrency > previous.concurrency)) {
          yield* deps.store.withLock(
            action.threadId,
            dispatchReadyTasksLocked(deps, action.threadId),
          );
          return yield* getTeam(deps, action.threadId);
        }
        return team;
      }
      case "pause":
      case "resume":
      case "stop": {
        const controlType = action.type;
        return yield* deps.store.withLock(
          action.threadId,
          Effect.gen(function* () {
            const updated = yield* control(deps, action.threadId, controlType);
            if (controlType === "resume") {
              yield* dispatchReadyTasksLocked(deps, action.threadId);
              return yield* getTeam(deps, action.threadId);
            }
            return updated;
          }),
        );
      }
      case "deliver":
      case "keep":
        return yield* deps.store.withLock(
          action.threadId,
          finish(deps, action.threadId, "", action.type === "deliver"),
        );
      case "task":
        return yield* deps.store.withLock(
          action.threadId,
          Effect.gen(function* () {
            const updated = yield* actOnTask(deps, action);
            if (["resume", "retry", "reassign", "skip", "review"].includes(action.action)) {
              yield* progressWorkgroupLocked(deps, action.threadId);
              return yield* getTeam(deps, action.threadId);
            }
            return updated;
          }),
        );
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
      input.action !== "message" &&
      input.action !== "banter"
    )
      return yield* new AgentTeamError({ reason: "permission" });
    const now = yield* Clock.currentTimeMillis;
    if (input.action === "progress") {
      const team = yield* deps.store.change(id, (current) =>
        decided(applyProgress(current, caller, input, now)),
      );
      return toolResult(team, caller);
    }
    if (input.action === "banter") {
      const team = yield* deps.store.change(id, (current) =>
        decided(applyBanter(current, caller, input, now)),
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
            const isLead = caller === id;
            const from = isLead
              ? undefined
              : team.tasks.find((job) => job.childThreadId === caller);
            if (
              (!isLead && (!from || !occupying(from))) ||
              !["ready", "running", "draining"].includes(team.status)
            )
              return yield* new AgentTeamError({ reason: "permission" });
            const text = input.text.trim();
            if (!text || (from && input.taskId === from.id))
              return yield* new AgentTeamError({ reason: "invalid" });
            if (isLead) {
              if (!input.taskId) return yield* new AgentTeamError({ reason: "invalid" });
              const recipient = team.tasks.find((job) => job.id === input.taskId);
              if (!recipient || !occupying(recipient))
                return yield* new AgentTeamError({ reason: "missing" });
              const note = "[Workgroup lead] " + text;
              yield* steerTask(deps, team, recipient, note, false);
              const saved = yield* deps.store.change(id, (current) =>
                addActivity(current, "lead", text, now, {
                  toTaskId: input.taskId,
                  kind: "handoff",
                }),
              );
              return toolResult(saved, caller);
            }
            const safeFromId = from!.id.replace(/["\s]+/gu, " ");
            if (input.taskId === undefined) {
              if (!deps.threads) return yield* new AgentTeamError({ reason: "unavailable" });
              const leadNote =
                '[Workgroup] Message from teammate "' +
                safeFromId +
                '" (answer them directly via agent_team action "message" with taskId="' +
                safeFromId +
                '" without bothering the user unless truly required): ' +
                text;
              yield* send(deps, id, leadNote);
            } else {
              const recipient = team.tasks.find((job) => job.id === input.taskId);
              if (!recipient || !occupying(recipient))
                return yield* new AgentTeamError({ reason: "missing" });
              const peerNote = '[Workgroup] Technical note from task "' + safeFromId + '": ' + text;
              yield* steerTask(deps, team, recipient, peerNote, false);
            }
            const saved = yield* deps.store.change(id, (current) =>
              addActivity(current, from!.id, text, now, {
                toTaskId: input.taskId,
                kind: "handoff",
                ...(from!.memberId ? { memberId: from!.memberId } : {}),
                ...(from!.companionId ? { companionId: from!.companionId } : {}),
              }),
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
                  ...(team.members ? { members: team.members } : {}),
                },
                true,
              );
            }
            yield* deps.store.change(id, (current) =>
              decided(applyPlan(current, caller, input, now)),
            );
            // Automatically dispatch ready work right after planning — no manual delegate_task loop!
            const autoDispatched = yield* dispatchReadyTasksLocked(deps, id);
            const latest = yield* getTeam(deps, id);
            return {
              ...toolResult(latest, caller, autoDispatched),
              available: availableSlots(yield* deps.store.read, latest, now),
            };
          }
          case "resolve": {
            const targetConflict = (team.conflicts ?? []).find(
              (item) =>
                !item.resolved &&
                (input.conflictId ? item.id === input.conflictId : item.taskId === input.taskId),
            );
            yield* deps.store.change(id, (current) => {
              const conflicts = (current.conflicts ?? []).map((item) => {
                if (targetConflict && item.id !== targetConflict.id) return item;
                if (!targetConflict && input.taskId && item.taskId !== input.taskId) return item;
                return input.resolution === "resolved"
                  ? { ...item, resolved: true, leadAttempted: true }
                  : {
                      ...item,
                      leadAttempted: true,
                      ...(input.summary ? { summary: input.summary } : {}),
                    };
              });
              const status = input.resolution === "escalate" ? ("blocked" as const) : "running";
              const next: Team = {
                ...current,
                status,
                conflicts,
                ...(input.summary ? { message: input.summary } : {}),
              };
              return addActivity(
                next,
                targetConflict?.taskId ?? input.taskId ?? "lead",
                input.summary ??
                  (input.resolution === "resolved"
                    ? "Lead resolved the conflict."
                    : "Escalated conflict to user for decision."),
                now,
                { kind: input.resolution === "resolved" ? "delivery" : "conflict" },
              );
            });
            if (input.resolution === "resolved") {
              yield* progressWorkgroupLocked(deps, id);
            }
            return toolResult(yield* getTeam(deps, id), caller);
          }
          case "accept": {
            const task = team.tasks.find((job) => job.id === input.taskId);
            if (planMode && task?.deliverySha !== task?.baseSha)
              return yield* new AgentTeamError({ reason: "permission" });
            const accepted = yield* accept(deps, id, input);
            yield* deps.store
              .change(id, (current) => ({
                ...current,
                conflicts: (current.conflicts ?? []).map((item) =>
                  item.taskId === input.taskId && !item.resolved
                    ? { ...item, resolved: true, leadAttempted: true }
                    : item,
                ),
              }))
              .pipe(Effect.ignore);
            yield* progressWorkgroupLocked(deps, id);
            return toolResult(
              yield* getTeam(deps, id).pipe(Effect.orElseSucceed(() => accepted)),
              caller,
            );
          }
          case "revise": {
            yield* patchTask(deps, id, input.taskId, (job, time) =>
              job.status === "review" || job.status === "blocked"
                ? queueAgain(job, time, input.text)
                : undefined,
            );
            yield* deps.store
              .change(id, (current) => ({
                ...current,
                status: current.status === "blocked" ? "running" : current.status,
                conflicts: (current.conflicts ?? []).map((item) =>
                  item.taskId === input.taskId && !item.resolved
                    ? { ...item, resolved: true, leadAttempted: true }
                    : item,
                ),
              }))
              .pipe(Effect.ignore);
            yield* dispatchReadyTasksLocked(deps, id);
            return toolResult(yield* getTeam(deps, id), caller);
          }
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
    const threadLaunch = yield* Effect.serviceOption(ThreadLaunchService.ThreadLaunchService);
    const companionMemory = yield* Effect.serviceOption(CompanionMemory.Memory);
    const serverSettings = yield* Effect.serviceOption(ServerSettings.ServerSettingsService);
    return make({
      store,
      git,
      threads,
      adapters,
      ...(Option.isSome(threadLaunch) ? { threadLaunch: threadLaunch.value } : {}),
      ...(Option.isSome(companionMemory) ? { companionMemory: companionMemory.value } : {}),
      ...(Option.isSome(serverSettings) ? { serverSettings: serverSettings.value } : {}),
      steerRemote: remote.steerTeamTask,
      source: (threadId) => sourceOf(threads, projects, threadId),
    });
  }),
);
