import {
  isProviderAvailable,
  resolveProjectProviderInstanceEnabled,
  type ModelSelection,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ThreadShell,
  type ServerProvider,
  type ServerSettings as ServerSettingsValue,
  type ThreadId,
  type TurnTokenUsage,
} from "@t3tools/contracts";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { limitRecoveryCommand } from "../orchestration-v2/usageLimitRecovery.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import { resolveModelAliases } from "../usage/usageAggregation.ts";
import {
  createOverrideRateTable,
  parseRateTable,
  priceUsage,
  type RateTable,
} from "../usage/usagePricing.ts";
import { locateTeam } from "./plan.ts";
import { budgetReached, done, occupying, type Job, type Team } from "./team.ts";
import * as TeamStore from "./TeamStore.ts";

export interface Recovery {
  readonly threadId: ThreadId;
  readonly taskId: string | null;
  readonly childThreadId: ThreadId | null;
  readonly reason: "timeout" | "usage-limit";
  readonly model: ModelSelection | null;
}

const minute = 60_000;
const noticePrefix = "Team check · ";
const budgetNotice = "Team budget reached.";

function isActivity(event: OrchestrationV2DomainEvent) {
  switch (event.type) {
    case "turn-item.updated":
      return (
        event.payload.type !== "notification" &&
        event.payload.type !== "system_notice" &&
        event.payload.type !== "checkpoint"
      );
    case "run.created":
    case "run.updated":
      return event.payload.status !== "queued";
    case "message.updated":
    case "node.updated":
    case "provider-turn.updated":
    case "runtime-request.updated":
    case "plan.updated":
    case "subagent.updated":
      return true;
    default:
      return false;
  }
}

function nextModel(
  team: Team,
  task: Job | undefined,
  thread: OrchestrationV2ThreadShell,
  providers: readonly ServerProvider[],
  settings: ServerSettingsValue,
  now: number,
): ModelSelection | null {
  const choices = team.settings.fallbacks[task?.role ?? "lead"] ?? [];
  const current = thread.modelSelection;
  const index = choices.findIndex(
    (choice) => choice.instanceId === current.instanceId && choice.model === current.model,
  );
  for (const selection of choices.slice(index + 1)) {
    const provider = providers.find((item) => item.instanceId === selection.instanceId);
    if (
      provider?.enabled &&
      provider.installed &&
      provider.auth.status !== "unauthenticated" &&
      isProviderAvailable(provider) &&
      resolveProjectProviderInstanceEnabled(settings, thread.projectId, provider.instanceId) &&
      !exhaustedUsageWindow(provider, now, selection.model)
    )
      return selection;
  }
  return null;
}

function checkable(thread: OrchestrationV2ThreadShell, now: number) {
  return (
    thread.deletedAt === null &&
    thread.archivedAt === null &&
    thread.settledOverride !== "settled" &&
    !thread.latestRunStopRequested &&
    !thread.blockedOnThreadWait &&
    (!thread.snoozedUntil || DateTime.toEpochMillis(thread.snoozedUntil) <= now)
  );
}

const usageKey = Schema.encodeSync(
  Schema.fromJsonString(Schema.Tuple([Schema.String, Schema.String])),
);
const decodeRates = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ document: Schema.Unknown })),
);

type TurnEvent = Extract<OrchestrationV2DomainEvent, { type: "provider-turn.updated" }>;
type Charge = Team["usage"][string];

function turnTokens(usage: TurnTokenUsage) {
  return (
    (usage.inputTokens ?? 0) +
    (usage.outputTokens ?? 0) +
    (usage.otherUsage?.inputTokens ?? 0) +
    (usage.otherUsage?.outputTokens ?? 0)
  );
}

function recordUsage(team: Team, key: string, charge: Charge): Team {
  const previous = team.usage[key];
  // A replayed partial update must not undo the final counters.
  if (
    previous &&
    (previous.tokens > charge.tokens ||
      (previous.tokens === charge.tokens && (previous.cost !== null || charge.cost === null)))
  )
    return team;
  const usage = { ...team.usage, [key]: charge };
  const tokens = team.tokens + charge.tokens - (previous?.tokens ?? 0);
  const cost = Object.values(usage).reduce<number | null>(
    (sum, turn) => (sum === null || turn.cost === null ? null : sum + turn.cost),
    0,
  );
  return { ...team, usage, tokens, cost };
}

function enforceBudget(team: Team, now: number): Team {
  if (!team.enabled || (team.status !== "ready" && team.status !== "running")) return team;
  const { maxTasks, maxCost } = team.settings;
  // Even an incomplete price breakdown can prove the known charges exceed the limit.
  const priced =
    maxCost !== null && team.cost === null
      ? {
          ...team,
          cost: Object.values(team.usage).reduce((sum, turn) => sum + (turn.cost ?? 0), 0),
        }
      : team;
  if (
    !budgetReached(priced, now) &&
    (maxTasks === null || team.tasks.filter((task) => task.attempts > 0).length < maxTasks)
  )
    return team;
  const finished = team.tasks.filter(done).length;
  return {
    ...team,
    status: "paused",
    message: `${budgetNotice} New dispatches are paused. ${finished} of ${team.tasks.length} tasks finished.`,
  };
}

export const make = Effect.gen(function* () {
  const store = yield* TeamStore.TeamStore;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const settings = yield* ServerSettings.ServerSettingsService;
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const activity = new Map<ThreadId, number>();
  const requested = new Map<ThreadId, number>();
  const config = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // UsageService owns refreshing this cache. A team turn must never trigger a network fetch.
  const rates = yield* Effect.cachedWithTTL(
    fs.readFileString(path.join(config.stateDir, "usage-model-rates.json")).pipe(
      Effect.flatMap(decodeRates),
      Effect.map(({ document }) => parseRateTable(document)),
      Effect.orElseSucceed((): RateTable => new Map()),
    ),
    "1 minute",
  );

  const estimate = Effect.fn("Resources.estimate")(function* (
    event: TurnEvent,
    usage: TurnTokenUsage,
  ) {
    if (
      usage.usageStatus !== "complete" ||
      (usage.models?.length ?? 0) > 1 ||
      (usage.otherUsage && usage.otherUsage.inputTokens + usage.otherUsage.outputTokens > 0)
    )
      return null;
    let model = usage.models?.[0] ?? event.payload.model;
    if (!model && event.runId) {
      const run = yield* projections
        .getRun(event.threadId, event.runId)
        .pipe(Effect.orElseSucceed(() => undefined));
      model = run?.modelSelection.model;
    }
    if (!model) return null;
    const preferences = yield* settings.getSettings.pipe(Effect.orElseSucceed(() => undefined));
    if (!preferences) return null;
    const aliases = resolveModelAliases(preferences.usageModelAliases);
    const cachedInputTokens = usage.cachedInputTokens ?? 0;
    const cacheCreationTokens = usage.cacheCreationTokens ?? 0;
    const uncachedInputTokens = usage.inputTokens - cachedInputTokens - cacheCreationTokens;
    if (uncachedInputTokens < 0) return null;
    const price = priceUsage(
      yield* rates,
      {
        model: aliases.get(model) ?? model,
        speed: "standard",
        reportedCostUsd: null,
        totals: {
          uncachedInputTokens,
          cachedInputTokens,
          cacheCreationTokens,
          outputTokens: usage.outputTokens,
          reasoningTokens: usage.reasoningTokens ?? 0,
        },
      },
      createOverrideRateTable(preferences.usagePriceOverrides),
    );
    return price.costSource === "unpriced" ? null : price.costUsd;
  });

  // The event stream also carries every text delta for threads outside a team.
  const observe = Effect.fnUntraced(function* (event: OrchestrationV2DomainEvent) {
    if (event.cleanup || !isActivity(event)) return;
    const at = DateTime.toEpochMillis(event.occurredAt);
    if (at > (activity.get(event.threadId) ?? -1)) {
      activity.set(event.threadId, at);
      requested.delete(event.threadId);
    }
    if (event.type !== "provider-turn.updated") return;
    const turn = event.payload;
    // tokenUsage measures context occupancy, and can repeat the whole prompt on each update.
    const usage = turn.turnTokenUsage;
    if (!usage || usage.localCommand || usage.usageStatus === "unavailable") return;
    const tokens = turnTokens(usage);
    if (tokens === 0) return;
    const owner = locateTeam(yield* store.read, event.threadId);
    if (!owner || (!owner.team.enabled && owner.team.status !== "draining")) return;
    const key = usageKey([event.threadId, turn.id]);
    const cost = yield* estimate(event, usage);
    const now = yield* Clock.currentTimeMillis;
    yield* store.change(owner.team.threadId, (team) => {
      if (
        (!team.enabled && team.status !== "draining") ||
        (team.startedAt !== null && at < team.startedAt) ||
        (team.threadId !== event.threadId &&
          !team.tasks.some((task) => task.childThreadId === event.threadId))
      )
        return team;
      return enforceBudget(recordUsage(team, key, { tokens, cost }), now);
    });
  });

  const hasLiveTool = Effect.fn("Resources.hasLiveTool")(function* (
    thread: OrchestrationV2ThreadShell,
  ) {
    if (!thread.activeRunId) return false;
    const records = yield* projections
      .getThreadRecords(thread.id, ["nodes", "turnItems"], {
        nodeRunId: thread.activeRunId,
        omitSettledLeafNodes: true,
        turnItemRunId: thread.activeRunId,
        turnItemStatuses: ["pending", "running", "waiting"],
        turnItemTypes: [
          "command_execution",
          "dynamic_tool",
          "file_change",
          "file_search",
          "web_search",
          "compaction",
        ],
      })
      .pipe(Effect.orElseSucceed(() => null));
    return (
      records === null ||
      records.turnItems.length > 0 ||
      records.nodes.some(
        (node) =>
          node.kind === "tool_call" &&
          (node.status === "running" || node.status === "pending" || node.status === "waiting"),
      )
    );
  });

  const inspect = Effect.fn("Resources.inspect")(function* (
    team: Team,
    task: Job | undefined,
    id: ThreadId,
    now: number,
    available: Effect.Effect<readonly ServerProvider[]>,
  ) {
    const thread = yield* projections.getThreadShell(id).pipe(Effect.orElseSucceed(() => null));
    if (!thread || !checkable(thread, now)) return;
    const label = task?.title ?? "Lead";
    if (thread.pendingRuntimeRequest) return `${label} needs a response.`;
    const target = {
      threadId: team.threadId,
      taskId: task?.id ?? null,
      childThreadId: task?.childThreadId ?? null,
    };

    if (thread.status === "failed" && thread.lastErrorClass === "usage_limit") {
      const preferences = yield* settings.getSettings.pipe(Effect.orElseSucceed(() => null));
      if (!preferences) return;
      const resume = limitRecoveryCommand(thread, true, now);
      // When the normal recovery worker owns a due retry, leave it the only sender.
      if (resume?.type === "message.dispatch") return;
      const providers = yield* available;
      const model = nextModel(team, task, thread, providers, preferences, now);
      if (!model) {
        const current = providers.find(
          (provider) => provider.instanceId === thread.providerInstanceId,
        );
        if (
          preferences.autoResumeLimitedThreads ||
          resume?.type !== "thread.metadata.update" ||
          !thread.usageLimitResetAt ||
          Date.parse(thread.usageLimitResetAt) > now ||
          exhaustedUsageWindow(current, now, thread.modelSelection.model)
        )
          return `${label} is waiting for provider quota.`;
      }
      return { ...target, reason: "usage-limit", model } satisfies Recovery;
    }

    if (
      !thread.activeRunId ||
      (thread.pendingBackgroundTasks?.length ?? 0) > 0 ||
      (thread.runningSubagentCount ?? 0) > 0
    )
      return;
    const since = Math.max(
      activity.get(id) ?? DateTime.toEpochMillis(thread.updatedAt),
      task?.eventAt ?? task?.updatedAt ?? team.startedAt ?? 0,
      DateTime.toEpochMillis(thread.latestRunStartedAt ?? thread.createdAt),
    );
    const idle = now - since;
    const { checkAfterMinutes, recoverAfterMinutes } = team.settings;
    if (idle < checkAfterMinutes * minute || (yield* hasLiveTool(thread))) return;
    if (idle < recoverAfterMinutes * minute) {
      return `${label} has had no activity for at least ${checkAfterMinutes} minutes.`;
    }
    return { ...target, reason: "timeout", model: null } satisfies Recovery;
  });

  const check = Effect.fn("Resources.check")(function* () {
    const now = yield* Clock.currentTimeMillis;
    const ledger = yield* store.read;
    const recoveries: Recovery[] = [];
    const live = new Set<ThreadId>();
    const cooldowns = new Map<ThreadId, number>();
    const available = yield* Effect.cached(registry.getProviders);
    for (const original of ledger.teams) {
      if (!original.enabled || (original.status !== "running" && original.status !== "ready"))
        continue;
      if (enforceBudget(original, now) !== original) {
        yield* store.change(original.threadId, (team) => enforceBudget(team, now));
        continue;
      }

      const active = original.tasks.filter(occupying).toSorted((a, b) => b.priority - a.priority);
      const notices: string[] = [];
      const pending: Array<{ recovery: Recovery; at: number | undefined }> = [];
      for (const task of [undefined, ...active]) {
        const id = task ? task.childThreadId : original.threadId;
        if (!id) continue;
        live.add(id);
        const at = activity.get(id);
        const result = yield* inspect(original, task, id, now, available);
        if (typeof result === "string") notices.push(result);
        else if (result) pending.push({ recovery: result, at });
      }
      let current = false;
      yield* store.change(original.threadId, (team) => {
        if (team !== original) return team;
        current = true;
        let changed = false;
        const tasks = team.tasks.map((task) => {
          const at = task.childThreadId && activity.get(task.childThreadId);
          if (!occupying(task) || !at || at <= (task.eventAt ?? task.updatedAt)) return task;
          changed = true;
          return { ...task, eventAt: at };
        });
        const message =
          !team.message ||
          team.message.startsWith(noticePrefix) ||
          team.message.startsWith(budgetNotice)
            ? notices.length
              ? (noticePrefix + notices.join(" ")).slice(0, 32_000)
              : ""
            : team.message;
        return changed || message !== team.message ? { ...team, tasks, message } : team;
      });
      if (!current) continue;
      // Start with the lead, then a single quota retry per team per sweep.
      let quotaRetry = false;
      for (const { recovery, at } of pending) {
        const id = recovery.childThreadId ?? recovery.threadId;
        if (activity.get(id) !== at || (requested.get(id) ?? 0) > now) continue;
        if (recovery.reason === "usage-limit") {
          if (quotaRetry) continue;
          quotaRetry = true;
        }
        recoveries.push(recovery);
        cooldowns.set(id, now + original.settings.recoverAfterMinutes * minute);
      }
    }
    for (const [id, until] of cooldowns) requested.set(id, until);
    for (const id of activity.keys()) if (!live.has(id)) activity.delete(id);
    for (const id of requested.keys()) if (!live.has(id)) requested.delete(id);
    return recoveries;
  });

  return { observe, check };
});
