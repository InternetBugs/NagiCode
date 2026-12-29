import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as Git from "./git.ts";

const layer = Git.layer.pipe(
  Layer.provideMerge(GitVcsDriver.layer),
  Layer.provideMerge(ServerSettings.layerTest()),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "t3-team-" })),
  Layer.provide(VcsProcess.layer),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const git = yield* Git.AgentOrchestrationGit;
  const driver = yield* GitVcsDriver.GitVcsDriver;
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "t3-src-" });
  const run = Effect.fn("fixture.git")(function* (dir: string, ...args: string[]) {
    return (yield* driver.execute({
      cwd: dir,
      args,
      operation: "AgentOrchestrationGit.test",
    })).stdout.trimEnd();
  });
  const write = (dir: string, file: string, body: string) =>
    fs.writeFileString(path.join(dir, file), body);
  const commit = Effect.fn("fixture.commit")(function* (dir: string, file: string, body: string) {
    yield* write(dir, file, body);
    yield* run(dir, "add", "--", file);
    yield* run(dir, "commit", "-qm", "Change " + file);
    return yield* run(dir, "rev-parse", "HEAD");
  });
  yield* run(cwd, "init", "-q", "--initial-branch=main");
  yield* run(cwd, "config", "user.name", "Test");
  yield* run(cwd, "config", "user.email", "test@example.com");
  const sourceSha = yield* commit(cwd, "app.txt", "base\n");
  const create = { cwd, id: "goal-1", title: "Tooling" };
  return { git, fs, path, cwd, run, write, commit, sourceSha, create };
});

it.live(
  "copies only the selected working files without changing the source HEAD, index or dirty files",
  () =>
    Effect.gen(function* () {
      const { git, fs, path, cwd, run, write, sourceSha, create } = yield* fixture;
      yield* write(cwd, "app.txt", "staged\n");
      yield* run(cwd, "add", "app.txt");
      yield* write(cwd, "app.txt", "working\n");
      yield* write(cwd, "file with spaces.txt", "include");
      yield* write(cwd, "private.txt", "exclude");
      const index = path.join(cwd, ".git", "index");
      const before = yield* fs.readFile(index);
      const state = yield* git.inspect(cwd);
      assert.deepEqual(state.dirtyPaths.toSorted(), [
        "app.txt",
        "file with spaces.txt",
        "private.txt",
      ]);
      assert.strictEqual((yield* Effect.flip(git.createIntegration(create))).reason, "dirty");
      assert.strictEqual(
        (yield* Effect.flip(
          git.createIntegration({ ...create, includeChanges: ["../private.txt"] }),
        )).reason,
        "invalid-selection",
      );

      const integration = yield* git.createIntegration({
        ...create,
        includeChanges: ["app.txt", "file with spaces.txt"],
      });
      assert.strictEqual(integration.sourceSha, sourceSha);
      assert.strictEqual(yield* run(integration.cwd, "rev-parse", "HEAD^"), sourceSha);
      assert.strictEqual(yield* run(integration.cwd, "show", "HEAD:app.txt"), "working");
      assert.strictEqual(
        yield* run(integration.cwd, "show", "HEAD:file with spaces.txt"),
        "include",
      );
      assert.isFalse(yield* fs.exists(path.join(integration.cwd, "private.txt")));
      const committed = yield* git.createIntegration({
        ...create,
        id: "goal-2",
        includeChanges: false,
      });
      assert.strictEqual(committed.baseSha, sourceSha);
      assert.deepEqual(yield* git.inspect(cwd), state);
      assert.deepEqual(yield* fs.readFile(index), before);
    }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("records the exact task commits and refuses shared, foreign or switched checkouts", () =>
  Effect.gen(function* () {
    const { git, cwd, run, commit, create } = yield* fixture;
    const integration = yield* git.createIntegration(create);
    const task = yield* git.createTask({ integration, id: "part-1", title: "Worker" });
    const review = yield* git.createTask({ integration, id: "part-1", title: "Worker" });
    assert.notEqual(review.branch, task.branch);
    assert.isTrue(yield* git.cleanup({ integration, task: review }));
    const headSha = yield* commit(task.cwd, "worker.txt", "done");
    assert.isFalse(yield* git.cleanup({ integration, task }));
    const attached = yield* git.attachTask({ integration, ...task });
    assert.isFalse(attached.owned);
    assert.deepEqual(yield* git.delivery({ integration, task: attached }), {
      headSha,
      commits: [headSha],
      changedPaths: ["worker.txt"],
    });
    const invalid = (checkout: Git.TaskCheckout) =>
      Effect.flip(git.attachTask({ integration, ...checkout }));
    assert.strictEqual(
      (yield* invalid({ ...task, cwd, branch: "main" })).reason,
      "invalid-checkout",
    );
    assert.strictEqual((yield* invalid({ ...task, ...integration })).reason, "invalid-checkout");
    const foreign = yield* fixture;
    const other = yield* git.createIntegration({ ...foreign.create, id: "other" });
    assert.strictEqual((yield* invalid({ ...task, ...other })).reason, "invalid-checkout");
    yield* run(task.cwd, "switch", "-qc", "unrelated");
    assert.strictEqual(
      (yield* Effect.flip(git.delivery({ integration, task }))).reason,
      "invalid-checkout",
    );
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live(
  "merges through a validated candidate, replays receipts, cleans up, reverts and delivers",
  () =>
    Effect.gen(function* () {
      const { git, fs, path, cwd, commit, create, sourceSha } = yield* fixture;
      const integration = yield* git.createIntegration(create);
      const pass: Git.Validation["validate"] = () => Effect.succeed(true);
      const taskA = yield* git.createTask({ integration, id: "part-a", title: "Alpha" });
      const shaA = yield* commit(taskA.cwd, "alpha.txt", "alpha");

      const refused = yield* Effect.flip(
        git.merge({
          integration,
          task: taskA,
          deliverySha: shaA,
          validate: () => Effect.succeed(false),
        }),
      );
      assert.strictEqual(refused.reason, "validation");
      assert.strictEqual((yield* git.inspect(integration.cwd)).headSha, integration.baseSha);

      const seen: { headSha: string; changedPaths: readonly string[] }[] = [];
      const record: Git.Validation["validate"] = (candidate) =>
        Effect.sync(() => {
          seen.push({ headSha: candidate.headSha, changedPaths: candidate.changedPaths });
          return true;
        });
      const receiptA = yield* git.merge({
        integration,
        task: taskA,
        deliverySha: shaA,
        validate: (candidate) =>
          fs.exists(path.join(candidate.cwd, "alpha.txt")).pipe(
            Effect.orElseSucceed(() => false),
            Effect.flatMap((exists) => (exists ? record(candidate) : Effect.succeed(false))),
          ),
      });
      assert.deepEqual(receiptA, {
        branch: integration.branch,
        beforeSha: integration.baseSha,
        afterSha: seen[0]?.headSha,
        deliverySha: shaA,
        strategy: "merge",
      });
      assert.deepEqual(seen[0]?.changedPaths, ["alpha.txt"]);
      assert.strictEqual((yield* git.inspect(integration.cwd)).headSha, receiptA.afterSha);
      // A retried merge of the same delivery returns the recorded receipt without moving the branch.
      assert.deepEqual(
        yield* git.merge({ integration, task: taskA, deliverySha: shaA, validate: pass }),
        receiptA,
      );
      assert.strictEqual((yield* git.inspect(integration.cwd)).headSha, receiptA.afterSha);

      const taskB = yield* git.createTask({ integration, id: "part-b", title: "Beta" });
      const shaB = yield* commit(taskB.cwd, "app.txt", "beta\n");
      const mainline = yield* commit(integration.cwd, "app.txt", "mainline\n");
      assert.strictEqual(
        (yield* Effect.flip(
          git.merge({ integration, task: taskB, deliverySha: shaA, validate: pass }),
        )).reason,
        "stale",
      );
      const conflict = yield* Effect.flip(
        git.merge({ integration, task: taskB, deliverySha: shaB, validate: pass }),
      );
      assert.strictEqual(conflict.reason, "conflict");
      assert.deepEqual(conflict.paths, ["app.txt"]);
      assert.strictEqual((yield* git.inspect(integration.cwd)).headSha, mainline);

      assert.isTrue(yield* git.cleanup({ integration, task: taskA, receipt: receiptA }));
      assert.isFalse(yield* fs.exists(taskA.cwd));
      assert.isFalse(yield* git.cleanup({ integration, task: taskB, receipt: receiptA }));

      const reverted = yield* git.revert({ integration, receipt: receiptA, validate: pass });
      assert.strictEqual(reverted.strategy, "squash");
      assert.strictEqual((yield* git.inspect(integration.cwd)).headSha, reverted.afterSha);
      assert.isFalse(yield* fs.exists(path.join(integration.cwd, "alpha.txt")));
      assert.strictEqual(
        (yield* Effect.flip(git.revert({ integration, receipt: receiptA, validate: pass }))).reason,
        "invalid-receipt",
      );

      const taskC = yield* git.createTask({ integration, id: "part-c", title: "Gamma" });
      const shaC = yield* commit(taskC.cwd, "gamma.txt", "gamma");
      const receiptC = yield* git.merge({
        integration,
        task: taskC,
        deliverySha: shaC,
        strategy: "rebase",
        validate: pass,
      });
      assert.strictEqual(receiptC.beforeSha, reverted.afterSha);
      const deliverInput = {
        integration,
        deliverySha: receiptC.afterSha,
        targetBranch: "main",
        validate: record,
      };
      assert.strictEqual(
        (yield* Effect.flip(git.deliver({ ...deliverInput, expectedTargetSha: receiptC.afterSha })))
          .reason,
        "stale",
      );
      const delivered = yield* git.deliver({ ...deliverInput, expectedTargetSha: sourceSha });
      assert.strictEqual(delivered.branch, "main");
      assert.strictEqual(delivered.beforeSha, sourceSha);
      assert.strictEqual(delivered.afterSha, seen.at(-1)?.headSha);
      assert.strictEqual((yield* git.inspect(cwd)).headSha, delivered.afterSha);
      assert.strictEqual(yield* fs.readFileString(path.join(cwd, "app.txt")), "mainline\n");
      assert.strictEqual(yield* fs.readFileString(path.join(cwd, "gamma.txt")), "gamma");
      assert.isFalse(yield* fs.exists(path.join(cwd, "alpha.txt")));
    }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live(
  "captures and restores hidden baselines, auto-commits worktree dirt, and applies or reverts workspace diffs safely",
  () =>
    Effect.gen(function* () {
      const { git, fs, path, cwd, write, create } = yield* fixture;
      // Leave an uncommitted local edit before the round starts.
      yield* write(cwd, "app.txt", "user-wip\n");
      const baseline = yield* git.captureBaseline({ cwd, id: "round-1" });
      assert.isNotNull(baseline);
      if (!baseline) return;

      const integration = yield* git.createIntegration({
        ...create,
        id: "round-1",
        includeChanges: true,
      });
      const task = yield* git.createTask({ integration, id: "feature", title: "Feature" });
      // Simulate a worker that forgets to run `git commit`.
      yield* write(task.cwd, "feature.txt", "hello workgroup\n");
      assert.isTrue(
        yield* git.commitWorktreeChanges({ integration, task, message: "Auto commit feature" }),
      );
      const delivered = yield* git.delivery({ integration, task });
      assert.deepEqual(delivered.changedPaths, ["feature.txt"]);

      const merged = yield* git.merge({
        integration,
        task,
        deliverySha: delivered.headSha,
        validate: () => Effect.succeed(true),
      });
      const applied = yield* git.applyToWorkspace({ integration, deliverySha: merged.afterSha });
      assert.deepEqual(applied.changedPaths, ["feature.txt"]);
      assert.strictEqual(
        yield* fs.readFileString(path.join(cwd, "feature.txt")),
        "hello workgroup\n",
      );
      assert.strictEqual(yield* fs.readFileString(path.join(cwd, "app.txt")), "user-wip\n");

      // Single-member revert cleanly undoes only that task's file while preserving user WIP.
      yield* git.revertReceiptFromWorkspace({ integration, receipt: merged });
      assert.isFalse(yield* fs.exists(path.join(cwd, "feature.txt")));
      assert.strictEqual(yield* fs.readFileString(path.join(cwd, "app.txt")), "user-wip\n");

      // Re-apply and test Undo Whole Round restoring the exact pre-round baseline snapshot.
      yield* git.applyToWorkspace({ integration, deliverySha: merged.afterSha });
      assert.isTrue(yield* fs.exists(path.join(cwd, "feature.txt")));
      yield* git.restoreBaseline({ cwd, ref: baseline.ref });
      assert.isFalse(yield* fs.exists(path.join(cwd, "feature.txt")));
      assert.strictEqual(yield* fs.readFileString(path.join(cwd, "app.txt")), "user-wip\n");
    }).pipe(Effect.scoped, Effect.provide(layer)),
);
