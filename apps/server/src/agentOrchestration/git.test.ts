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
    const headSha = yield* commit(task.cwd, "worker.txt", "done");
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
