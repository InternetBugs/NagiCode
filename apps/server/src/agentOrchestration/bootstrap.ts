import {
  AgentTeamError,
  companionRoster,
  type AgentTeamAction,
  type AgentTeamBootstrap,
  type AgentTeamMember,
  type AgentTeamRole,
  type ProviderInstanceId,
  type ServerSettings,
  type ThreadId,
} from "@t3tools/contracts";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as CompanionMemory from "../companion/Memory.ts";
import type { ProviderAdapterRegistryV2Shape } from "../orchestration-v2/ProviderAdapterRegistry.ts";
import type * as ServerSettingsService from "../serverSettings.ts";
import { gitFailure, type Services } from "./lifecycle.ts";
import { addActivity } from "./plan.ts";
import {
  initialTeam,
  isWriteJob,
  leadModel,
  needsWorktreeIsolation,
  occupying,
  type Team,
} from "./team.ts";

export type ConfigureAction = Extract<AgentTeamAction, { readonly type: "configure" }>;
export type MembersAction = Extract<AgentTeamAction, { readonly type: "members" }>;

export interface Workspace extends Services {
  readonly adapters?: ProviderAdapterRegistryV2Shape;
  readonly companionMemory?: CompanionMemory.Memory["Service"];
  readonly serverSettings?: ServerSettingsService.ServerSettingsService["Service"];
  readonly source: (
    id: ThreadId,
  ) => Effect.Effect<
    { readonly cwd: string; readonly title?: string; readonly instanceId?: ProviderInstanceId },
    AgentTeamError
  >;
}

export const assertCoordinator = Effect.fn("AgentTeams.assertCoordinator")(function* (
  adapters: ProviderAdapterRegistryV2Shape | undefined,
  instanceId: ProviderInstanceId,
) {
  if (!adapters) return yield* new AgentTeamError({ reason: "unavailable" });
  const adapter = yield* adapters
    .get(instanceId)
    .pipe(Effect.mapError((cause) => new AgentTeamError({ reason: "unavailable", cause })));
  if (adapter.supportsBuiltinMcp !== true)
    return yield* new AgentTeamError({ reason: "unsupported_provider" });
});

/** Validates the selected preset without blocking on non-Git or dirty working trees. */
export const preflight = Effect.fn("AgentTeams.preflight")(function* (
  deps: Services,
  _cwd: string,
  options: Pick<AgentTeamBootstrap, "preset" | "includeChanges">,
) {
  const { settings } = yield* deps.store.read;
  if (options.preset !== null && !settings.presets.some((item) => item.name === options.preset))
    return yield* new AgentTeamError({ reason: "invalid" });
  return null;
});

function inferRole(label: string | undefined): AgentTeamRole {
  const value = (label ?? "").toLowerCase();
  if (value.includes("review")) return "review";
  if (value.includes("test") || value.includes("qa")) return "test";
  if (value.includes("research") || value.includes("explore") || value.includes("doc"))
    return "research";
  if (value.includes("design") || value.includes("ui") || value.includes("ux")) return "design";
  if (value.includes("general")) return "general";
  return "implementation";
}

function membersFromPreset(
  preset: Team["settings"]["presets"][number],
  settings: ServerSettings | undefined,
): AgentTeamMember[] {
  const roster = settings ? companionRoster(settings) : new Map();
  return preset.members.map((memberId) => {
    const companion = roster.get(memberId);
    const roleLabel = preset.roles[memberId];
    const role = inferRole(roleLabel);
    const model = preset.models[role] ?? null;
    if (companion) {
      return {
        id: memberId,
        kind: "companion",
        name: companion.name,
        role,
        ...(roleLabel ? { specialty: roleLabel } : {}),
        model,
        companionId: memberId,
      };
    }
    return {
      id: memberId,
      kind: "role",
      name: roleLabel?.trim() || memberId,
      role,
      ...(roleLabel ? { specialty: roleLabel } : {}),
      model,
      companionId: null,
    };
  });
}

const syncCompanionMember = Effect.fn("AgentTeams.syncCompanionMember")(function* (
  deps: Workspace,
  threadId: ThreadId,
  companionId: string,
  action: "invite" | "remove",
) {
  if (!deps.companionMemory) return;
  yield* deps.companionMemory
    .team({ type: "members", threadId, action, companionId })
    .pipe(Effect.ignore);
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
    ...(action.members === undefined ? {} : { members: action.members }),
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
  const presetName = action.preset === undefined ? (current?.preset ?? null) : action.preset;
  const preset =
    presetName === null
      ? undefined
      : ledger.settings.presets.find((entry) => entry.name === presetName);
  if (presetName !== null && !preset) return yield* new AgentTeamError({ reason: "invalid" });
  if (source.instanceId) {
    const preference =
      !current?.enabled || current.preset !== presetName
        ? leadModel(ledger.settings, presetName)
        : undefined;
    yield* assertCoordinator(deps.adapters, preference?.instanceId ?? source.instanceId);
  }
  const serverSettings = deps.serverSettings
    ? yield* deps.serverSettings.getSettings.pipe(Effect.orElseSucceed(() => undefined))
    : undefined;
  const resolvedMembers =
    action.members ??
    (preset ? membersFromPreset(preset, serverSettings) : undefined) ??
    current?.members ??
    [];
  if (
    !newGoal &&
    current &&
    (current.enabled || (!["completed", "stopped"].includes(current.status) && !current.delivered))
  ) {
    const updated = yield* deps.store.change(id, (team) =>
      toggle(team, { ...action, members: resolvedMembers }),
    );
    for (const member of resolvedMembers) {
      if (member.companionId) yield* syncCompanionMember(deps, id, member.companionId, "invite");
    }
    return updated;
  }
  const startedAt = yield* Clock.currentTimeMillis;
  const saved = yield* deps.store.change(id, (_team, latest) => ({
    ...initialTeam(id, latest.settings),
    enabled: true,
    status: "ready",
    startedAt,
    concurrency: action.concurrency ?? preset?.concurrency ?? latest.settings.concurrency,
    preset: presetName,
    members: resolvedMembers,
    isolationMode: "none",
    baselineSnapshotRef: null,
    roundSummary: null,
    conflicts: [],
    ...(action.includeChanges === undefined ? {} : { includeChanges: action.includeChanges }),
    baselineSourceCwd: source.cwd,
  }));
  for (const member of resolvedMembers) {
    if (member.companionId) yield* syncCompanionMember(deps, id, member.companionId, "invite");
  }
  return saved;
});

/** Captures a hidden baseline snapshot for Undo Round and creates a worktree only when 2+ write tasks run in Git. */
export const ensureIsolation = Effect.fn("AgentTeams.ensureIsolation")(function* (
  deps: Workspace,
  threadId: ThreadId,
) {
  const ledger = yield* deps.store.read;
  const team = ledger.teams.find((item) => item.threadId === threadId);
  if (!team || !team.enabled) return team;
  const hasWrites = team.tasks.some((task) => isWriteJob(task));
  if (!hasWrites) return team;
  const source = yield* deps.source(threadId);
  const inspected = yield* deps.git
    .inspect(source.cwd)
    .pipe(
      Effect.orElseSucceed(() => ({ isRepo: false, headSha: null, branch: null, dirtyPaths: [] })),
    );
  if (!inspected.isRepo || !inspected.headSha) {
    // Plain non-Git folder: stay in shared mode without errors.
    return team;
  }

  let baselineRef = team.baselineSnapshotRef ?? null;
  let baselineCwd = team.baselineSourceCwd ?? source.cwd;
  if (!baselineRef) {
    const captured = yield* deps.git
      .captureBaseline({ cwd: source.cwd, id: yield* randomUuidV4 })
      .pipe(Effect.orElseSucceed(() => null));
    if (captured) {
      baselineRef = captured.ref;
      baselineCwd = captured.sourceCwd;
    }
  }

  const wantsWorktree = needsWorktreeIsolation(team.tasks);
  if (!wantsWorktree) {
    if (
      baselineRef === (team.baselineSnapshotRef ?? null) &&
      team.sourceBranch === inspected.branch
    ) {
      return team;
    }
    return yield* deps.store.change(threadId, (current) => ({
      ...current,
      isolationMode: "none",
      baselineSnapshotRef: baselineRef,
      baselineSourceCwd: baselineCwd,
      sourceBranch: inspected.branch,
    }));
  }

  if (team.integration) {
    if (team.isolationMode === "worktree" && team.baselineSnapshotRef === baselineRef) return team;
    return yield* deps.store.change(threadId, (current) => ({
      ...current,
      isolationMode: "worktree",
      baselineSnapshotRef: baselineRef,
      baselineSourceCwd: baselineCwd,
    }));
  }

  const includeChanges = team.includeChanges ?? true;
  const integration = yield* deps.git
    .createIntegration({
      cwd: source.cwd,
      id: yield* randomUuidV4,
      title: source.title ?? "workgroup",
      includeChanges,
      expectedHeadSha: inspected.headSha,
    })
    .pipe(Effect.mapError(gitFailure));

  return yield* deps.store.change(threadId, (current) => ({
    ...current,
    isolationMode: "worktree",
    baselineSnapshotRef: baselineRef,
    baselineSourceCwd: integration.sourceCwd,
    integration,
    integrationHead: integration.baseSha,
    branch: integration.branch,
    worktreePath: integration.cwd,
    sourceBranch: integration.sourceBranch,
    tasks: current.tasks.map((job) =>
      job.goalBranch ? job : { ...job, goalBranch: integration.branch },
    ),
  }));
});

export const manageMembersLocked = Effect.fn("AgentTeams.manageMembers")(function* (
  deps: Workspace,
  action: MembersAction,
) {
  const id = action.threadId;
  const now = yield* Clock.currentTimeMillis;
  const ledger = yield* deps.store.read;
  const current = ledger.teams.find((item) => item.threadId === id);

  if (action.action === "apply_preset") {
    const presetName = action.presetName;
    if (!presetName) return yield* new AgentTeamError({ reason: "invalid" });
    return yield* configureLocked(deps, {
      type: "configure",
      threadId: id,
      enabled: true,
      preset: presetName,
    });
  }

  if (action.action === "clear") {
    const previousMembers = current?.members ?? [];
    for (const member of previousMembers) {
      if (member.companionId) yield* syncCompanionMember(deps, id, member.companionId, "remove");
    }
    return yield* deps.store.change(id, (team) => {
      const busy = team.tasks.some(occupying);
      return {
        ...team,
        members: [],
        preset: null,
        enabled: false,
        status: busy ? "draining" : team.status === "completed" ? "completed" : "off",
      };
    });
  }

  if (action.action === "remove") {
    const targetId = action.memberId;
    if (!targetId) return yield* new AgentTeamError({ reason: "invalid" });
    const removed = current?.members?.find((item) => item.id === targetId);
    if (removed?.companionId) {
      yield* syncCompanionMember(deps, id, removed.companionId, "remove");
    }
    return yield* deps.store.change(id, (team) => {
      const members = (team.members ?? []).filter((item) => item.id !== targetId);
      const stillActive = team.tasks.some(occupying);
      const keepEnabled = members.length > 0;
      return {
        ...team,
        members,
        enabled: keepEnabled ? team.enabled : false,
        status: keepEnabled ? team.status : stillActive ? "draining" : "off",
      };
    });
  }

  if (action.action === "add" || action.action === "update") {
    const member = action.member;
    if (!member) return yield* new AgentTeamError({ reason: "invalid" });
    if (!current?.enabled) {
      yield* configureLocked(deps, {
        type: "configure",
        threadId: id,
        enabled: true,
      });
    }
    if (member.companionId) {
      yield* syncCompanionMember(deps, id, member.companionId, "invite");
    }
    return yield* deps.store.change(id, (team) => {
      const existing = team.members ?? [];
      const has = existing.some((item) => item.id === member.id);
      const members = has
        ? existing.map((item) => (item.id === member.id ? member : item))
        : [...existing, member];
      const next = { ...team, enabled: true, members };
      return action.action === "add" && !has
        ? addActivity(next, member.id, `${member.name} joined the workgroup.`, now, {
            kind: "banter",
            memberId: member.id,
            authorName: member.name,
            ...(member.companionId ? { companionId: member.companionId } : {}),
          })
        : next;
    });
  }

  return yield* new AgentTeamError({ reason: "invalid" });
});

export const configure = (deps: Workspace, action: ConfigureAction) =>
  deps.store.withLock(action.threadId, configureLocked(deps, action));

export const manageMembers = (deps: Workspace, action: MembersAction) =>
  deps.store.withLock(action.threadId, manageMembersLocked(deps, action));
