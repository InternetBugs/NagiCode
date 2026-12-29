import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  AgentTeamError,
  EnvironmentId,
  NodeId,
  type AgentTeamState,
  ThreadId,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import { observeTask } from "./lifecycle.ts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { make } from "./AgentTeams.ts";
import * as Git from "./git.ts";
import { newJob } from "./team.ts";
import * as TeamStore from "./TeamStore.ts";

const threadId = ThreadId.make("thread:agent-team-test");

const layer = Layer.merge(TeamStore.layer, Git.layer).pipe(
  Layer.provideMerge(GitVcsDriver.layer),
  Layer.provideMerge(ServerSettings.layerTest()),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "t3-team-" })),
  Layer.provide(VcsProcess.layer),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const store = yield* TeamStore.TeamStore;
  const git = yield* Git.AgentOrchestrationGit;
  const driver = yield* GitVcsDriver.GitVcsDriver;
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "t3-src-" });
  const plain = yield* fs.makeTempDirectoryScoped({ prefix: "t3-plain-" });
  const run = Effect.fn("fixture.git")(function* (dir: string, ...args: string[]) {
    return (yield* driver.execute({
      cwd: dir,
      args,
      operation: "AgentTeams.test",
    })).stdout.trimEnd();
  });
  const write = (dir: string, file: string, body: string) =>
    fs.writeFileString(path.join(dir, file), body);
  const read = (dir: string, file: string) => fs.readFileString(path.join(dir, file));
  yield* run(cwd, "init", "-q", "--initial-branch=main");
  yield* run(cwd, "config", "user.name", "Test");
  yield* run(cwd, "config", "user.email", "test@example.invalid");
  yield* write(cwd, "app.txt", "base\n");
  yield* run(cwd, "add", "app.txt");
  yield* run(cwd, "commit", "-qm", "Initial");
  const teams = (sourceCwd: string | null) =>
    make({
      store,
      git,
      source: () =>
        sourceCwd === null
          ? Effect.fail(new AgentTeamError({ reason: "missing" }))
          : Effect.succeed({ cwd: sourceCwd }),
    });
  return { fs, path, store, git, cwd, plain, run, write, read, teams };
});

it.live(
  "enables workgroup without upfront Git blockers and creates worktrees on demand only for multi-writer plans",
  () =>
    Effect.gen(function* () {
      const { cwd, plain, read, run, store, teams } = yield* fixture;

      assert.strictEqual(
        (yield* Effect.flip(teams(null).act({ type: "configure", threadId, enabled: true })))
          .reason,
        "missing",
      );
      // Plain non-Git folders enable cleanly in shared mode.
      const plainEnabled = yield* teams(plain).act({ type: "configure", threadId, enabled: true });
      assert.isTrue(plainEnabled.enabled);
      assert.strictEqual(plainEnabled.isolationMode, "none");
      assert.isNull(plainEnabled.branch);

      yield* store.forget(threadId);
      const repoEnabled = yield* teams(cwd).act({ type: "configure", threadId, enabled: true });
      assert.isTrue(repoEnabled.enabled);
      assert.strictEqual(repoEnabled.status, "ready");
      assert.strictEqual(repoEnabled.isolationMode, "none");
      assert.isNull(repoEnabled.branch);

      // A single write task stays in shared mode without creating a worktree.
      yield* teams(cwd).manage(
        threadId,
        {
          action: "plan",
          goal: "Single writer",
          tasks: [{ id: "one", title: "One", description: "Edit app" }],
        },
        false,
      );
      const single = (yield* store.read).teams[0]!;
      assert.strictEqual(single.isolationMode, "none");
      assert.isNotNull(single.baselineSnapshotRef);

      // Adding a second write task upgrades on demand to isolated worktree mode.
      yield* teams(cwd).manage(
        threadId,
        {
          action: "plan",
          goal: "Parallel writers",
          tasks: [
            { id: "one", title: "One", description: "Edit app" },
            { id: "two", title: "Two", description: "Edit second file" },
          ],
        },
        false,
      );
      const multi = (yield* store.read).teams[0]!;
      assert.strictEqual(multi.isolationMode, "worktree");
      assert.match(multi.branch ?? "", /^orchestration\//);
      assert.strictEqual(multi.sourceBranch, "main");
      assert.strictEqual(yield* read(multi.worktreePath ?? "", "app.txt"), "base\n");

      const again = yield* teams(cwd).act({
        type: "configure",
        threadId,
        enabled: true,
        concurrency: 3,
      });
      assert.strictEqual(again.branch, multi.branch);
      assert.strictEqual(again.concurrency, 3);
      assert.strictEqual(yield* run(cwd, "branch", "--show-current"), "main");
    }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live(
  "publishes changes to subscribers, silently carries dirty files into on-demand worktrees, and supports member + undo_round actions",
  () =>
    Effect.gen(function* () {
      const { cwd, git, read, run, store, teams, write } = yield* fixture;
      const { act, manage } = teams(cwd);
      const seen = yield* Queue.unbounded<AgentTeamState>();
      yield* Effect.forkScoped(
        store.subscribe(threadId).pipe(Stream.runForEach((state) => Queue.offer(seen, state))),
      );
      assert.strictEqual((yield* Queue.take(seen)).revision, 0);

      // Dirty working tree enables immediately without popping a blocker error.
      yield* write(cwd, "app.txt", "working\n");
      const withMember = yield* act({
        type: "members",
        threadId,
        action: "add",
        member: {
          id: "role:frontend",
          kind: "role",
          name: "Frontend",
          role: "implementation",
          model: null,
          companionId: null,
        },
      });
      assert.isTrue(withMember.enabled);
      assert.strictEqual(withMember.members?.length, 1);
      assert.isTrue((yield* Queue.take(seen)).revision > 0);

      // Multi-writer plan silently snapshots uncommitted edits into the integration worktree.
      yield* manage(
        threadId,
        {
          action: "plan",
          goal: "Two tasks",
          tasks: [
            { id: "a", title: "A", description: "Edit A" },
            { id: "b", title: "B", description: "Edit B" },
          ],
        },
        false,
      );
      const active = (yield* store.read).teams[0]!;
      assert.strictEqual(active.isolationMode, "worktree");
      assert.strictEqual(yield* read(active.worktreePath ?? "", "app.txt"), "working\n");
      assert.deepEqual((yield* git.inspect(cwd)).dirtyPaths, ["app.txt"]);

      // Banter caps consecutive casual lines to 2.
      yield* manage(threadId, { action: "banter", text: "Cheer 1" }, false);
      yield* manage(threadId, { action: "banter", text: "Cheer 2" }, false);
      const beforeThird = (yield* store.read).teams[0]!.activity?.length ?? 0;
      yield* manage(threadId, { action: "banter", text: "Cheer 3 capped" }, false);
      assert.strictEqual((yield* store.read).teams[0]!.activity?.length ?? 0, beforeThird);

      // Simulate a round edit on disk and verify undo_round restores the baseline snapshot.
      yield* write(cwd, "app.txt", "mutated\n");
      const undone = yield* act({ type: "undo_round", threadId });
      assert.strictEqual(yield* read(cwd, "app.txt"), "working\n");
      assert.strictEqual(undone.status, "ready");

      const disabled = yield* act({ type: "configure", threadId, enabled: false });
      assert.isFalse(disabled.enabled);
      assert.strictEqual(disabled.status, "off");
      assert.strictEqual(yield* run(cwd, "branch", "--show-current"), "main");
    }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live(
  "reviews one committed checkout at a time and delivers only the verified integration head",
  () =>
    Effect.gen(function* () {
      const { cwd, store, git, teams, write, read, run } = yield* fixture;
      const { act, manage } = teams(cwd);
      const setup = act({ type: "configure", threadId, enabled: true });
      const [one, two] = yield* Effect.all([setup, setup], { concurrency: 2 });
      assert.strictEqual(one.branch, two.branch);
      yield* act({ type: "configure", threadId, enabled: false });
      assert.strictEqual((yield* setup).branch, one.branch);
      const firstPlan = yield* manage(
        threadId,
        {
          action: "plan",
          goal: "Update app",
          tasks: [
            { id: "a", title: "App", description: "Edit app", paths: ["src"] },
            { id: "b", title: "Check", description: "Update check", dependencies: ["a"] },
          ],
        },
        false,
      );
      const integration = (yield* store.read).teams[0]!.integration!;
      const checkout = yield* git.createTask({ integration, id: "a", title: "App" });
      yield* write(checkout.cwd, "app.txt", "changed\n");
      yield* run(checkout.cwd, "commit", "-qam", "Update app");
      const deliverySha = yield* run(checkout.cwd, "rev-parse", "HEAD");
      const childThreadId = ThreadId.make("thread:review-child");
      const id = NodeId.make("node:review");
      yield* store.change(threadId, (team) => ({
        ...team,
        tasks: team.tasks.map((job) =>
          job.id === "a"
            ? {
                ...job,
                status: "working" as const,
                attempts: 1,
                delegateId: id,
                childThreadId,
                baseSha: checkout.baseSha,
                worktreePath: checkout.cwd,
                branch: checkout.branch,
              }
            : job,
        ),
      }));
      const finished = {
        id,
        threadId,
        origin: "app_owned" as const,
        status: "completed" as const,
        result: "Checked app",
        updatedAt: yield* DateTime.now,
      };
      yield* observeTask({ store, git }, finished);
      const verdict = {
        action: "accept" as const,
        taskId: "a",
        deliverySha,
        verification: "Checked app.txt",
      };
      assert.strictEqual(
        (yield* Effect.flip(manage(childThreadId, verdict, false))).reason,
        "permission",
      );
      assert.strictEqual(
        (yield* Effect.flip(manage(threadId, verdict, true))).reason,
        "permission",
      );
      assert.strictEqual(
        (yield* Effect.flip(manage(threadId, { ...verdict, deliverySha: checkout.baseSha }, false)))
          .reason,
        "conflict",
      );
      assert.strictEqual(
        (yield* Effect.flip(manage(threadId, verdict, false))).reason,
        "permission",
      );
      const result = yield* manage(threadId, { ...verdict, approvePaths: ["app.txt"] }, false);
      assert.strictEqual(result.tasks[0]?.status, "merged");
      yield* observeTask({ store, git }, finished);
      assert.strictEqual(yield* read(integration.cwd, "app.txt"), "changed\n");
      assert.strictEqual(yield* read(cwd, "app.txt"), "base\n");
      assert.strictEqual(
        (yield* Effect.flip(act({ type: "deliver", threadId }))).reason,
        "blocked",
      );
      // Skipping the final remaining task auto-applies the integrated result cleanly to cwd.
      const completed = yield* act({ type: "task", threadId, taskId: "b", action: "skip" });
      assert.strictEqual(completed.status, "completed");
      assert.isTrue(completed.deliveredToSource);
      assert.strictEqual(yield* read(cwd, "app.txt"), "changed\n");
      const next = yield* manage(
        threadId,
        {
          action: "plan",
          goal: "Second goal",
          tasks: [
            { id: "a", title: "App", description: "Improve app" },
            { id: "c", title: "More", description: "Improve more" },
          ],
        },
        false,
      );
      assert.strictEqual(firstPlan.isolationMode, "worktree");
      assert.notStrictEqual(next.branch, one.branch);
      assert.strictEqual(next.tasks.length, 2);
      assert.strictEqual(next.tasks[0]?.status, "queued");
    }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("routes technical notes only to another active task of the same team", () =>
  Effect.gen(function* () {
    const store = yield* TeamStore.TeamStore;
    const git = yield* Git.AgentOrchestrationGit;
    const childThreadId = ThreadId.make("thread:team-sender");
    const environmentId = EnvironmentId.make("test-peer");
    const sent: string[] = [];
    const { manage } = make({
      store,
      git,
      source: () => Effect.fail(new AgentTeamError({ reason: "missing" })),
      steerRemote: (owner, delegate, text) =>
        Effect.sync(() => {
          assert.strictEqual(owner, threadId);
          assert.strictEqual(delegate, "remote-job");
          sent.push(text);
        }),
    });
    yield* store.configure({
      ...(yield* store.read).settings,
      remoteEnvironments: [environmentId],
    });
    yield* store.change(threadId, (team) => ({
      ...team,
      enabled: true,
      status: "running",
      tasks: [
        {
          ...newJob({ id: "api", title: "API", description: "" }, 1),
          childThreadId,
          status: "working",
        },
        {
          ...newJob({ id: "ui", title: "UI", description: "" }, 1),
          environmentId,
          delegateId: "remote-job",
          status: "working",
          remoteChild: {
            environmentId,
            threadId: ThreadId.make("thread:linked-child"),
            label: "Peer",
          },
        },
      ],
    }));
    const status = yield* manage(childThreadId, { action: "status" }, false);
    assert.deepStrictEqual(status.peers, [{ id: "ui", title: "UI" }]);
    assert.deepStrictEqual(
      status.tasks.map((job) => job.id),
      ["api"],
    );
    const note = { action: "message", taskId: "ui", text: "Use /settings" } as const;
    const result = yield* manage(childThreadId, note, false);
    assert.strictEqual(result.available, 0);
    assert.strictEqual((yield* store.read).teams[0]?.activity?.[0]?.fromTaskId, "api");
    for (const taskId of ["api", "other-team"]) {
      yield* Effect.flip(manage(childThreadId, { ...note, taskId }, false));
    }
    yield* store.change(threadId, (team) => ({
      ...team,
      tasks: team.tasks.map((job) => (job.id === "ui" ? { ...job, status: "completed" } : job)),
    }));
    yield* Effect.flip(manage(childThreadId, note, false));
    assert.deepStrictEqual(sent, ['[Workgroup] Technical note from task "api": Use /settings']);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("applies task controls to the named task and refuses the ones without a child run", () =>
  Effect.gen(function* () {
    const { cwd, store, teams } = yield* fixture;
    const { act } = teams(cwd);
    const now = yield* Clock.currentTimeMillis;
    yield* store.change(threadId, (team) => ({
      ...team,
      enabled: true,
      status: "running",
      tasks: [
        newJob({ id: "a", title: "Login", description: "" }, now),
        newJob({ id: "b", title: "Settings", description: "" }, now),
      ],
    }));

    yield* act({ type: "task", threadId, taskId: "a", action: "priority", priority: 7 });
    yield* act({ type: "task", threadId, taskId: "a", action: "message", text: "halfway" });
    const skipped = yield* act({ type: "task", threadId, taskId: "b", action: "skip" });
    const [a, b] = skipped.tasks;
    assert.strictEqual(a?.priority, 7);
    assert.strictEqual(a?.progress, "halfway");
    assert.strictEqual(b?.status, "skipped");

    assert.strictEqual(
      (yield* Effect.flip(act({ type: "task", threadId, taskId: "missing", action: "skip" })))
        .reason,
      "missing",
    );
    assert.strictEqual(
      (yield* Effect.flip(act({ type: "task", threadId, taskId: "a", action: "stop" }))).reason,
      "unavailable",
    );

    yield* store.change(threadId, (team) => ({
      ...team,
      tasks: [
        ...team.tasks,
        ...["stop", "skip", "resume"].map((id) => ({
          ...newJob({ id, title: id, description: "" }, now),
          status: "working" as const,
        })),
      ],
    }));
    assert.strictEqual((yield* act({ type: "pause", threadId })).status, "paused");
    yield* act({ type: "task", threadId, taskId: "stop", action: "stop" });
    yield* act({ type: "task", threadId, taskId: "skip", action: "skip" });
    const resumed = yield* act({ type: "resume", threadId });
    assert.strictEqual(resumed.status, "running");
    assert.deepStrictEqual(
      resumed.tasks.slice(-3).map((item) => item.status),
      ["cancelled", "skipped", "queued"],
    );
    assert.strictEqual((yield* Effect.flip(act({ type: "keep", threadId }))).reason, "blocked");

    const settings = yield* act({
      type: "settings",
      settings: { ...skipped.settings, retries: 1 },
    });
    assert.isNull(settings.threadId);
    assert.strictEqual(settings.settings.retries, 1);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
