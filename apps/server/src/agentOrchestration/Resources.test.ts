import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  EventId,
  MessageId,
  NodeId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ProviderTurn,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
  RunId,
  RuntimeRequestId,
  type ServerProvider,
  ThreadId,
  TurnItemId,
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

const epoch = DateTime.makeUnsafe(0);
const resetAt = DateTime.formatIso(DateTime.makeUnsafe(60_000));

const seedRun = Effect.fn("ResourcesTest.seedRun")(function* (
  threadId: ThreadId,
  status: "running" | "failed",
) {
  const store = yield* ProjectionStore.ProjectionStoreV2;
  const runId = RunId.make(`run:${threadId}`);
  const nodeId = NodeId.make(`node:${threadId}`);
  const modelSelection = { instanceId: primary, model: "model" };
  const event = { threadId, occurredAt: epoch, id: EventId.make(`event:${threadId}`) };
  yield* store.apply({
    ...event,
    type: "thread.created",
    payload: {
      id: threadId,
      projectId: ProjectId.make("project:team"),
      title: threadId,
      createdBy: "user",
      creationSource: "web",
      providerInstanceId: primary,
      modelSelection,
      interactionMode: "default",
      runtimeMode: "full-access",
      branch: null,
      worktreePath: null,
      activeProviderThreadId: null,
      forkedFrom: null,
      lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
      createdAt: epoch,
      updatedAt: epoch,
      archivedAt: null,
      settledOverride: null,
      settledAt: null,
      lastVisitedAt: null,
      deletedAt: null,
    },
  });
  yield* store.apply({
    ...event,
    runId,
    nodeId,
    type: "run.created",
    payload: {
      id: runId,
      threadId,
      rootNodeId: nodeId,
      ordinal: 1,
      providerInstanceId: primary,
      modelSelection,
      status,
      providerThreadId: null,
      userMessageId: MessageId.make(`message:${threadId}`),
      activeAttemptId: null,
      requestedAt: epoch,
      startedAt: epoch,
      completedAt: status === "failed" ? epoch : null,
      checkpointId: null,
      contextHandoffId: null,
    },
  });
  const item = {
    id: TurnItemId.make(`item:${threadId}`),
    threadId,
    runId,
    nodeId,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 1,
    title: null,
    startedAt: epoch,
    updatedAt: epoch,
  };
  if (status === "failed") {
    yield* store.apply({
      ...event,
      runId,
      nodeId,
      type: "turn-item.updated",
      payload: {
        ...item,
        type: "error",
        status,
        completedAt: epoch,
        failure: {
          class: "usage_limit",
          message: "Limit reached",
          resetAt,
          code: "usageLimitExceeded",
          retryable: null,
        },
      },
    });
  }
  return {
    runId,
    approval: (state: "pending" | "resolved") =>
      store.apply({
        ...event,
        nodeId,
        type: "runtime-request.updated",
        payload: {
          id: RuntimeRequestId.make(`approval:${threadId}`),
          nodeId,
          providerTurnId: null,
          nativeRequestRef: null,
          kind: "command",
          status: state,
          responseCapability: {
            type: "live",
            providerSessionId: ProviderSessionId.make("session"),
          },
          createdAt: epoch,
          resolvedAt: state === "pending" ? null : epoch,
        },
      }),
    tool: (state: "running" | "completed") =>
      store.apply({
        ...event,
        nodeId,
        runId,
        type: "turn-item.updated",
        payload: {
          ...item,
          type: "command_execution",
          status: state,
          input: "build",
          completedAt: state === "running" ? null : epoch,
        },
      }),
  };
});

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

it.effect("persists activity once per sweep and waits for approval and running tools", () =>
  Effect.gen(function* () {
    const { store, team, check, observe } = yield* fixture;
    const { approval, tool } = yield* seedRun(child, "running");
    yield* store.configure({
      ...(yield* team).settings,
      checkAfterMinutes: 2,
      recoverAfterMinutes: 4,
    });
    yield* TestClock.adjust("2 minutes");
    assert.deepEqual(yield* check(), []);
    const idle = yield* team;
    assert.include(idle.message, "Build");
    yield* observe(turn(child, {}, 120_000));
    yield* observe(turn(child, {}, 110_000));
    yield* observe({ ...turn(child, {}, 121_000), cleanup: true });
    assert.equal((yield* team).revision, idle.revision);
    yield* TestClock.adjust("1 minute");
    yield* check();
    const active = yield* team;
    assert.equal(active.message, "");
    assert.equal(active.tasks[0]?.eventAt, 120_000);
    yield* TestClock.adjust("3 minutes");
    yield* approval("pending");
    assert.deepEqual(yield* check(), []);
    assert.include((yield* team).message, "response");
    yield* approval("resolved");
    yield* tool("running");
    assert.deepEqual(yield* check(), []);
    yield* tool("completed");
    assert.deepEqual(yield* check(), [
      {
        threadId: lead,
        taskId: "build",
        childThreadId: child,
        reason: "timeout",
        model: null,
      },
    ]);
    assert.deepEqual(yield* check(), []);
    yield* seedRun(lead, "running");
    assert.deepEqual(yield* check(), [
      {
        threadId: lead,
        taskId: null,
        childThreadId: null,
        reason: "timeout",
        model: null,
      },
    ]);
  }).pipe(Effect.provide(layer)),
);

it.effect("prioritizes the lead and skips exhausted fallback models before resuming a child", () =>
  Effect.gen(function* () {
    const providers: ServerProvider[] = [];
    const { store, team, check } = yield* fixture.pipe(
      Effect.updateService(ProviderRegistry.ProviderRegistry, (registry) => ({
        ...registry,
        getProviders: Effect.succeed(providers),
      })),
    );
    const first = { instanceId: primary, model: "depleted" };
    const second = { instanceId: backup, model: "next" };
    const childModel = { instanceId: backup, model: "worker" };
    yield* store.configure({
      ...(yield* team).settings,
      fallbacks: { lead: [first, second], implementation: [childModel] },
    });
    const checkedAt = DateTime.formatIso(epoch);
    const provider: ServerProvider = {
      instanceId: backup,
      driver: ProviderDriverKind.make("example"),
      enabled: true,
      installed: true,
      version: null,
      status: "ready",
      auth: { status: "authenticated" },
      checkedAt,
      models: [],
      slashCommands: [],
      skills: [],
    };
    providers.push(provider, {
      ...provider,
      instanceId: primary,
      usageLimits: {
        checkedAt,
        windows: [{ id: "all", kind: "session", label: "All", usedPercent: 100 }],
      },
    });
    for (const id of [lead, child]) {
      yield* seedRun(id, "failed");
    }
    assert.deepEqual(yield* check(), [
      {
        threadId: lead,
        taskId: null,
        childThreadId: null,
        reason: "usage-limit",
        model: second,
      },
    ]);
    yield* TestClock.adjust("1 minute");
    assert.deepEqual(yield* check(), [
      {
        threadId: lead,
        taskId: "build",
        childThreadId: child,
        reason: "usage-limit",
        model: childModel,
      },
    ]);
  }).pipe(Effect.provide(layer)),
);

it.effect(
  "waits for a real quota reset and leaves an armed continuation to the recovery worker",
  () =>
    Effect.gen(function* () {
      const { team, check } = yield* fixture;
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const { runId } = yield* seedRun(child, "failed");
      const thread = yield* projections.getThread(child);
      const metadata = {
        id: EventId.make("event:recovery"),
        type: "thread.metadata-updated" as const,
        threadId: child,
        occurredAt: epoch,
      };
      assert.deepEqual(yield* check(), []);
      assert.include((yield* team).message, "quota");
      yield* TestClock.adjust("1 minute");
      yield* projections.apply({
        ...metadata,
        payload: { ...thread, limitRecovery: { runId, resetAt, autoResume: true, snooze: false } },
      });
      assert.deepEqual(yield* check(), []);
      yield* projections.apply({ ...metadata, payload: thread });
      assert.deepEqual(yield* check(), [
        {
          threadId: lead,
          taskId: "build",
          childThreadId: child,
          reason: "usage-limit",
          model: null,
        },
      ]);
    }).pipe(Effect.provide(layer)),
);
