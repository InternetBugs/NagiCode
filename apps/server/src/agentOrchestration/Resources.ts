import type {
  OrchestrationV2DomainEvent,
  TurnTokenUsage,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ServerSettings from "../serverSettings.ts";
import { resolveModelAliases } from "../usage/usageAggregation.ts";
import {
  createOverrideRateTable,
  parseRateTable,
  priceUsage,
  type RateTable,
} from "../usage/usagePricing.ts";
import { locateTeam } from "./plan.ts";
import { budgetReached, done, type Team } from "./team.ts";
import * as TeamStore from "./TeamStore.ts";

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
  ) return team;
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
  const priced = maxCost !== null && team.cost === null
    ? { ...team, cost: Object.values(team.usage).reduce((sum, turn) => sum + (turn.cost ?? 0), 0) }
    : team;
  if (
    !budgetReached(priced, now) &&
    (maxTasks === null || team.tasks.filter((task) => task.attempts > 0).length < maxTasks)
  ) return team;
  const finished = team.tasks.filter(done).length;
  return {
    ...team,
    status: "paused",
    message: `Team budget reached. New dispatches are paused. ${finished} of ${team.tasks.length} tasks finished.`,
  };
}

export const make = Effect.gen(function* () {
  const store = yield* TeamStore.TeamStore;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const settings = yield* ServerSettings.ServerSettingsService;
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

  const estimate = Effect.fn("Resources.estimate")(function* (event: TurnEvent, usage: TurnTokenUsage) {
    if (
      usage.usageStatus !== "complete" ||
      (usage.models?.length ?? 0) > 1 ||
      (usage.otherUsage && usage.otherUsage.inputTokens + usage.otherUsage.outputTokens > 0)
    ) return null;
    let model = usage.models?.[0] ?? event.payload.model;
    if (!model && event.runId) {
      const run = yield* projections.getRun(event.threadId, event.runId).pipe(
        Effect.orElseSucceed(() => undefined),
      );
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
    if (event.cleanup || event.type !== "provider-turn.updated") return;
    const turn = event.payload;
    // tokenUsage measures context occupancy, and can repeat the whole prompt on each update.
    const usage = turn.turnTokenUsage;
    if (!usage || usage.localCommand || usage.usageStatus === "unavailable") return;
    const tokens = turnTokens(usage);
    if (tokens === 0) return;
    const owner = locateTeam(yield* store.read, event.threadId);
    if (!owner || (!owner.team.enabled && owner.team.status !== "draining")) return;
    const occurredAt = DateTime.toEpochMillis(event.occurredAt);
    const key = JSON.stringify([event.threadId, turn.id]);
    const cost = yield* estimate(event, usage);
    const now = yield* Clock.currentTimeMillis;
    yield* store.change(owner.team.threadId, (team) => {
      if (
        (!team.enabled && team.status !== "draining") ||
        (team.startedAt !== null && occurredAt < team.startedAt) ||
        (team.threadId !== event.threadId && !team.tasks.some((task) => task.childThreadId === event.threadId))
      ) return team;
      return enforceBudget(recordUsage(team, key, { tokens, cost }), now);
    });
  });

  return { observe };
});
