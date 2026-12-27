// oxlint-disable effecttsgo/node-builtin-import -- Test spawns an ephemeral loopback HTTP/WS target server.
import * as NodeHttp from "node:http";
import {
  DEFAULT_COMPANION_PROFILE,
  DEFAULT_COMPANION_PREFERENCES,
  type CompanionDiary,
  DEFAULT_SERVER_SETTINGS,
  EnvironmentId,
  ProjectId,
  ThreadId,
  type CompanionNote,
  type CompanionPortraitAction,
  type CompanionPreferences,
  type ServerSettings,
} from "@t3tools/contracts";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import {
  deriveRouteId,
  deriveVaultCredentials,
  generateRandomSecret,
} from "@t3tools/shared/selfRelay";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeSocket from "@effect/platform-node/NodeSocket";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
  HttpRouter,
  HttpServer,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import * as Socket from "effect/socket/Socket";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as CompanionMemory from "../companion/Memory.ts";
import * as CompanionPortraits from "../companion/Portraits.ts";
import * as ServerConfig from "../config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as ServerSettingsService from "../serverSettings.ts";
import { makeSelfRelayServer } from "./RelayServer.ts";
import * as SelfRelayService from "./SelfRelayService.ts";

const makeHostHarness = Effect.fn("selfRelay.test.makeHostHarness")(function* (input: {
  readonly environmentId: string;
  readonly tempDir: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const scope = yield* Effect.scope;
  const secretsMap = new Map<string, Uint8Array>();

  const secretStore = ServerSecretStore.ServerSecretStore.of({
    get: (key: string) => Effect.sync(() => Option.fromUndefinedOr(secretsMap.get(key))),
    set: (key: string, value: Uint8Array) =>
      Effect.sync(() => {
        secretsMap.set(key, new Uint8Array(value));
      }),
    create: (key: string, value: Uint8Array) =>
      Effect.sync(() => {
        secretsMap.set(key, new Uint8Array(value));
      }),
    delete: (key: string) =>
      Effect.sync(() => {
        secretsMap.delete(key);
      }),
    has: (key: string) => Effect.sync(() => secretsMap.has(key)),
    list: () => Effect.sync(() => Array.from(secretsMap.keys())),
  } as unknown as ServerSecretStore.ServerSecretStore["Service"]);

  const settingsRef = yield* Ref.make<ServerSettings>(DEFAULT_SERVER_SETTINGS);
  const settingsPubSub = yield* PubSub.unbounded<ServerSettings>();
  const settingsService = {
    getSettings: Ref.get(settingsRef),
    updateSettings: (
      patch: Parameters<
        ServerSettingsService.ServerSettingsService["Service"]["updateSettings"]
      >[0],
    ) =>
      Effect.gen(function* () {
        const next = yield* Ref.updateAndGet(settingsRef, (current) =>
          applyServerSettingsPatch(current, patch),
        );
        yield* PubSub.publish(settingsPubSub, next);
        return next;
      }),
    get streamChanges() {
      return Stream.fromPubSub(settingsPubSub);
    },
  } as unknown as ServerSettingsService.ServerSettingsService["Service"];

  const journalRef = yield* Ref.make<{
    notes: ReadonlyArray<CompanionNote>;
    diaries: ReadonlyArray<CompanionDiary>;
    preferences: CompanionPreferences;
    revision: number;
  }>({
    notes: [],
    diaries: [],
    preferences: DEFAULT_COMPANION_PREFERENCES,
    revision: 0,
  });
  const localChangesPubSub = yield* PubSub.sliding<void>(1);
  const memoryService = {
    localChanges: Stream.fromPubSub(localChangesPubSub),
    readSyncSnapshot: () => Ref.get(journalRef),
    applySyncedJournal: (next: {
      readonly notes: ReadonlyArray<CompanionNote>;
      diaries: ReadonlyArray<CompanionDiary>;
      readonly preferences: CompanionPreferences;
    }) =>
      Ref.update(journalRef, (cur) => ({
        notes: [...next.notes],
        diaries: next.diaries,
        preferences: next.preferences,
        revision: cur.revision + 1,
      })),
  } as unknown as CompanionMemory.Memory["Service"];

  const portraitsBuilt = yield* Layer.buildWithScope(
    CompanionPortraits.layer.pipe(
      Layer.provide(
        ServerConfig.layerTest(input.tempDir, path.join(input.tempDir, input.environmentId)).pipe(
          Layer.provide(NodeCrypto.layer),
        ),
      ),
      Layer.provide(Layer.succeed(FileSystem.FileSystem, fs)),
      Layer.provide(Layer.succeed(Path.Path, path)),
    ),
    scope,
  );
  const portraitsService = yield* Effect.serviceOption(CompanionPortraits.Portraits).pipe(
    Effect.provide(portraitsBuilt),
    Effect.flatMap((opt) =>
      Option.isSome(opt) ? Effect.succeed(opt.value) : Effect.die("Missing Portraits service"),
    ),
  );

  const serverEnvironment = {
    getDescriptor: Effect.succeed({
      environmentId: EnvironmentId.make(input.environmentId),
      label: input.environmentId,
      platform: { os: "linux", arch: "x64" },
      serverVersion: "0.1.16",
      capabilities: {},
    }),
  } as unknown as ServerEnvironment.ServerEnvironment["Service"];

  const httpClient = yield* HttpClient.HttpClient;
  const serviceBuilt = yield* Layer.buildWithScope(
    SelfRelayService.layerDirect.pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, httpClient)),
      Layer.provide(Layer.succeed(ServerSecretStore.ServerSecretStore, secretStore)),
      Layer.provide(Layer.succeed(ServerEnvironment.ServerEnvironment, serverEnvironment)),
      Layer.provide(Layer.succeed(ServerSettingsService.ServerSettingsService, settingsService)),
      Layer.provide(Layer.succeed(CompanionMemory.Memory, memoryService)),
      Layer.provide(Layer.succeed(CompanionPortraits.Portraits, portraitsService)),
    ),
    scope,
  );
  const relayService = yield* Effect.serviceOption(SelfRelayService.SelfRelayService).pipe(
    Effect.provide(serviceBuilt),
    Effect.flatMap((opt) =>
      Option.isSome(opt) ? Effect.succeed(opt.value) : Effect.die("Missing SelfRelayService"),
    ),
  );

  return {
    relayService,
    settingsService,
    memoryService,
    portraitsService,
    journalRef,
    localChangesPubSub,
  };
});

describe("SelfRelayServer and SelfRelayService integration", () => {
  it.live("tunnels HTTP, DELETE, and WebSocket traffic and injects hosted relay meta tag", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const scope = yield* Effect.scope;
        const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-self-relay-" });
        const staticDir = path.join(tempDir, "web");
        yield* fs.makeDirectory(staticDir, { recursive: true });
        yield* fs.writeFileString(
          path.join(staticDir, "index.html"),
          "<!doctype html><html><head><title>NagiCode</title></head><body>ok</body></html>",
        );

        const accessToken = "relay-secret-token";
        const relay = yield* makeSelfRelayServer({
          host: "127.0.0.1",
          port: 0,
          dataDir: path.join(tempDir, "relay-data"),
          accessToken,
          staticDir,
        });

        // Boot a tiny local target HTTP + WS server simulating a NagiCode host.
        const targetRoutes = Layer.effectDiscard(
          Effect.gen(function* () {
            const router = yield* HttpRouter.HttpRouter;
            yield* router.add(
              "GET",
              "/api/ping",
              Effect.gen(function* () {
                const req = yield* HttpServerRequest.HttpServerRequest;
                return HttpServerResponse.text(
                  JSON.stringify({
                    ok: true,
                    prefix: req.headers["x-forwarded-prefix"] ?? "",
                    custom: req.headers["x-test"] ?? "",
                    forwardedFor: req.headers["x-forwarded-for"] ?? "",
                  }),
                  { contentType: "application/json" },
                );
              }),
            );
            yield* router.add(
              "DELETE",
              "/api/items/:id",
              Effect.gen(function* () {
                const req = yield* HttpServerRequest.HttpServerRequest;
                return HttpServerResponse.text(`deleted:${req.url}`, { status: 200 });
              }),
            );
            yield* router.add(
              "GET",
              "/ws",
              Effect.gen(function* () {
                const req = yield* HttpServerRequest.HttpServerRequest;
                const socket = yield* req.upgrade;
                yield* Effect.scoped(
                  Effect.gen(function* () {
                    const writer = yield* socket.writer;
                    const { pull } = yield* socket.reader;
                    while (true) {
                      const batch = yield* pull;
                      for (const item of batch) {
                        if (typeof item === "string") {
                          yield* writer.write(`echo:${item}`);
                        } else {
                          yield* writer.write(item);
                        }
                      }
                    }
                  }),
                ).pipe(Effect.ignoreCause);
                return HttpServerResponse.empty();
              }),
            );
          }),
        );
        const targetBuilt = yield* Layer.buildWithScope(
          HttpRouter.serve(targetRoutes, { disableLogger: true }).pipe(
            Layer.provideMerge(
              NodeHttpServer.layer(NodeHttp.createServer, { host: "127.0.0.1", port: 0 }),
            ),
          ),
          scope,
        );
        const targetServer = yield* Effect.serviceOption(HttpServer.HttpServer).pipe(
          Effect.provide(targetBuilt),
        );
        const targetPort =
          Option.isSome(targetServer) &&
          typeof targetServer.value.address !== "string" &&
          "port" in targetServer.value.address
            ? targetServer.value.address.port
            : 0;
        assert.isAbove(targetPort, 0);

        const host = yield* makeHostHarness({ environmentId: "env-host-a", tempDir });
        yield* host.relayService.start({ host: "127.0.0.1", port: targetPort });
        assert.isNull(yield* host.relayService.connectedPublicUrl);
        const configured = yield* host.relayService.configure({
          enabled: true,
          relayUrl: relay.url,
          accessToken,
        });
        assert.isNotNull(configured.routeId);
        assert.isNotNull(configured.publicUrl);

        // Wait for the host tunnel to connect.
        const status = yield* host.relayService.awaitConnected;
        assert.equal(status.phase, "connected");
        assert.equal(relay.activeTunnelCount(), 1);

        const httpClient = yield* HttpClient.HttpClient;

        // 1. Hosted web HTML injects the hosted-relay meta tag and CDN no-store header.
        const htmlRes = yield* httpClient.execute(HttpClientRequest.get(`${relay.url}/`));
        const htmlText = yield* htmlRes.text;
        assert.include(htmlText, '<meta name="nagicode-hosted-relay" content="1">');
        assert.equal(htmlRes.headers["cdn-cache-control"], "no-store");

        // 2. Proxied GET through /r/<routeId>/api/ping forwards headers, CDN IP, and anti-cache/buffering headers.
        const pingRes = yield* httpClient.execute(
          HttpClientRequest.get(`${status.publicUrl}api/ping`).pipe(
            HttpClientRequest.setHeaders({
              "x-test": "hello-relay",
              "cf-connecting-ip": "203.0.113.42",
            }),
          ),
        );
        assert.equal(pingRes.status, 200);
        assert.equal(pingRes.headers["cdn-cache-control"], "no-store");
        assert.equal(pingRes.headers["x-accel-buffering"], "no");
        const pingJson = JSON.parse(yield* pingRes.text) as {
          ok: boolean;
          prefix: string;
          custom: string;
          forwardedFor: string;
        };
        assert.equal(pingJson.ok, true);
        assert.equal(pingJson.prefix, `/r/${status.routeId}`);
        assert.equal(pingJson.custom, "hello-relay");
        assert.equal(pingJson.forwardedFor, "203.0.113.42");

        // 2b. Optional publicRelayUrl splits client CDN domain from direct origin tunnel URL.
        const splitStatus = yield* host.relayService.configure({
          publicRelayUrl: "https://cdn.example.com",
        });
        assert.equal(splitStatus.relayUrl, relay.url);
        assert.equal(splitStatus.publicRelayUrl, "https://cdn.example.com");
        assert.equal(splitStatus.hostedAppUrl, "https://cdn.example.com");
        assert.equal(splitStatus.publicUrl, `https://cdn.example.com/r/${splitStatus.routeId}/`);
        assert.equal(yield* host.relayService.connectedPublicUrl, splitStatus.publicUrl);
        yield* host.relayService.configure({ publicRelayUrl: "" });

        // 3. Proxied DELETE succeeds cleanly.
        const delRes = yield* httpClient.execute(
          HttpClientRequest.delete(`${status.publicUrl}api/items/42`),
        );
        assert.equal(delRes.status, 200);
        assert.equal(yield* delRes.text, "deleted:/api/items/42");

        // 4. Proxied WebSocket echoes text and binary frames over the reverse tunnel.
        const wsUrl = `${status.publicUrl!.replace(/^http/, "ws")}ws`;
        const wsReply = yield* Effect.scoped(
          Effect.gen(function* () {
            const clientSocket = yield* Socket.makeWebSocket(wsUrl, {
              openTimeout: "5 seconds",
            }).pipe(Effect.provide(NodeSocket.layerWebSocketConstructor));
            const writer = yield* clientSocket.writer;
            const { pull } = yield* clientSocket.reader;
            yield* writer.write("hello-iroha");
            const batch = yield* pull;
            return batch[0];
          }),
        );
        assert.equal(wsReply, "echo:hello-iroha");
        yield* host.relayService.configure({ enabled: false });
        assert.isNull(yield* host.relayService.connectedPublicUrl);

        // 5. Wrong preimage on vault is rejected with 403.
        const badVault = yield* httpClient.execute(
          HttpClientRequest.get(
            `${relay.url}/relay/vault/${(yield* Effect.promise(() => deriveVaultCredentials("k1"))).vaultId}/state`,
          ).pipe(
            HttpClientRequest.setHeaders({
              authorization: "Bearer vault.v1.not-a-valid-preimage-at-all",
              "x-relay-token": accessToken,
            }),
          ),
        );
        assert.equal(badVault.status, 403);
      }),
    ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer))),
  );

  it.effect("recovers a disconnected vault without another change and stops on access denial", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-vault-recovery-" });
      const reads = yield* Queue.unbounded<number>();
      let attempts = 0;
      const client = HttpClient.make((request) =>
        Effect.gen(function* () {
          if (request.method === "PUT") {
            return HttpClientResponse.fromWeb(request, Response.json({ revision: 1 }));
          }
          yield* Queue.offer(reads, ++attempts);
          if (attempts === 1) return yield* Effect.never;
          if (attempts <= 4) {
            return yield* new HttpClientError.HttpClientError({
              reason: new HttpClientError.TransportError({ request, cause: "ECONNRESET" }),
            });
          }
          return HttpClientResponse.fromWeb(
            request,
            attempts === 5
              ? Response.json({ profiles: null, journal: null, portraitsManifest: null })
              : new Response(null, { status: 403 }),
          );
        }),
      );
      const { relayService } = yield* makeHostHarness({ environmentId: "env-retry", tempDir }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
      );
      const first = yield* relayService
        .configure({
          enabled: false,
          relayUrl: "https://relay.test",
          syncCompanion: true,
          companionSyncKey: generateRandomSecret(32),
        })
        .pipe(Effect.forkScoped);
      assert.equal(yield* Queue.take(reads), 1);
      yield* TestClock.adjust("10500 millis");
      const pending = (yield* relayService.getStatus).companionSync;
      assert.equal(pending.phase, "syncing");
      assert.isTrue(pending.retrying);
      assert.isNull(pending.lastError);
      for (const delay of ["500 millis", "3 seconds", "5 seconds"] as const) {
        yield* TestClock.adjust(delay);
        yield* Queue.take(reads);
      }
      const failed = (yield* Fiber.join(first)).companionSync;
      assert.equal(failed.phase, "error");
      assert.isTrue(failed.retrying);
      yield* TestClock.adjust("31 seconds");
      assert.equal(yield* Queue.take(reads), 5);

      // syncNow queues behind recovery, so its timestamp proves recovery completed.
      const denied = (yield* relayService.syncNow()).companionSync;
      assert.isNotNull(denied.lastSyncedAt);
      assert.equal(denied.lastError, "Relay vault read failed (403).");
      assert.isFalse(denied.retrying);
      yield* TestClock.adjust("1 minute");
      assert.equal(attempts, 6);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.live(
    "syncs companion profiles, memories, and portraits end-to-end encrypted across two hosts",
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-companion-vault-" });
          const relayDataDir = path.join(tempDir, "relay-data");

          const relay = yield* makeSelfRelayServer({
            host: "127.0.0.1",
            port: 0,
            dataDir: relayDataDir,
          });

          const hostA = yield* makeHostHarness({ environmentId: "env-pc", tempDir });
          const hostB = yield* makeHostHarness({ environmentId: "env-mac", tempDir });

          const syncKey = generateRandomSecret(32);
          const { vaultId } = yield* Effect.promise(() => deriveVaultCredentials(syncKey));

          // Host A creates a custom character, a memory/diary note, and a custom idle portrait.
          const customId = "11111111-1111-4111-8111-111111111111";
          yield* hostA.settingsService.updateSettings({
            companionLibrary: {
              type: "create",
              id: customId,
              profile: {
                name: "日奈",
                address: "老师",
                personality: "认真冷静、有点疲惫但极度可靠。",
                style: "简短克制，关心对方的休息。",
                background: "格黑娜风纪委员会委员长。",
                instructions: "",
              },
            },
          });
          yield* hostA.settingsService.updateSettings({
            companionLibrary: { type: "setSubagentPersonaEnabled", enabled: true },
          });
          yield* Ref.update(hostA.journalRef, (cur) => ({
            ...cur,
            preferences: {
              ...cur.preferences,
              privateThreads: [ThreadId.make("private-a")],
              diaryHour: 18,
            },
            diaries: [
              {
                id: customId + "/2026-12-22",
                author: { id: customId, name: "日奈" },
                date: "2026-12-22T12:00:00.000Z",
                day: "2026-12-22",
                title: "一起工作",
                mood: "开心",
                body: "今天又陪老师改完了一个棘手的 bug。",
                sources: [],
                memoryIds: ["note-1"],
                favorite: false,
                draft: false,
              },
            ],
            notes: [
              {
                id: "note-1",
                text: "老师喜欢深夜写代码时喝乌龙茶",

                date: "2026-12-22T12:00:00.000Z",
                locked: false,
                favorite: true,
                kind: "preference" as const,
              },
            ],
            revision: cur.revision + 1,
          }));
          const portraitBytes = new Uint8Array([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7,
          ]);
          const preview = "data:image/png;base64,iVBORw0KGgo=";
          yield* hostA.portraitsService.save(
            {
              companionId: customId,
              action: "idle" satisfies CompanionPortraitAction,
              contentType: "image/png",
              preview,
            },
            portraitBytes,
          );

          // Also save a > 2 MiB video portrait to exercise chunked CDN-friendly blob upload & commit.
          const largeVideoBytes = new Uint8Array(2 * 1024 * 1024 + 128 * 1024);
          for (let i = 0; i < largeVideoBytes.length; i += 4096) {
            largeVideoBytes[i] = (i / 4096) & 0xff;
          }
          yield* hostA.portraitsService.save(
            {
              companionId: customId,
              action: "coding" satisfies CompanionPortraitAction,
              contentType: "video/mp4",
              preview,
            },
            largeVideoBytes,
          );

          // Configure & sync Host A to Relay.
          const statusA = yield* hostA.relayService.configure({
            enabled: false,
            relayUrl: relay.url,
            syncCompanion: true,
            companionSyncKey: syncKey,
          });
          assert.equal(statusA.companionSync.phase, "synced");
          assert.equal(statusA.companionSync.vaultId, vaultId);

          // Verify the files persisted on the Relay disk are E2EE ciphertext (no plaintext leakage).
          const profilesOnDisk = yield* fs.readFileString(
            path.join(relayDataDir, "vaults", vaultId, "profiles.json"),
          );
          const journalOnDisk = yield* fs.readFileString(
            path.join(relayDataDir, "vaults", vaultId, "journal.json"),
          );
          assert.notInclude(profilesOnDisk, "日奈");
          assert.notInclude(journalOnDisk, "乌龙茶");

          // Configure Host B with the same sync key -> pulls character, memory, and portrait!
          yield* Ref.update(hostB.journalRef, (cur) => ({
            ...cur,
            preferences: { ...cur.preferences, excludedProjects: [ProjectId.make("excluded-b")] },
          }));
          const statusB = yield* hostB.relayService.configure({
            enabled: false,
            relayUrl: relay.url,
            syncCompanion: true,
            companionSyncKey: syncKey,
          });
          assert.equal(statusB.companionSync.phase, "synced");

          const settingsB = yield* hostB.settingsService.getSettings;
          assert.equal(settingsB.companion?.name, "日奈");
          assert.isTrue(settingsB.companion?.subagentPersonaEnabled);
          assert.equal(settingsB.companionLibrary?.activeId, customId);

          const journalB = yield* Ref.get(hostB.journalRef);
          assert.equal(journalB.preferences.diaryHour, 18);
          assert.deepEqual(journalB.preferences.privateThreads, []);
          assert.deepEqual(journalB.preferences.excludedProjects, [ProjectId.make("excluded-b")]);
          assert.equal(journalB.notes.length, 1);
          assert.equal(journalB.notes[0]?.text, "老师喜欢深夜写代码时喝乌龙茶");
          assert.equal(journalB.diaries[0]?.body, "今天又陪老师改完了一个棘手的 bug。");

          const portraitB = yield* hostB.portraitsService.read(customId, "idle");
          assert.deepEqual(Array.from(portraitB.bytes), Array.from(portraitBytes));
          assert.equal(portraitB.metadata.preview, preview);

          const largeVideoB = yield* hostB.portraitsService.read(customId, "coding");
          assert.equal(largeVideoB.bytes.byteLength, largeVideoBytes.byteLength);
          assert.equal(largeVideoB.bytes[0], largeVideoBytes[0]);
          assert.equal(largeVideoB.bytes[4096], largeVideoBytes[4096]);
          assert.equal(
            largeVideoB.bytes[largeVideoB.bytes.length - 1],
            largeVideoBytes[largeVideoBytes.length - 1],
          );

          // Host B adds a second memory and deletes the idle portrait -> Host A syncs and receives both!
          yield* Ref.update(hostB.journalRef, (cur) => ({
            ...cur,
            notes: [
              ...cur.notes,
              {
                id: "note-2",
                text: "Mac 上主要跑移动端的联调",
                date: "2026-12-22T13:00:00.000Z",
                locked: false,
                favorite: false,
                kind: "work" as const,
              },
            ],
            revision: cur.revision + 1,
          }));
          yield* hostB.portraitsService.remove(customId, "idle");
          yield* hostB.relayService.syncNow();

          const statusA2 = yield* hostA.relayService.syncNow();
          assert.equal(statusA2.companionSync.phase, "synced");

          const journalA = yield* Ref.get(hostA.journalRef);
          assert.deepEqual(journalA.preferences.privateThreads, [ThreadId.make("private-a")]);
          assert.deepEqual(journalA.preferences.excludedProjects, []);
          assert.equal(journalA.notes.length, 2);
          assert.equal(journalA.notes[1]?.text, "Mac 上主要跑移动端的联调");

          const portraitsA = yield* hostA.portraitsService.list();
          assert.equal(portraitsA.portraits.length, 1);
          assert.equal(portraitsA.portraits[0]?.action, "coding");

          // Sanity check default profile remains intact when switching back to Iroha.
          assert.equal(DEFAULT_COMPANION_PROFILE.name, "伊吕波");
          assert.isString(yield* Effect.promise(() => deriveRouteId("sanity-secret-123456")));
        }),
      ).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer))),
  );
});
