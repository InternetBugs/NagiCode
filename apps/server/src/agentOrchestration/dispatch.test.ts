import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  EnvironmentId,
  type OrchestratorMcpTarget,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { make } from "./AgentTeams.ts";
import {
  type DispatchDecision,
  type DispatchRequest,
  dispatchKey,
  gateDispatch,
  recordTeamTask,
  reserveTeamTask,
  taskBrief,
  teamDispatchTarget,
} from "./dispatch.ts";
import * as Git from "./git.ts";
import { type Job, newJob, type Team } from "./team.ts";
import * as TeamStore from "./TeamStore.ts";

const threadId = ThreadId.make("thread:dispatch-test");
const childThreadId = ThreadId.make("thread:dispatch-child");

const layer = Layer.merge(TeamStore.layer, Git.layer).pipe(
  Layer.provideMerge(GitVcsDriver.layer),
  Layer.provideMerge(ServerSettings.layerTest()),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "t3-team-" })),
  Layer.provide(VcsProcess.layer),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const request = (overrides: Partial<DispatchRequest> = {}): DispatchRequest => ({
  callerThreadId: threadId,
  clientRequestId: "login",
  isolation: "worktree",
  remote: false,
  isRetry: false,
  ...overrides,
});

const refusal = (decision: DispatchDecision) =>
  decision.type === "refuse" ? decision.refusal : null;

const model = (id: string) => ({ instanceId: ProviderInstanceId.make(id), model: id });

const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const store = yield* TeamStore.TeamStore;
  const git = yield* Git.AgentOrchestrationGit;
  const driver = yield* GitVcsDriver.GitVcsDriver;
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "t3-src-" });
  const run = Effect.fn("fixture.git")(function* (dir: string, ...args: string[]) {
    return (yield* driver.execute({
      cwd: dir,
      args,
      operation: "dispatch.test",
    })).stdout.trimEnd();
  });
  yield* run(cwd, "init", "-q", "--initial-branch=main");
  yield* run(cwd, "config", "user.name", "Test");
  yield* run(cwd, "config", "user.email", "test@example.com");
  yield* fs.writeFileString(path.join(cwd, "app.txt"), "base\n");
  yield* run(cwd, "add", "app.txt");
  yield* run(cwd, "commit", "-qm", "Initial");
  const { act } = make({ store, git, source: () => Effect.succeed({ cwd }) });
  const plan = (jobs: ReadonlyArray<Job>, worktree = false) =>
    act({ type: "configure", threadId, enabled: true }).pipe(
      Effect.andThen(
        worktree
          ? git.createIntegration({ cwd, id: "dispatch-wt", title: "Dispatch" }).pipe(
              Effect.flatMap((integration) =>
                store.change(threadId, (team) => ({
                  ...team,
                  status: "running",
                  goal: "Adapt the app",
                  isolationMode: "worktree",
                  integration,
                  branch: integration.branch,
                  worktreePath: integration.cwd,
                  sourceBranch: integration.sourceBranch,
                  tasks: jobs,
                })),
              ),
            )
          : store.change(threadId, (team) => ({
              ...team,
              status: "running",
              goal: "Adapt the app",
              tasks: jobs,
            })),
      ),
    );
  const now = yield* Clock.currentTimeMillis;
  const job = (id: string, overrides: Partial<Job> = {}) => ({
    ...newJob({ id, title: id, description: `Do ${id}` }, now),
    ...overrides,
  });
  const gate = Effect.fn("fixture.gate")(function* (overrides: Partial<DispatchRequest>) {
    return gateDispatch(yield* store.read, request(overrides), yield* Clock.currentTimeMillis);
  });
  const task = (id: string) =>
    Effect.map(store.read, (ledger) => ledger.teams[0]?.tasks.find((item) => item.id === id));
  return { git, store, plan, job, now, gate, run, act, task };
});

it.live("leaves ordinary threads and children of ordinary threads alone", () =>
  Effect.gen(function* () {
    const { gate, job, plan } = yield* fixture;
    assert.strictEqual((yield* gate({})).type, "passthrough");
    assert.strictEqual((yield* gate({ callerThreadId: childThreadId })).type, "passthrough");

    yield* plan([job("login")]);
    assert.strictEqual((yield* gate({})).type, "reserve");
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("refuses work that the team plan does not cover", () =>
  Effect.gen(function* () {
    const { gate, job, plan, store } = yield* fixture;
    yield* plan([job("login"), job("tests", { dependencies: ["login"] })], true);

    assert.strictEqual(refusal(yield* gate({ isolation: undefined }))?.code, "invalid_request");
    assert.strictEqual(
      refusal(yield* gate({ clientRequestId: undefined }))?.code,
      "invalid_request",
    );
    assert.strictEqual(
      refusal(yield* gate({ clientRequestId: "unknown" }))?.code,
      "invalid_request",
    );
    assert.strictEqual(refusal(yield* gate({ remote: true }))?.code, "invalid_request");
    const environmentId = EnvironmentId.make("peer");
    const remote = { remote: true, environmentId };
    assert.strictEqual(refusal(yield* gate(remote))?.code, "capability_denied");
    yield* store.configure({
      ...(yield* store.read).settings,
      remoteEnvironments: [environmentId],
    });
    assert.strictEqual((yield* gate(remote)).type, "reserve");
    assert.strictEqual(
      refusal(yield* gate({ ...remote, planMode: true }))?.code,
      "capability_denied",
    );
    assert.match(refusal(yield* gate({ clientRequestId: "tests" }))?.message ?? "", /depends on/);

    yield* plan([job("login", { status: "working", childThreadId })]);
    assert.strictEqual(
      refusal(yield* gate({ callerThreadId: childThreadId }))?.code,
      "capability_denied",
    );
    yield* plan([job("login", { previousChildren: [childThreadId], role: "research" })]);
    assert.strictEqual(
      refusal(yield* gate({ callerThreadId: childThreadId }))?.code,
      "capability_denied",
    );
    assert.strictEqual((yield* gate({ ...remote, planMode: true })).type, "reserve");
    yield* store.change(threadId, (team) => ({ ...team, enabled: false, status: "draining" }));
    assert.strictEqual(refusal(yield* gate({}))?.code, "capability_denied");
    const ordinaryChild = {
      parentThreadId: threadId,
      callerThreadId: ThreadId.make("thread:new-child"),
    };
    assert.strictEqual(refusal(yield* gate(ordinaryChild))?.code, "capability_denied");
    yield* store.change(threadId, (team) => ({ ...team, status: "off" }));
    assert.strictEqual((yield* gate(ordinaryChild)).type, "passthrough");
    assert.strictEqual(
      refusal(yield* gate({ callerThreadId: childThreadId }))?.code,
      "capability_denied",
    );
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("takes one slot per task, keeps its worktree for a retry and records what happened", () =>
  Effect.gen(function* () {
    const { git, job, now, plan, run, store, task } = yield* fixture;
    yield* plan([job("login", { paths: ["src/login"] })], true);

    const reserved = yield* reserveTeamTask(store, git, request({}), now);
    const checkout = reserved?.checkout;
    assert.isDefined(checkout);
    if (reserved === undefined || checkout === undefined) return;
    assert.match(checkout.branch, /^agent\//);
    assert.strictEqual(
      yield* run(checkout.cwd, "rev-parse", "HEAD"),
      reserved.team.integration?.baseSha,
    );
    const started = yield* task("login");
    assert.strictEqual(started?.status, "starting");
    assert.strictEqual(started?.attempts, 1);
    assert.strictEqual(started?.worktreePath, checkout.cwd);
    assert.strictEqual(started?.branch, checkout.branch);

    const second = yield* Effect.exit(reserveTeamTask(store, git, request({}), now));
    assert.isTrue(Exit.isFailure(second));
    assert.strictEqual((yield* task("login"))?.attempts, 1);

    const replay = yield* reserveTeamTask(store, git, request({ isRetry: true }), now);
    assert.isUndefined(replay?.checkout);
    assert.strictEqual(replay?.job.attempts, 1);

    yield* recordTeamTask(
      store,
      threadId,
      "login",
      now,
      {
        type: "dispatched",
        childThreadId,
        delegateId: "node:1",
        model: model("actual"),
        companionId: "ibuki",
      },
      "login",
    );
    const running = yield* task("login");
    assert.strictEqual(running?.status, "working");
    assert.strictEqual(running?.childThreadId, childThreadId);
    assert.strictEqual(running?.delegateId, "node:1");
    assert.deepStrictEqual(running?.model, model("actual"));
    assert.strictEqual(running?.companionId, "ibuki");

    yield* store.change(threadId, (team) => ({
      ...team,
      tasks: team.tasks.map((item) => ({ ...item, status: "queued" as const })),
    }));
    const queued = (yield* task("login"))!;
    const key = dispatchKey(queued);
    assert.notStrictEqual(key, "login");
    assert.strictEqual(dispatchKey({ ...queued, updatedAt: now + 1 }), key);
    assert.isAtMost(dispatchKey({ ...queued, id: "x".repeat(256) }).length, 256);
    const old = yield* reserveTeamTask(store, git, request({ isRetry: true }), now);
    assert.isUndefined(old?.checkout);
    assert.strictEqual((yield* task("login"))?.status, "queued");
    const retried = yield* reserveTeamTask(store, git, request({ clientRequestId: key }), now);
    assert.isFalse(retried?.checkout?.owned);
    assert.strictEqual(retried?.checkout?.cwd, checkout.cwd);
    assert.strictEqual((yield* task("login"))?.attempts, 2);
    const failed = { type: "failed", reason: "provider unavailable" } as const;
    yield* recordTeamTask(store, threadId, "login", now, failed, "login");
    assert.strictEqual((yield* task("login"))?.status, "starting");
    yield* recordTeamTask(store, threadId, "login", now, failed, key);
    assert.strictEqual((yield* task("login"))?.status, "failed");
    assert.match((yield* task("login"))?.progress ?? "", /provider unavailable/);

    const briefJob = yield* task("login");
    if (briefJob === undefined) return;
    assert.match(taskBrief(briefJob), /src\/login/);
    assert.match(taskBrief(briefJob), /agent_team/);
    assert.notMatch(taskBrief(job("tests")), /You own these paths/);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("picks a team task's model from the most specific source", () =>
  Effect.gen(function* () {
    const { job, plan, store } = yield* fixture;
    yield* plan([job("login")]);
    const base: Team | undefined = (yield* store.read).teams[0];
    if (base === undefined) return;
    const requested = { model: "requested" };
    const companion = { model: "companion" };
    const withSettings = (settings: Partial<Team["settings"]>, preset: string | null = null) => ({
      ...base,
      preset,
      settings: { ...base.settings, ...settings },
    });
    const preset = {
      name: "squad",
      members: [],
      roles: {},
      models: { implementation: model("preset") },
      concurrency: 5,
    };
    const pick = (
      team: Team,
      overrides: Partial<Job>,
      ask: OrchestratorMcpTarget | undefined,
      friend: OrchestratorMcpTarget | undefined,
    ) => teamDispatchTarget(team, { ...job("login", overrides), ...overrides }, ask, friend)?.model;
    const none = undefined;
    const role = withSettings({ models: { implementation: model("role") } });
    const squad = withSettings(
      { models: { implementation: model("role") }, presets: [preset] },
      "squad",
    );
    const fallen = withSettings(
      {
        models: { implementation: model("role") },
        presets: [preset],
        fallbacks: { implementation: [model("fallback")] },
      },
      "squad",
    );
    const attempts = (count: number) => ({ attempts: count });

    assert.strictEqual(pick(base, {}, none, none), undefined);
    assert.strictEqual(pick(base, {}, requested, none), "requested");
    assert.strictEqual(pick(base, {}, none, companion), "companion");
    assert.strictEqual(pick(base, {}, requested, companion), "requested");
    assert.strictEqual(pick(base, { model: model("reassigned") }, none, none), "reassigned");

    assert.strictEqual(pick(role, { companionId: "ibuki" }, none, none), "role");
    assert.strictEqual(pick(role, {}, none, none), "role");
    assert.strictEqual(pick(role, {}, none, companion), "companion");
    assert.strictEqual(pick(role, {}, requested, none), "requested");

    assert.strictEqual(pick(squad, {}, none, none), "preset");
    assert.strictEqual(pick(squad, {}, requested, companion), "requested");
    assert.strictEqual(pick(squad, {}, none, companion), "preset");

    assert.strictEqual(pick(fallen, attempts(0), requested, companion), "requested");
    assert.strictEqual(pick(fallen, attempts(2), none, companion), "preset");
    assert.strictEqual(
      pick(fallen, { attempts: 1, delegateId: "old", model: model("actual") }, none, companion),
      "fallback",
    );
    assert.strictEqual(pick(fallen, attempts(1), requested, companion), "requested");
    assert.strictEqual(
      pick(fallen, { ...attempts(1), model: model("reassigned") }, requested, companion),
      "reassigned",
    );
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
