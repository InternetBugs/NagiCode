import {
  AgentTeamError,
  type AgentTeamAction,
  type AgentTeamBootstrap,
  type ThreadId,
} from "@t3tools/contracts";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { gitFailure, type Services } from "./lifecycle.ts";
import { initialTeam, occupying, type Team } from "./team.ts";

export type ConfigureAction = Extract<AgentTeamAction, { readonly type: "configure" }>;
export interface Workspace extends Services {
  readonly source: (
    id: ThreadId,
  ) => Effect.Effect<{ readonly cwd: string; readonly title?: string }, AgentTeamError>;
}

export const preflight = Effect.fn("AgentTeams.preflight")(function* (
  deps: Services,
  cwd: string,
  options: Pick<AgentTeamBootstrap, "preset" | "includeChanges">,
) {
  const { settings } = yield* deps.store.read;
  if (options.preset !== null && !settings.presets.some((item) => item.name === options.preset))
    return yield* new AgentTeamError({ reason: "invalid" });
  const state = yield* deps.git.inspect(cwd).pipe(Effect.mapError(gitFailure));
  if (!state.isRepo || !state.headSha) return yield* new AgentTeamError({ reason: "not_git" });
  if (options.includeChanges === undefined && state.dirtyPaths.length)
    return yield* new AgentTeamError({ reason: "dirty" });
  return state.headSha;
});

const toggle = (team: Team, action: ConfigureAction): Team => {
  const draining = team.tasks.some(
    (job) => occupying(job) || job.status === "review" || job.status === "merging",
  );
  const resumed =
    team.status === "off" || team.status === "draining"
      ? team.tasks.length
        ? "running"
        : "ready"
      : team.status;
  return {
    ...team,
    enabled: action.enabled,
    status: action.enabled
      ? resumed
      : draining
        ? "draining"
        : team.status === "completed" || team.status === "stopped"
          ? team.status
          : "off",
    concurrency: action.concurrency ?? team.concurrency,
    preset: action.preset === undefined ? team.preset : action.preset,
  };
};

export const configureLocked = Effect.fn("AgentTeams.configure")(function* (
  deps: Workspace,
  action: ConfigureAction,
  newGoal = false,
) {
  const id = action.threadId;
  const ledger = yield* deps.store.read;
  const current = ledger.teams.find((item) => item.threadId === id);
  if (!action.enabled)
    return yield* deps.store.change(id, (team) => (team.enabled ? toggle(team, action) : team));
  if (ledger.teams.some((team) => team.tasks.some((job) => job.childThreadId === id)))
    return yield* new AgentTeamError({ reason: "permission" });
  const source = yield* deps.source(id);
  const preset = action.preset === undefined ? (current?.preset ?? null) : action.preset;
  if (preset !== null && !ledger.settings.presets.some((entry) => entry.name === preset))
    return yield* new AgentTeamError({ reason: "invalid" });
  if (
    !newGoal &&
    current?.integration &&
    (current.enabled || (!["completed", "stopped"].includes(current.status) && !current.delivered))
  ) {
    return yield* deps.store.change(id, (team) => toggle(team, action));
  }
  const head = yield* preflight(deps, source.cwd, {
    preset,
    ...(action.includeChanges === undefined ? {} : { includeChanges: action.includeChanges }),
  });
  const startedAt = yield* Clock.currentTimeMillis;
  const integration = yield* deps.git
    .createIntegration({
      cwd: source.cwd,
      id: yield* randomUuidV4,
      title: source.title ?? "team",
      ...(action.includeChanges === undefined ? {} : { includeChanges: action.includeChanges }),
      expectedHeadSha: head,
    })
    .pipe(Effect.mapError(gitFailure));
  return yield* deps.store.change(id, (_team, latest) => ({
    ...initialTeam(id, latest.settings),
    enabled: true,
    status: "ready",
    startedAt,
    concurrency:
      action.concurrency ??
      latest.settings.presets.find((entry) => entry.name === preset)?.concurrency ??
      latest.settings.concurrency,
    preset,
    ...(action.includeChanges === undefined ? {} : { includeChanges: action.includeChanges }),
    integration,
    integrationHead: integration.baseSha,
    branch: integration.branch,
    worktreePath: integration.cwd,
    sourceBranch: integration.sourceBranch,
  }));
});

export const configure = (deps: Workspace, action: ConfigureAction) =>
  deps.store.withLock(action.threadId, configureLocked(deps, action));
