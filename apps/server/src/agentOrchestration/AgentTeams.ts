import {
  AgentTeamError,
  type AgentTeamAction,
  type AgentTeamState,
  type ThreadId,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as Git from "./git.ts";
import * as TeamStore from "./TeamStore.ts";
import { occupying, type Job, type Team } from "./team.ts";

export class AgentTeams extends Context.Service<
  AgentTeams,
  {
    readonly subscribe: (
      threadId: ThreadId | null,
    ) => Stream.Stream<AgentTeamState, AgentTeamError>;
    readonly act: (action: AgentTeamAction) => Effect.Effect<AgentTeamState, AgentTeamError>;
  }
>()("t3/agentOrchestration/AgentTeams") {}

const unavailable = (): AgentTeamError => new AgentTeamError({ reason: "unavailable" });
const invalid = (): AgentTeamError => new AgentTeamError({ reason: "invalid" });
const missing = (): AgentTeamError => new AgentTeamError({ reason: "missing" });

const gitFailure = (cause: Git.AgentOrchestrationGitError): AgentTeamError => {
  switch (cause.reason) {
    case "dirty":
      return new AgentTeamError({ reason: "dirty", cause });
    case "not-repository":
      return new AgentTeamError({ reason: "not_git", cause });
    case "stale":
      return new AgentTeamError({ reason: "conflict", cause });
    default:
      return new AgentTeamError({ reason: "invalid", cause });
  }
};

const inFlight = (task: Job): boolean =>
  occupying(task) || task.status === "review" || task.status === "merging";

const TITLE_MAX = 60;

const branchTitle = (goal: string, threadId: ThreadId): string => {
  const cleaned = goal
    .replace(/[^\p{L}\p{N} _-]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, TITLE_MAX)
    .trim();
  return cleaned.length > 0 ? cleaned : `team-${threadId.slice(0, 8)}`;
};

interface Deps {
  readonly store: TeamStore.TeamStore["Service"];
  readonly git: Git.AgentOrchestrationGit["Service"];
  /** Where the thread works before orchestration moves it into an integration worktree. */
  readonly source: (threadId: ThreadId) => Effect.Effect<{ readonly cwd: string }, AgentTeamError>;
}

const sourceOf = Effect.fn("AgentTeams.sourceOf")(function* (
  threads: ThreadManagementService.ThreadManagementServiceShape,
  projects: ProjectService.ProjectService["Service"],
  threadId: ThreadId,
) {
  const shell = yield* threads.getThreadShell(threadId).pipe(Effect.orElseSucceed(() => null));
  if (shell === null) return yield* missing();
  const project = shell.worktreePath
    ? undefined
    : Option.getOrUndefined(
        yield* projects.getById(shell.projectId).pipe(Effect.orElseSucceed(() => Option.none())),
      );
  const cwd = shell.worktreePath ?? project?.workspaceRoot;
  if (cwd === undefined) return yield* missing();
  return { cwd };
});

const patchTask = Effect.fn("AgentTeams.patchTask")(function* (
  deps: Deps,
  threadId: ThreadId,
  taskId: string,
  patch: (job: Job, now: number) => Job | undefined,
) {
  const now = yield* Clock.currentTimeMillis;
  return yield* deps.store.change(threadId, (team) => {
    const index = team.tasks.findIndex((job) => job.id === taskId);
    const current = team.tasks[index];
    if (index < 0 || current === undefined) return missing();
    const updated = patch(current, now);
    if (updated === undefined) return unavailable();
    return { ...team, tasks: team.tasks.with(index, updated) };
  });
});

type TaskAction = Extract<AgentTeamAction, { readonly type: "task" }>;

const actOnTask = (deps: Deps, action: TaskAction) => {
  switch (action.action) {
    case "skip":
      return patchTask(deps, action.threadId, action.taskId, (job, now) => ({
        ...job,
        status: "skipped",
        updatedAt: now,
      }));
    case "priority":
      return patchTask(deps, action.threadId, action.taskId, (job, now) => ({
        ...job,
        priority: action.priority ?? job.priority,
        updatedAt: now,
      }));
    case "reassign":
      return patchTask(deps, action.threadId, action.taskId, (job, now) => ({
        ...job,
        companionId: action.companionId === undefined ? job.companionId : action.companionId,
        model: action.model === undefined ? job.model : action.model,
        updatedAt: now,
      }));
    case "message":
      return patchTask(deps, action.threadId, action.taskId, (job, now) => ({
        ...job,
        progress:
          action.text === undefined || action.text.length === 0
            ? job.progress
            : `${job.progress}\n${action.text}`.trim(),
        updatedAt: now,
      }));
    default:
      return patchTask(deps, action.threadId, action.taskId, () => undefined);
  }
};

const setStatus =
  (status: Team["status"]) =>
  (team: Team): Team | AgentTeamError =>
    team.enabled ? { ...team, status } : invalid();

type ConfigureAction = Extract<AgentTeamAction, { readonly type: "configure" }>;

const configure = Effect.fn("AgentTeams.configure")(function* (
  deps: Deps,
  action: ConfigureAction,
) {
  if (!action.enabled) {
    return yield* deps.store.change(action.threadId, (team) => ({
      ...team,
      enabled: false,
      status: team.tasks.some(inFlight) ? "draining" : "off",
      concurrency: action.concurrency ?? team.concurrency,
      preset: action.preset === undefined ? team.preset : action.preset,
    }));
  }
  const ledger = yield* deps.store.read;
  const current = ledger.teams.find((team) => team.threadId === action.threadId);
  if (current?.enabled === true && current.integration !== undefined) {
    return yield* deps.store.change(action.threadId, (team) => ({
      ...team,
      status: team.status === "off" ? "ready" : team.status,
      concurrency: action.concurrency ?? team.concurrency,
      preset: action.preset === undefined ? team.preset : action.preset,
    }));
  }
  const source = yield* deps.source(action.threadId);
  const state = yield* deps.git.inspect(source.cwd).pipe(Effect.mapError(gitFailure));
  if (!state.isRepo) return yield* new AgentTeamError({ reason: "not_git" });
  // The baseline has to exist before `change`, whose decide step is pure.
  const integration = yield* deps.git
    .createIntegration({
      cwd: source.cwd,
      id: action.threadId,
      title: branchTitle(current?.goal ?? "", action.threadId),
      ...(action.includeChanges === undefined ? {} : { includeChanges: action.includeChanges }),
      ...(state.headSha === null ? {} : { expectedHeadSha: state.headSha }),
    })
    .pipe(Effect.mapError(gitFailure));
  const startedAt = yield* Clock.currentTimeMillis;
  return yield* deps.store.change(action.threadId, (team) => ({
    ...team,
    enabled: true,
    status: "ready",
    startedAt,
    concurrency: action.concurrency ?? ledger.settings.concurrency,
    preset: action.preset === undefined ? team.preset : action.preset,
    ...(action.includeChanges === undefined ? {} : { includeChanges: action.includeChanges }),
    integration,
    branch: integration.branch,
    worktreePath: integration.cwd,
    sourceBranch: integration.sourceBranch,
    message: "",
  }));
});

export const make = (deps: Deps) => {
  const act = Effect.fn("AgentTeams.act")(function* (action: AgentTeamAction) {
    switch (action.type) {
      case "settings":
        // Global settings have no thread; the store answers with the settings-only snapshot.
        return yield* deps.store.configure(action.settings);
      case "configure":
        return yield* configure(deps, action);
      case "pause":
        return yield* deps.store.change(action.threadId, setStatus("paused"));
      case "resume":
        return yield* deps.store.change(action.threadId, setStatus("running"));
      case "stop":
        return yield* deps.store.change(action.threadId, setStatus("stopped"));
      case "keep":
        return yield* deps.store.change(action.threadId, (team) =>
          team.enabled ? { ...team, status: "completed" } : invalid(),
        );
      case "task":
        return yield* actOnTask(deps, action);
      default:
        return yield* unavailable();
    }
  });
  return AgentTeams.of({
    subscribe: (threadId) => deps.store.subscribe(threadId),
    act,
  });
};

export const layer = Layer.effect(
  AgentTeams,
  Effect.gen(function* () {
    const store = yield* TeamStore.TeamStore;
    const git = yield* Git.AgentOrchestrationGit;
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const projects = yield* ProjectService.ProjectService;
    return make({
      store,
      git,
      source: (threadId) => sourceOf(threads, projects, threadId),
    });
  }),
);
