import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  EventId,
  NodeId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ProviderTurn,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderThreadId,
  ProviderTurnId,
  ThreadId,
  type TurnTokenUsage,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Resources from "./Resources.ts";
import { newJob } from "./team.ts";
import * as TeamStore from "./TeamStore.ts";

const primary = ProviderInstanceId.make("primary");
const backup = ProviderInstanceId.make("backup");
const lead = ThreadId.make("thread:lead");
const child = ThreadId.make("thread:child");
const layer = TeamStore.layer.pipe(
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "t3-resources-" })),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
  Layer.provideMerge(
    ProjectionStore.layer.pipe(
      Layer.provide(NodeCrypto.layerDigest),
      Layer.provide(SqlitePersistence.layerMemory),
    ),
  ),
  Layer.provideMerge(ProviderRegistry.layerEmpty),
  Layer.provideMerge(
    ServerSettings.layerTest({
      providerInstances: {
        [primary]: { driver: ProviderDriverKind.make("example"), enabled: true, config: {} },
        [backup]: { driver: ProviderDriverKind.make("example"), enabled: true, config: {} },
      },
      usageModelAliases: { alias: "override" },
      usagePriceOverrides: {
        override: {
          inputCostPerMillionTokens: 1,
          outputCostPerMillionTokens: 4,
          cacheReadCostPerMillionTokens: 0.5,
          cacheWriteCostPerMillionTokens: 2,
        },
      },
    }),
  ),
);

const fixture = Effect.gen(function* () {
  const store = yield* TeamStore.TeamStore;
  const job = newJob({ id: "build", title: "Build", description: "Build" }, 0);
  yield* store.change(lead, (team) => ({
    ...team,
    enabled: true,
    startedAt: 0,
    status: "running",
    tasks: [{ ...job, childThreadId: child, status: "working", attempts: 1 }],
  }));
  const resources = yield* Resources.make;
  return { store, ...resources, team: store.read.pipe(Effect.map((ledger) => ledger.teams[0]!)) };
});

const usage: TurnTokenUsage = {
  usageScope: "main_agent",
  usageStatus: "complete",
  hasSubagents: false,
  inputTokens: 100,
  cachedInputTokens: 40,
  cacheCreationTokens: 10,
  outputTokens: 20,
  reasoningTokens: 10,
};

function turn(
  threadId: ThreadId,
  changes: Partial<OrchestrationV2ProviderTurn> = {},
  now = 0,
): OrchestrationV2DomainEvent {
  const occurredAt = DateTime.makeUnsafe(now);
  return {
    id: EventId.make("event:turn"),
    threadId,
    type: "provider-turn.updated",
    occurredAt,
    payload: {
      id: ProviderTurnId.make("turn:1"),
      providerThreadId: ProviderThreadId.make("session:1"),
      nodeId: NodeId.make("node:turn"),
      runAttemptId: null,
      nativeTurnRef: null,
      ordinal: 1,
      status: "completed",
      startedAt: occurredAt,
      completedAt: occurredAt,
      model: "alias",
      ...changes,
    },
  };
}

it.effect(
  "counts each thread's turn once across partial updates, redelivery and a new observer",
  () =>
    Effect.gen(function* () {
      const { store, observe, team } = yield* fixture;
      yield* store.configure({ ...(yield* team).settings, maxTokens: 240 });
      yield* observe(turn(lead, { tokenUsage: { usedTokens: 1_000, updatedAt: "now" } }));
      yield* observe(turn(child, { turnTokenUsage: { ...usage, localCommand: true } }));
      assert.equal((yield* team).tokens, 0);

      const partial = turn(lead, {
        turnTokenUsage: { ...usage, usageStatus: "partial", outputTokens: 0 },
      });
      yield* observe(partial);
      assert.equal((yield* team).tokens, 100);
      assert.isNull((yield* team).cost);
      const complete = turn(lead, { turnTokenUsage: usage });
      yield* observe(complete);
      const priced = yield* team;
      assert.approximately(priced.cost!, 0.00017, 1e-12);
      assert.equal(priced.status, "running");
      const restarted = yield* Resources.make;
      yield* restarted.observe(complete);
      yield* restarted.observe(partial);
      assert.equal((yield* team).revision, priced.revision);

      yield* observe(turn(child, { turnTokenUsage: usage }));
      const paused = yield* team;
      assert.equal(paused.tokens, 240);
      assert.approximately(paused.cost!, 0.00034, 1e-12);
      assert.equal(paused.status, "paused");
      assert.equal(paused.tasks[0]?.status, "working");
      assert.include(paused.message, "budget");
    }).pipe(Effect.provide(layer)),
);

it.effect("enforces the known cost even when a different model has no rate", () =>
  Effect.gen(function* () {
    const { store, observe, team } = yield* fixture;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const config = yield* ServerConfig.ServerConfig;
    yield* fs.writeFileString(
      path.join(config.stateDir, "usage-model-rates.json"),
      JSON.stringify({
        document: { cached: { input_cost_per_token: 0.01, output_cost_per_token: 0.02 } },
      }),
    );
    yield* store.configure({ ...(yield* team).settings, maxCost: 1 });
    yield* observe(turn(lead, { turnTokenUsage: usage, model: "unknown" }));
    assert.isNull((yield* team).cost);
    assert.equal((yield* team).status, "running");
    yield* observe(turn(child, { turnTokenUsage: usage, model: "cached" }));
    assert.equal((yield* team).status, "paused");
    assert.isNull((yield* team).cost);
  }).pipe(Effect.provide(layer)),
);

it.effect("checks elapsed time without a new event and counts distinct started tasks only", () =>
  Effect.gen(function* () {
    const { store, team, check } = yield* fixture;
    const original = yield* team;
    yield* store.configure({ ...original.settings, maxMinutes: 2, maxTasks: 2 });
    yield* store.change(lead, (previous) => ({
      ...previous,
      tasks: [
        { ...previous.tasks[0]!, attempts: 2 },
        newJob({ id: "next", title: "Next", description: "" }, 0),
      ],
    }));
    yield* check();
    assert.equal((yield* team).status, "running");
    yield* TestClock.adjust("2 minutes");
    assert.deepEqual(yield* check(), []);
    const paused = yield* team;
    assert.equal(paused.status, "paused");
    assert.equal(paused.tasks[0]?.status, "working");
    assert.equal(paused.tasks[1]?.status, "queued");
    yield* store.configure({ ...original.settings, maxTasks: 1 });
    yield* store.change(lead, (previous) => ({ ...previous, status: "running" }));
    yield* check();
    assert.equal((yield* team).status, "paused");
  }).pipe(Effect.provide(layer)),
);
