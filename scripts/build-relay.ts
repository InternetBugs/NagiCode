#!/usr/bin/env node
// Builds a standalone zero-dependency nagic-relay.mjs bundle (+ optional web client/) into dist/relay.
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

class RelayBuildError extends Schema.TaggedError<RelayBuildError>()("RelayBuildError", {
  message: Schema.String,
}) {}

const buildRelayCommand = Command.make(
  "build-relay",
  {
    noWeb: Flag.Boolean("no-web").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Skip copying apps/web/dist into dist/relay/client."),
    ),
  },
  (flags) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const repoRoot = yield* path.fromFileUrl(new URL("..", import.meta.url));
      const relayConfigDir = path.join(repoRoot, "deploy/relay");
      const outDir = path.join(relayConfigDir, "dist");

      const vp = yield* resolveSpawnCommand("vp", ["pack"]);
      const child = yield* spawner.spawn(
        ChildProcess.make(vp.command, vp.args, {
          cwd: relayConfigDir,
          stdout: "inherit",
          stderr: "inherit",
          shell: vp.shell,
        }),
      );
      const exitCode = yield* child.exitCode;
      if (exitCode !== 0) {
        return yield* new RelayBuildError({
          message: `vp pack failed with exit code ${exitCode}.`,
        });
      }

      const bundlePath = path.join(outDir, "nagic-relay.mjs");
      const stat = yield* fs.stat(bundlePath);
      const kb = Math.round(Number(stat.size) / 1024);

      const webDist = path.join(repoRoot, "apps/web/dist");
      const clientDir = path.join(outDir, "client");
      let bundledWeb = false;
      if (!flags.noWeb && (yield* fs.exists(path.join(webDist, "index.html")))) {
        yield* fs.remove(clientDir, { recursive: true, force: true });
        yield* fs.copy(webDist, clientDir);
        bundledWeb = true;
      }

      yield* Console.log(`Built standalone relay: ${bundlePath} (${kb} KB)`);
      yield* Console.log(
        `  Hosted web UI: ${bundledWeb ? clientDir : "not included (run vp run --filter @t3tools/web build first, or run headless)"}`,
      );
      yield* Console.log(`  Run anywhere:  node ${bundlePath} --port 8787 --data-dir ./relay-data`);
    }),
);

Command.run(buildRelayCommand, { version: "0.1.0" }).pipe(
  Effect.scoped,
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
