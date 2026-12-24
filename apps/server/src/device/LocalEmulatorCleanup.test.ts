import { describe, expect, it } from "@effect/vitest";
import {
  LOCAL_DEVICE_HOST_ID,
  ThreadId,
  type DeviceSession,
  type ThreadId as ThreadIdType,
} from "@t3tools/contracts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Scope from "effect/Scope";
import * as TestClock from "effect/testing/TestClock";
import * as ServerSettings from "../serverSettings.ts";
import * as LocalEmulatorCleanup from "./LocalEmulatorCleanup.ts";

const serial = "emulator-5554";

const emulatorHost = (
  commands: Array<string>,
  identity: { transport: string; bootId: string },
): LocalEmulatorCleanup.EmulatorHost => ({
  hostId: LOCAL_DEVICE_HOST_ID,
  run: (_command, args) =>
    Effect.sync(() => {
      commands.push(args.join(" "));
      if (args[0] === "devices") {
        return {
          code: 0,
          stdout: `${serial}          device product:sdk_gphone64 transport_id:${identity.transport}\n`,
          stderr: "",
        };
      }
      if (args.includes("cat")) return { code: 0, stdout: `${identity.bootId}\n`, stderr: "" };
      return { code: 0, stdout: "", stderr: "" };
    }),
});

const session = (threadId: ThreadIdType): DeviceSession => ({
  threadId,
  hostId: LOCAL_DEVICE_HOST_ID,
  deviceId: serial,
  platform: "android",
  openedAt: "1970-01-01T00:00:00.000Z",
});

const setup = Effect.fn("LocalEmulatorCleanupTest.setup")(function* (options: {
  readonly settings?: Parameters<typeof ServerSettings.layerTest>[0];
  readonly sessions?: ReadonlyArray<DeviceSession>;
  readonly busy?: boolean;
}) {
  const scope = yield* Scope.make();
  const commands: Array<string> = [];
  const identity = { transport: "3", bootId: "boot-a" };
  const cleanup = yield* LocalEmulatorCleanup.make().pipe(
    Effect.provide(
      ServerSettings.layerTest({ androidEmulatorIdleMinutes: 10, ...options.settings }),
    ),
  );
  yield* cleanup.register(emulatorHost(commands, identity), serial);
  const stopped: Array<string> = [];
  yield* cleanup
    .start(
      Effect.succeed(options.sessions ?? []),
      () => Effect.succeed(options.busy ?? false),
      (target, idle) =>
        Effect.sync(() => {
          if (!idle()) return;
          stopped.push(target);
          cleanup.forget(LOCAL_DEVICE_HOST_ID, target);
        }),
    )
    .pipe(Scope.provide(scope));
  return { cleanup, commands, identity, scope, stopped };
});

describe("LocalEmulatorCleanup", () => {
  it.effect("shuts down an emulator it booted once nothing has used it", () =>
    Effect.gen(function* () {
      const { commands, scope, stopped } = yield* setup({});
      yield* TestClock.adjust(Duration.minutes(11));
      expect(stopped).toEqual([serial]);
      expect(commands.join("\n")).not.toContain("emu kill");
      yield* Scope.close(scope, Exit.void);
    }),
  );

  it.effect("keeps an emulator a running thread drives", () =>
    Effect.gen(function* () {
      const { scope, stopped } = yield* setup({
        sessions: [session(ThreadId.make("thread-1"))],
        busy: true,
      });
      yield* TestClock.adjust(Duration.minutes(11));
      expect(stopped).toEqual([]);
      yield* Scope.close(scope, Exit.void);
    }),
  );

  it.effect("keeps an emulator a client is watching", () =>
    Effect.gen(function* () {
      const { cleanup, scope, stopped } = yield* setup({});
      const viewer = yield* Scope.make();
      yield* cleanup.watch(serial).pipe(Scope.provide(viewer));
      yield* TestClock.adjust(Duration.minutes(11));
      expect(stopped).toEqual([]);
      yield* Scope.close(viewer, Exit.void);
      yield* Scope.close(scope, Exit.void);
    }),
  );

  it.effect("leaves an emulator that replaced the one it booted running", () =>
    Effect.gen(function* () {
      const { commands, identity, scope, stopped } = yield* setup({
        settings: { androidEmulatorIdleMinutes: 0 },
      });
      identity.bootId = "boot-b";
      yield* Scope.close(scope, Exit.void);
      expect(stopped).toEqual([]);
      expect(commands.join("\n")).not.toContain("emu kill");
    }),
  );

  it.effect("stops the emulators it owns when the server exits", () =>
    Effect.gen(function* () {
      const { commands, scope } = yield* setup({ settings: { androidEmulatorIdleMinutes: 0 } });
      yield* Scope.close(scope, Exit.void);
      expect(commands).toContain(`-s ${serial} emu kill`);
    }),
  );

  it.effect("leaves emulators running on exit when the setting is off", () =>
    Effect.gen(function* () {
      const { commands, scope } = yield* setup({
        settings: { androidEmulatorIdleMinutes: 0, shutdownAndroidEmulatorsOnExit: false },
      });
      yield* Scope.close(scope, Exit.void);
      expect(commands.join("\n")).not.toContain("emu kill");
    }),
  );
});
