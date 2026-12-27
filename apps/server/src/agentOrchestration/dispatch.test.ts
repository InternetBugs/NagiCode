import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ThreadId } from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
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
  dispatchedJob,
  failedJob,
  gateDispatch,
  openTaskCheckout,
  reservedJob,
  taskBrief,
} from "./dispatch.ts";
import * as Git from "./git.ts";
import { type Job, newJob } from "./team.ts";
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
  const plan = (jobs: ReadonlyArray<Job>) =>
    act({ type: "configure", threadId, enabled: true }).pipe(
      Effect.andThen(
        store.change(threadId, (team) => ({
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
  return { git, store, plan, job, now, gate, run, act };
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
    const { gate, job, plan } = yield* fixture;
    yield* plan([job("login"), job("tests", { dependencies: ["login"] })]);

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
    assert.match(refusal(yield* gate({ clientRequestId: "tests" }))?.message ?? "", /depends on/);

    yield* plan([job("login", { status: "working", childThreadId })]);
    assert.strictEqual(
      refusal(yield* gate({ callerThreadId: childThreadId }))?.code,
      "capability_denied",
    );
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("keeps a reserved task's worktree for a replay and records what happened", () =>
  Effect.gen(function* () {
    const { gate, git, job, now, plan, run, store } = yield* fixture;
    yield* plan([job("login", { paths: ["src/login"] })]);
    const decision = yield* gate({});
    assert.strictEqual(decision.type, "reserve");
    if (decision.type !== "reserve") return;

    const checkout = yield* openTaskCheckout(git, decision.team, decision.job);
    assert.match(checkout.branch, /^agent\//);
    assert.strictEqual(
      yield* run(checkout.cwd, "rev-parse", "HEAD"),
      decision.team.integration?.baseSha,
    );

    const reserved = reservedJob(decision.job, checkout, now, false);
    assert.strictEqual(reserved.status, "starting");
    assert.strictEqual(reserved.attempts, 1);
    yield* store.change(threadId, (team) => ({ ...team, tasks: [reserved] }));

    const replay = yield* gate({ isRetry: true });
    assert.strictEqual(replay.type, "reuse");
    if (replay.type !== "reuse") return;
    const again = yield* openTaskCheckout(git, replay.team, replay.job);
    assert.strictEqual(again.cwd, checkout.cwd);
    assert.isFalse(again.owned);

    const running = dispatchedJob(reserved, { childThreadId, delegateId: "node:1" }, now);
    assert.strictEqual(running.status, "working");
    assert.strictEqual(running.childThreadId, childThreadId);

    const failed = failedJob(running, "provider unavailable", now);
    assert.strictEqual(failed.status, "failed");
    assert.match(failed.progress, /provider unavailable/);

    assert.match(taskBrief(reserved), /src\/login/);
    assert.match(taskBrief(reserved), /agent_team/);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
