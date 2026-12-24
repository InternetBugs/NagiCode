import { LOCAL_DEVICE_HOST_ID, type DeviceSession, type ThreadId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Duration from "effect/Duration";
import type { DeviceReadiness } from "./DeviceService.ts";
import * as ServerSettings from "../serverSettings.ts";

/** Only adb on the local host matters for stopping what this server booted. */
export type EmulatorHost = Pick<DeviceReadiness, "hostId" | "run">;

interface OwnedEmulator {
  readonly serial: string;
  readonly identity: string;
  readonly ready: EmulatorHost;
  lastUsed: number;
  viewers: number;
}

/** Gone means adb answered without the serial; Unknown means adb could not tell. */
type EmulatorIdentity =
  | { readonly _tag: "Identified"; readonly value: string }
  | { readonly _tag: "Gone" }
  | { readonly _tag: "Unknown" };

// AVDs can reuse both the port and a snapshot's boot ID, so an identity needs the adb transport as
// well. An adb reconnect therefore drops ownership, which leaves the emulator running like a foreign one.
const identify = Effect.fn("LocalEmulatorCleanup.identify")(function* (
  ready: EmulatorHost,
  serial: string,
): Effect.fn.Return<EmulatorIdentity> {
  const options = { timeoutMs: 1500 };
  const listing = yield* ready.run("adb", ["devices", "-l"], options);
  if (listing.code !== 0) return { _tag: "Unknown" };
  const line = listing.stdout.split(/\r?\n/).find((row) => row.split(/\s+/)[0] === serial);
  if (!line) return { _tag: "Gone" };
  const transport = line.match(/\btransport_id:(\d+)\b/)?.[1];
  if (!transport) return { _tag: "Unknown" };
  const boot = yield* ready.run(
    "adb",
    ["-t", transport, "shell", "cat", "/proc/sys/kernel/random/boot_id"],
    options,
  );
  if (boot.code !== 0 || !boot.stdout.trim()) return { _tag: "Unknown" };
  return { _tag: "Identified", value: transport + ":" + boot.stdout.trim() };
});

export const make = Effect.fn("LocalEmulatorCleanup.make")(function* () {
  const settings = yield* ServerSettings.ServerSettingsService;
  const owned = new Map<string, OwnedEmulator>();

  const register = Effect.fn("LocalEmulatorCleanup.register")(function* (
    ready: EmulatorHost,
    serial: string,
  ) {
    if (ready.hostId !== LOCAL_DEVICE_HOST_ID || !/^emulator-\d+$/.test(serial)) return;
    const identity = yield* identify(ready, serial);
    if (identity._tag !== "Identified") {
      yield* Effect.logWarning("Could not identify newly booted emulator for automatic shutdown", {
        serial,
      });
      return;
    }
    owned.set(serial, {
      serial,
      identity: identity.value,
      ready,
      lastUsed: yield* Clock.currentTimeMillis,
      viewers: 0,
    });
  });

  const touch = Effect.fn("LocalEmulatorCleanup.touch")(function* (hostId: string, serial: string) {
    const entry = hostId === LOCAL_DEVICE_HOST_ID && owned.get(serial);
    if (entry) entry.lastUsed = yield* Clock.currentTimeMillis;
  });

  const watch = (serial: string) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const entry = owned.get(serial);
        if (entry) entry.viewers++;
        return entry;
      }),
      (entry) =>
        Effect.gen(function* () {
          if (!entry) return;
          entry.lastUsed = yield* Clock.currentTimeMillis;
          entry.viewers--;
        }),
    ).pipe(Effect.asVoid);

  const forget = (hostId: string, serial: string) => {
    if (hostId === LOCAL_DEVICE_HOST_ID) owned.delete(serial);
  };

  const stillOwned = Effect.fn("LocalEmulatorCleanup.stillOwned")(function* (entry: OwnedEmulator) {
    const identity = yield* identify(entry.ready, entry.serial);
    if (owned.get(entry.serial) !== entry) return false;
    if (identity._tag === "Identified" && identity.value === entry.identity) return true;
    // An emulator replaced on the port is no longer one this server booted.
    if (identity._tag !== "Unknown") owned.delete(entry.serial);
    return false;
  });

  const stopOwned = Effect.gen(function* () {
    if (!owned.size || !(yield* settings.getSettings).shutdownAndroidEmulatorsOnExit) return;
    yield* Effect.forEach(
      [...owned.values()],
      (entry) =>
        Effect.gen(function* () {
          if (!(yield* stillOwned(entry))) return;
          // The hub waits for adb to confirm disappearance, longer than desktop's exit deadline.
          const result = yield* entry.ready.run("adb", ["-s", entry.serial, "emu", "kill"], {
            timeoutMs: 1500,
          });
          if (result.code !== 0) {
            yield* Effect.logWarning("Could not stop emulator on exit", { serial: entry.serial });
            return;
          }
          if (owned.get(entry.serial) === entry) owned.delete(entry.serial);
        }),
      { concurrency: "unbounded", discard: true },
    );
  }).pipe(
    Effect.catch((cause) => Effect.logWarning("Could not check emulator exit settings", { cause })),
  );

  const start = Effect.fn("LocalEmulatorCleanup.start")(function* (
    sessions: Effect.Effect<ReadonlyArray<DeviceSession>>,
    threadBusy: (id: ThreadId) => Effect.Effect<boolean>,
    shutdown: (serial: string, idle: () => boolean) => Effect.Effect<void>,
  ) {
    yield* Effect.addFinalizer(() => stopOwned);
    const check = Effect.gen(function* () {
      if (!owned.size) return;
      const { androidEmulatorIdleMinutes: minutes } = yield* settings.getSettings;
      if (!minutes) return;
      const now = yield* Clock.currentTimeMillis;
      for (const entry of owned.values()) {
        if (entry.viewers > 0) continue;
        const users = (yield* sessions).filter(
          (session) => session.hostId === LOCAL_DEVICE_HOST_ID && session.deviceId === entry.serial,
        );
        let busy = false;
        for (const session of users) {
          if (yield* threadBusy(session.threadId)) busy = true;
        }
        if (busy) {
          entry.lastUsed = now;
          continue;
        }
        const idle = () =>
          owned.get(entry.serial) === entry &&
          entry.viewers === 0 &&
          now - entry.lastUsed >= Duration.toMillis(Duration.minutes(minutes));
        if (idle() && (yield* stillOwned(entry))) yield* shutdown(entry.serial, idle);
      }
    }).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("Could not check emulator idle settings", { cause }),
      ),
    );
    yield* Effect.sleep("15 seconds").pipe(
      Effect.andThen(check),
      Effect.forever,
      Effect.forkScoped,
    );
  });

  return { register, touch, watch, forget, start, stopOwned };
});
