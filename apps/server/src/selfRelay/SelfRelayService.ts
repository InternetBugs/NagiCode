import type {
  SelfRelayCompanionSyncPhase,
  SelfRelayConfigureRequest,
  SelfRelayStatus,
  SelfRelayTunnelPhase,
} from "@t3tools/contracts";
import {
  buildRelayPublicUrl,
  buildRelayTunnelUrl,
  decodeTunnelBinaryFrame,
  deriveRouteId,
  deriveVaultCredentials,
  encodeTunnelBinaryFrame,
  formatRouteAuthorizationHeader,
  generateRandomSecret,
  normalizeSelfRelayUrl,
  SELF_RELAY_BINARY_TAG,
  SELF_RELAY_TOKEN_HEADER,
  type SelfRelayTunnelControlMessage,
} from "@t3tools/shared/selfRelay";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FiberHandle from "effect/FiberHandle";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpClient, HttpClientRequest, type HttpMethod } from "effect/http";
import * as Socket from "effect/socket/Socket";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as CompanionMemory from "../companion/Memory.ts";
import * as CompanionPortraits from "../companion/Portraits.ts";
import { upstreamWebSocketConstructor } from "../device/DeviceHubProxy.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as ServerSettingsService from "../serverSettings.ts";
import { reconcileCompanionVault } from "./CompanionVaultSync.ts";

const CONFIG_SECRET_KEY = "self-relay-config";
const TUNNEL_CHUNK_BYTES = 64 * 1024;
const HEARTBEAT_INTERVAL = Duration.seconds(20);
const HEARTBEAT_TIMEOUT_MS = 50_000;
const RECONNECT_INITIAL_MS = 300;
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const HEALTHY_SESSION_RESET_MS = 10_000;
const LOCAL_SYNC_DEBOUNCE = Duration.millis(400);
const VAULT_RETRY_DELAYS = [Duration.seconds(1), Duration.seconds(3), Duration.seconds(5)];
const VAULT_RECOVERY_DELAY = Duration.seconds(30);

function jitteredDelayMs(baseMs: number): number {
  const sample = new Uint32Array(1);
  globalThis.crypto.getRandomValues(sample);
  const ratio = 0.75 + (sample[0]! / 0xffff_ffff) * 0.5;
  return Math.max(100, Math.round(baseMs * ratio));
}

const UnknownJson = Schema.fromJsonString(Schema.Unknown);
const decodeUnknownJson = Schema.decodeUnknownOption(UnknownJson);

interface StoredSelfRelayConfig {
  readonly enabled: boolean;
  readonly relayUrl: string;
  readonly publicRelayUrl: string;
  readonly accessToken: string;
  readonly useSubdomain: boolean;
  readonly routeSecret: string;
  readonly syncCompanion: boolean;
  readonly companionSyncKey: string;
}

function publicUrlForRoute(config: StoredSelfRelayConfig, routeId: string) {
  return buildRelayPublicUrl({
    relayUrl: config.publicRelayUrl || config.relayUrl,
    routeId,
    useSubdomain: config.useSubdomain,
  });
}

const DEFAULT_STORED_CONFIG: StoredSelfRelayConfig = {
  enabled: false,
  relayUrl: "",
  publicRelayUrl: "",
  accessToken: "",
  useSubdomain: false,
  routeSecret: "",
  syncCompanion: true,
  companionSyncKey: "",
};

interface RuntimeState {
  readonly phase: SelfRelayTunnelPhase;
  readonly routeId: string | null;
  readonly connectedAt: string | null;
  readonly lastError: string | null;
  readonly syncPhase: SelfRelayCompanionSyncPhase;
  readonly syncRetrying: boolean;
  readonly vaultId: string | null;
  readonly lastSyncedAt: string | null;
  readonly syncError: string | null;
}

const INITIAL_RUNTIME_STATE: RuntimeState = {
  phase: "disabled",
  routeId: null,
  connectedAt: null,
  lastError: null,
  syncPhase: "disabled",
  syncRetrying: false,
  vaultId: null,
  lastSyncedAt: null,
  syncError: null,
};

export class SelfRelayInvalidConfigError extends Schema.TaggedError<SelfRelayInvalidConfigError>()(
  "SelfRelayInvalidConfigError",
  { reason: Schema.String },
) {
  override get message(): string {
    return this.reason;
  }
}

export class SelfRelayOperationError extends Schema.TaggedError<SelfRelayOperationError>()(
  "SelfRelayOperationError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}

interface ActiveLocalHttpStream {
  readonly bodyQueue: Queue.Queue<Uint8Array, Cause.Done>;
  readonly fiber: Fiber.Fiber<void, never>;
}

interface ActiveLocalWsStream {
  readonly outboundQueue: Queue.Queue<Uint8Array | string, Cause.Done>;
  readonly fiber: Fiber.Fiber<void, never>;
}

function companionSettingsSignature(settings: {
  readonly companion: unknown;
  readonly companionLibrary: unknown;
}): string {
  return JSON.stringify([settings.companion, settings.companionLibrary]);
}

function toHttpMethod(method: string): HttpMethod.HttpMethod {
  const upper = method.toUpperCase();
  if (
    upper === "GET" ||
    upper === "POST" ||
    upper === "PUT" ||
    upper === "PATCH" ||
    upper === "DELETE" ||
    upper === "HEAD" ||
    upper === "OPTIONS"
  ) {
    return upper;
  }
  return "GET";
}

function isBodylessMethod(method: HttpMethod.HttpMethod): boolean {
  return method === "GET" || method === "HEAD" || method === "OPTIONS";
}

const make = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  const serverEnvironment = yield* ServerEnvironment.ServerEnvironment;
  const serverSettings = yield* ServerSettingsService.ServerSettingsService;
  const memory = yield* CompanionMemory.Memory;
  const portraits = yield* CompanionPortraits.Portraits;
  const scope = yield* Effect.scope;

  const configLock = yield* Semaphore.make(1);
  const syncLock = yield* Semaphore.make(1);
  const configRef = yield* Ref.make<StoredSelfRelayConfig>(DEFAULT_STORED_CONFIG);
  const runtimeRef = yield* Ref.make<RuntimeState>(INITIAL_RUNTIME_STATE);
  const localTargetRef = yield* Ref.make<{ readonly host: string; readonly port: number } | null>(
    null,
  );
  const tunnelFiberRef = yield* Ref.make<Fiber.Fiber<void, never> | null>(null);
  const activeTunnelRef = yield* Ref.make<{
    readonly sendControl: (message: SelfRelayTunnelControlMessage) => Effect.Effect<void>;
    readonly publicUrl: string;
  } | null>(null);
  const syncTriggerPubSub = yield* PubSub.sliding<"change" | "retry">(1);
  const recoveryTimer = yield* FiberHandle.make<void>();
  const phasePubSub = yield* PubSub.unbounded<SelfRelayTunnelPhase>();
  const routeChangesPubSub = yield* PubSub.unbounded<void>();

  const updateRuntime = (fn: (state: RuntimeState) => RuntimeState) =>
    Ref.modify(runtimeRef, (prev) => {
      const next = fn(prev);
      return [prev.phase !== next.phase ? next.phase : null, next] as const;
    }).pipe(
      Effect.flatMap((changedPhase) =>
        changedPhase ? PubSub.publish(phasePubSub, changedPhase).pipe(Effect.asVoid) : Effect.void,
      ),
    );

  let applyingRemoteSettings = false;

  const loadConfig = Effect.gen(function* () {
    const raw = yield* secrets
      .get(CONFIG_SECRET_KEY)
      .pipe(Effect.orElseSucceed(() => Option.none()));
    if (Option.isNone(raw)) return DEFAULT_STORED_CONFIG;
    const parsedOpt = decodeUnknownJson(new TextDecoder().decode(raw.value));
    if (
      Option.isNone(parsedOpt) ||
      typeof parsedOpt.value !== "object" ||
      parsedOpt.value === null
    ) {
      return DEFAULT_STORED_CONFIG;
    }
    const parsed = parsedOpt.value as Partial<StoredSelfRelayConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      relayUrl: typeof parsed.relayUrl === "string" ? parsed.relayUrl : "",
      publicRelayUrl: typeof parsed.publicRelayUrl === "string" ? parsed.publicRelayUrl : "",
      accessToken: typeof parsed.accessToken === "string" ? parsed.accessToken : "",
      useSubdomain: Boolean(parsed.useSubdomain),
      routeSecret: typeof parsed.routeSecret === "string" ? parsed.routeSecret : "",
      syncCompanion: parsed.syncCompanion ?? true,
      companionSyncKey: typeof parsed.companionSyncKey === "string" ? parsed.companionSyncKey : "",
    } satisfies StoredSelfRelayConfig;
  });

  const persistConfig = (next: StoredSelfRelayConfig) =>
    secrets
      .set(CONFIG_SECRET_KEY, new TextEncoder().encode(JSON.stringify(next)))
      .pipe(
        Effect.mapError(
          (cause) =>
            new SelfRelayOperationError({ message: "Could not save relay configuration.", cause }),
        ),
      );

  const ensureRouteSecret = (config: StoredSelfRelayConfig): StoredSelfRelayConfig =>
    config.routeSecret ? config : { ...config, routeSecret: generateRandomSecret(32) };

  const computeStatus = Effect.gen(function* () {
    const config = yield* Ref.get(configRef);
    const runtime = yield* Ref.get(runtimeRef);
    const routeId =
      runtime.routeId ??
      (config.routeSecret ? yield* Effect.promise(() => deriveRouteId(config.routeSecret)) : null);
    const effectivePublicOrigin = config.publicRelayUrl || config.relayUrl;
    const publicUrl = effectivePublicOrigin && routeId ? publicUrlForRoute(config, routeId) : null;
    const vaultId =
      runtime.vaultId ??
      (config.companionSyncKey
        ? (yield* Effect.promise(() => deriveVaultCredentials(config.companionSyncKey))).vaultId
        : null);
    return {
      enabled: config.enabled,
      relayUrl: config.relayUrl,
      publicRelayUrl: config.publicRelayUrl,
      hasAccessToken: config.accessToken.length > 0,
      useSubdomain: config.useSubdomain,
      phase: runtime.phase,
      routeId,
      publicUrl,
      hostedAppUrl: effectivePublicOrigin || null,
      connectedAt: runtime.connectedAt,
      lastError: runtime.lastError,
      companionSync: {
        enabled:
          config.syncCompanion && config.companionSyncKey.length > 0 && config.relayUrl.length > 0,
        hasSyncKey: config.companionSyncKey.length > 0,
        vaultId,
        phase: runtime.syncPhase,
        retrying: runtime.syncRetrying,
        lastSyncedAt: runtime.lastSyncedAt,
        lastError: runtime.syncError,
      },
    } satisfies SelfRelayStatus;
  });

  const runVaultSync = Effect.fn("selfRelay.runVaultSync")(function* (
    trigger: "manual" | "change" | "retry",
  ) {
    const config = yield* Ref.get(configRef);
    const recovering = trigger !== "manual" && (yield* Ref.get(runtimeRef)).syncRetrying;
    if (trigger === "retry" && !recovering) return;
    yield* FiberHandle.clear(recoveryTimer);
    if (!config.syncCompanion || !config.companionSyncKey || !config.relayUrl) {
      yield* Ref.update(runtimeRef, (state): RuntimeState => ({
        ...state,
        syncPhase: "disabled",
        syncRetrying: false,
        syncError: null,
      }));
      return;
    }

    yield* Ref.update(runtimeRef, (state): RuntimeState => ({
      ...state,
      syncPhase: "syncing",
      syncRetrying: recovering,
      syncError: null,
    }));

    const descriptor = yield* serverEnvironment.getDescriptor;
    const sync = reconcileCompanionVault({
      relayUrl: config.relayUrl,
      accessToken: config.accessToken || undefined,
      syncKey: config.companionSyncKey,
      hostId: descriptor.environmentId,
      onApplyingSettings: (applying) => {
        applyingRemoteSettings = applying;
      },
    }).pipe(
      Effect.provideService(HttpClient.HttpClient, httpClient),
      Effect.provideService(ServerSecretStore.ServerSecretStore, secrets),
      Effect.provideService(ServerSettingsService.ServerSettingsService, serverSettings),
      Effect.provideService(CompanionMemory.Memory, memory),
      Effect.provideService(CompanionPortraits.Portraits, portraits),
      Effect.result,
    );

    const configChanged = Ref.get(configRef).pipe(
      Effect.map(
        (current) =>
          current.syncCompanion !== config.syncCompanion ||
          current.companionSyncKey !== config.companionSyncKey ||
          current.relayUrl !== config.relayUrl ||
          current.accessToken !== config.accessToken,
      ),
    );
    let result = yield* sync;
    for (const delay of recovering ? [] : VAULT_RETRY_DELAYS) {
      if (Result.isSuccess(result) || result.failure._tag !== "CompanionVaultUnavailable") break;
      if (yield* configChanged) return;
      yield* Ref.update(runtimeRef, (state) => ({ ...state, syncRetrying: true }));
      yield* Effect.sleep(delay);
      if (yield* configChanged) return;
      result = yield* sync;
    }
    if (yield* configChanged) return;

    if (Result.isSuccess(result)) {
      const { vaultId } = result.success;
      const now = yield* DateTime.now;
      yield* Ref.update(runtimeRef, (state): RuntimeState => ({
        ...state,
        vaultId,
        syncPhase: "synced",
        syncRetrying: false,
        lastSyncedAt: DateTime.formatIso(now),
        syncError: null,
      }));
    } else {
      const retrying = result.failure._tag === "CompanionVaultUnavailable";
      const errorMessage = result.failure.message;
      yield* Ref.update(runtimeRef, (state): RuntimeState => ({
        ...state,
        syncPhase: "error",
        syncRetrying: retrying,
        syncError: errorMessage,
      }));
      if (retrying) {
        yield* FiberHandle.run(
          recoveryTimer,
          PubSub.publish(syncTriggerPubSub, "retry").pipe(
            Effect.delay(VAULT_RECOVERY_DELAY),
            Effect.asVoid,
          ),
        );
      }
    }
  }, syncLock.withPermits(1));

  const requestVaultSync = () => PubSub.publish(syncTriggerPubSub, "change").pipe(Effect.asVoid);

  const subscribeVault = Effect.fn("selfRelay.subscribeVault")(function* (
    sendControl: (message: SelfRelayTunnelControlMessage) => Effect.Effect<void>,
    config: StoredSelfRelayConfig,
  ) {
    if (!config.syncCompanion || !config.companionSyncKey) return;
    const { vaultId, authPreimage } = yield* Effect.promise(() =>
      deriveVaultCredentials(config.companionSyncKey),
    );
    yield* sendControl({ type: "vault_subscribe", vaultId, authPreimage });
  });

  const runTunnelSession = (
    config: StoredSelfRelayConfig,
    routeId: string,
    vaultId: string | null,
    hostId: string,
  ) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* updateRuntime((state): RuntimeState => ({
          ...state,
          phase: "connecting",
          routeId,
          vaultId,
        }));

        const tunnelUrl = buildRelayTunnelUrl(config.relayUrl, routeId);
        const headers: Record<string, string> = {
          authorization: formatRouteAuthorizationHeader(config.routeSecret),
          ...(config.accessToken ? { [SELF_RELAY_TOKEN_HEADER]: config.accessToken } : {}),
        };

        const socket = yield* Socket.makeWebSocket(tunnelUrl, {
          openTimeout: "15 seconds",
          headers,
        }).pipe(Effect.provide(upstreamWebSocketConstructor));

        const writeLock = yield* Semaphore.make(1);
        const writer = yield* socket.writer;
        const sendControl = (message: SelfRelayTunnelControlMessage) =>
          writeLock.withPermits(1)(writer.write(JSON.stringify(message)).pipe(Effect.ignore));
        const sendBinary = (
          tag: (typeof SELF_RELAY_BINARY_TAG)[keyof typeof SELF_RELAY_BINARY_TAG],
          streamId: number,
          payload: Uint8Array,
        ) =>
          writeLock.withPermits(1)(
            writer.write(encodeTunnelBinaryFrame(tag, streamId, payload)).pipe(Effect.ignore),
          );

        const localHttpStreams = new Map<number, ActiveLocalHttpStream>();
        const localWsStreams = new Map<number, ActiveLocalWsStream>();

        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            yield* Ref.set(activeTunnelRef, null);
            for (const stream of localHttpStreams.values()) {
              yield* Queue.end(stream.bodyQueue).pipe(Effect.ignore);
              yield* Fiber.interrupt(stream.fiber).pipe(Effect.ignore);
            }
            localHttpStreams.clear();
            for (const stream of localWsStreams.values()) {
              yield* Queue.end(stream.outboundQueue).pipe(Effect.ignore);
              yield* Fiber.interrupt(stream.fiber).pipe(Effect.ignore);
            }
            localWsStreams.clear();
          }),
        );

        const { pull } = yield* socket.reader;
        const connectedAt = yield* DateTime.now;
        let lastInboundMs = yield* Clock.currentTimeMillis;
        const heartbeatTimedOut = yield* Deferred.make<void>();
        yield* Ref.set(activeTunnelRef, {
          sendControl,
          publicUrl: publicUrlForRoute(config, routeId),
        });
        yield* updateRuntime((state): RuntimeState => ({
          ...state,
          phase: "connected",
          routeId,
          vaultId,
          connectedAt: DateTime.formatIso(connectedAt),
          lastError: null,
        }));

        yield* subscribeVault(sendControl, config);
        if (config.syncCompanion && config.companionSyncKey) {
          yield* requestVaultSync();
        }

        // Keep CDN idle timers alive and detect half-open edge sockets when pongs stop arriving.
        yield* Effect.gen(function* () {
          while (true) {
            yield* Effect.sleep(HEARTBEAT_INTERVAL);
            const now = yield* Clock.currentTimeMillis;
            if (now - lastInboundMs >= HEARTBEAT_TIMEOUT_MS) {
              yield* Deferred.succeed(heartbeatTimedOut, undefined).pipe(Effect.ignore);
              return;
            }
            yield* sendControl({ type: "ping", ts: now });
          }
        }).pipe(Effect.forkScoped);

        const handleFrame =
          /* Frame dispatch runs per tunnel chunk; avoid per-chunk span overhead. */
          Effect.fnUntraced(function* (frame: Uint8Array | string) {
            if (frame instanceof Uint8Array) {
              const decoded = decodeTunnelBinaryFrame(frame);
              if (!decoded) return;
              if (decoded.tag === SELF_RELAY_BINARY_TAG.HttpRequestChunk) {
                const stream = localHttpStreams.get(decoded.streamId);
                if (stream) {
                  yield* Queue.offer(stream.bodyQueue, new Uint8Array(decoded.payload)).pipe(
                    Effect.ignore,
                  );
                }
                return;
              }
              if (
                decoded.tag === SELF_RELAY_BINARY_TAG.WsTextFrame ||
                decoded.tag === SELF_RELAY_BINARY_TAG.WsBinaryFrame
              ) {
                const wsStream = localWsStreams.get(decoded.streamId);
                if (wsStream) {
                  const payload =
                    decoded.tag === SELF_RELAY_BINARY_TAG.WsTextFrame
                      ? new TextDecoder().decode(decoded.payload)
                      : new Uint8Array(decoded.payload);
                  yield* Queue.offer(wsStream.outboundQueue, payload).pipe(Effect.ignore);
                }
              }
              return;
            }

            const parsedOpt = decodeUnknownJson(frame);
            if (
              Option.isNone(parsedOpt) ||
              typeof parsedOpt.value !== "object" ||
              parsedOpt.value === null
            ) {
              return;
            }
            const message = parsedOpt.value as SelfRelayTunnelControlMessage;

            switch (message.type) {
              case "ping":
                yield* sendControl({ type: "pong", ts: message.ts });
                return;
              case "pong":
                return;
              case "vault_updated":
                if (message.sourceHostId !== hostId) {
                  yield* requestVaultSync();
                }
                return;
              case "http_req_start": {
                const target = yield* Ref.get(localTargetRef);
                if (!target) {
                  yield* sendControl({
                    type: "http_res_error",
                    id: message.id,
                    status: 503,
                    message: "local_server_not_ready",
                  });
                  return;
                }
                const bodyQueue = yield* Queue.unbounded<Uint8Array, Cause.Done>();
                const method = toHttpMethod(message.method);
                const localUrl = `http://${target.host}:${target.port}${message.path}`;
                let req = HttpClientRequest.make(method)(localUrl);
                for (const [key, value] of message.headers) {
                  const lower = key.toLowerCase();
                  if (lower === "host" || lower === "content-length" || lower === "accept-encoding")
                    continue;
                  req = HttpClientRequest.appendHeader(req, lower, value);
                }
                req = HttpClientRequest.setHeader(req, "accept-encoding", "identity");
                if (!isBodylessMethod(method)) {
                  const contentType = message.headers.find(
                    ([key]) => key.toLowerCase() === "content-type",
                  )?.[1];
                  req = HttpClientRequest.bodyStream(
                    req,
                    Stream.fromQueue(bodyQueue),
                    contentType ? { contentType } : undefined,
                  );
                }
                const fiber = yield* httpClient.execute(req).pipe(
                  Effect.flatMap((res) =>
                    Effect.gen(function* () {
                      // FetchHttpClient transparently decompresses response bodies, so never forward encoding/length headers that may no longer match the streamed bytes.
                      const resHeaders: Array<readonly [string, string]> = Object.entries(
                        res.headers,
                      ).filter(
                        (pair): pair is [string, string] =>
                          typeof pair[1] === "string" &&
                          pair[0].toLowerCase() !== "content-encoding" &&
                          pair[0].toLowerCase() !== "content-length" &&
                          pair[0].toLowerCase() !== "transfer-encoding",
                      );
                      yield* sendControl({
                        type: "http_res_start",
                        id: message.id,
                        status: res.status,
                        headers: resHeaders,
                      });
                      yield* res.stream.pipe(
                        Stream.runForEach((chunk) =>
                          Effect.gen(function* () {
                            for (
                              let offset = 0;
                              offset < chunk.byteLength;
                              offset += TUNNEL_CHUNK_BYTES
                            ) {
                              yield* sendBinary(
                                SELF_RELAY_BINARY_TAG.HttpResponseChunk,
                                message.id,
                                chunk.subarray(
                                  offset,
                                  Math.min(chunk.byteLength, offset + TUNNEL_CHUNK_BYTES),
                                ),
                              );
                            }
                          }),
                        ),
                      );
                      yield* sendControl({ type: "http_res_end", id: message.id });
                    }),
                  ),
                  Effect.catchCause((cause) =>
                    Cause.hasInterruptsOnly(cause)
                      ? Effect.void
                      : sendControl({
                          type: "http_res_error",
                          id: message.id,
                          status: 502,
                          message: "upstream_request_failed",
                        }),
                  ),
                  Effect.ensuring(
                    Effect.sync(() => {
                      localHttpStreams.delete(message.id);
                    }),
                  ),
                  Effect.forkScoped,
                );
                localHttpStreams.set(message.id, { bodyQueue, fiber });
                return;
              }
              case "http_req_end": {
                const stream = localHttpStreams.get(message.id);
                if (stream) yield* Queue.end(stream.bodyQueue).pipe(Effect.ignore);
                return;
              }
              case "http_req_abort": {
                const stream = localHttpStreams.get(message.id);
                if (stream) {
                  localHttpStreams.delete(message.id);
                  yield* Queue.end(stream.bodyQueue).pipe(Effect.ignore);
                  yield* Fiber.interrupt(stream.fiber).pipe(Effect.ignore);
                }
                return;
              }
              case "ws_open": {
                const target = yield* Ref.get(localTargetRef);
                if (!target) {
                  yield* sendControl({
                    type: "ws_close",
                    id: message.id,
                    code: 1011,
                    reason: "local_server_not_ready",
                  });
                  return;
                }
                const outboundQueue = yield* Queue.unbounded<Uint8Array | string, Cause.Done>();
                const wsHeaders: Record<string, string> = {};
                for (const [key, value] of message.headers) {
                  const lower = key.toLowerCase();
                  if (lower === "sec-websocket-protocol" || lower === "host") continue;
                  wsHeaders[lower] = value;
                }
                const localWsUrl = `ws://${target.host}:${target.port}${message.path}`;
                const fiber = yield* Effect.scoped(
                  Effect.gen(function* () {
                    const localSocket = yield* Socket.makeWebSocket(localWsUrl, {
                      openTimeout: "10 seconds",
                      ...(message.protocols && message.protocols.length > 0
                        ? { protocols: [...message.protocols] }
                        : {}),
                      headers: wsHeaders,
                    }).pipe(Effect.provide(upstreamWebSocketConstructor));
                    const localWriter = yield* localSocket.writer;
                    const { pull: pullLocal } = yield* localSocket.reader;
                    yield* sendControl({ type: "ws_opened", id: message.id });

                    const pumpToLocal = Stream.fromQueue(outboundQueue).pipe(
                      Stream.runForEach((item) => localWriter.write(item)),
                    );
                    const pumpToRelay = Effect.gen(function* () {
                      while (true) {
                        const batch = yield* pullLocal;
                        for (const item of batch) {
                          if (typeof item === "string") {
                            yield* sendBinary(
                              SELF_RELAY_BINARY_TAG.WsTextFrame,
                              message.id,
                              new TextEncoder().encode(item),
                            );
                          } else {
                            yield* sendBinary(
                              SELF_RELAY_BINARY_TAG.WsBinaryFrame,
                              message.id,
                              item,
                            );
                          }
                        }
                      }
                    });
                    yield* Effect.raceFirst(pumpToLocal, pumpToRelay);
                  }),
                ).pipe(
                  Effect.ensuring(
                    Effect.gen(function* () {
                      localWsStreams.delete(message.id);
                      yield* Queue.end(outboundQueue).pipe(Effect.ignore);
                      yield* sendControl({ type: "ws_close", id: message.id, code: 1000 });
                    }),
                  ),
                  Effect.ignoreCause,
                  Effect.forkScoped,
                );
                localWsStreams.set(message.id, { outboundQueue, fiber });
                return;
              }
              case "ws_close": {
                const stream = localWsStreams.get(message.id);
                if (stream) {
                  localWsStreams.delete(message.id);
                  yield* Queue.end(stream.outboundQueue).pipe(Effect.ignore);
                  yield* Fiber.interrupt(stream.fiber).pipe(Effect.ignore);
                }
                return;
              }
              default:
                return;
            }
          });

        const readLoop = Effect.gen(function* () {
          while (true) {
            const batch = yield* pull;
            lastInboundMs = yield* Clock.currentTimeMillis;
            for (const frame of batch) {
              yield* handleFrame(frame);
            }
          }
        });
        return yield* Effect.raceFirst(
          readLoop,
          Deferred.await(heartbeatTimedOut).pipe(
            Effect.andThen(
              Effect.fail(
                new SelfRelayOperationError({
                  message: "Relay heartbeat timed out.",
                }),
              ),
            ),
          ),
        );
      }),
    );

  const stopTunnel = Effect.gen(function* () {
    const existing = yield* Ref.getAndSet(tunnelFiberRef, null);
    if (existing) {
      yield* Fiber.interrupt(existing).pipe(Effect.ignore);
    }
    yield* Ref.set(activeTunnelRef, null);
  });

  const restartTunnel = Effect.fn("selfRelay.restartTunnel")(function* () {
    yield* stopTunnel;
    const config = yield* Ref.get(configRef);
    const routeId = config.routeSecret
      ? yield* Effect.promise(() => deriveRouteId(config.routeSecret))
      : null;
    const vaultId = config.companionSyncKey
      ? (yield* Effect.promise(() => deriveVaultCredentials(config.companionSyncKey))).vaultId
      : null;

    if (!config.enabled || !config.relayUrl || !config.routeSecret || !routeId) {
      yield* updateRuntime((state): RuntimeState => ({
        ...state,
        phase: "disabled",
        routeId,
        vaultId,
        connectedAt: null,
        lastError: null,
        syncPhase:
          config.syncCompanion && config.companionSyncKey && config.relayUrl
            ? state.syncPhase
            : "disabled",
      }));
      return;
    }

    const descriptor = yield* serverEnvironment.getDescriptor;
    const hostId = descriptor.environmentId;
    yield* updateRuntime((state): RuntimeState => ({
      ...state,
      phase: "connecting",
      routeId,
      vaultId,
      connectedAt: null,
      lastError: null,
    }));
    const fiber = yield* Effect.gen(function* () {
      let attempt = 0;
      while (true) {
        const startedAtMs = yield* Clock.currentTimeMillis;
        const outcome = yield* runTunnelSession(config, routeId, vaultId, hostId).pipe(
          Effect.result,
        );
        const livedMs = (yield* Clock.currentTimeMillis) - startedAtMs;
        if (livedMs >= HEALTHY_SESSION_RESET_MS) {
          attempt = 0;
        }
        const reason = Result.isFailure(outcome)
          ? outcome.failure instanceof Error
            ? outcome.failure.message
            : "Relay connection closed"
          : "Relay connection closed";
        yield* updateRuntime((state): RuntimeState => ({
          ...state,
          phase: "error",
          connectedAt: null,
          lastError: reason,
        }));
        const baseDelay =
          attempt === 0
            ? RECONNECT_INITIAL_MS
            : Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** (attempt - 1));
        attempt = Math.min(attempt + 1, 6);
        yield* Effect.sleep(Duration.millis(jitteredDelayMs(baseDelay)));
      }
    }).pipe(Effect.forkIn(scope));
    yield* Ref.set(tunnelFiberRef, fiber);
  });

  // Load initial config and start debounced companion sync + local watchers.
  const initialConfig = yield* loadConfig;
  yield* Ref.set(configRef, initialConfig);

  yield* Stream.fromPubSub(syncTriggerPubSub).pipe(
    Stream.debounce(LOCAL_SYNC_DEBOUNCE),
    Stream.runForEach((trigger) => runVaultSync(trigger).pipe(Effect.ignore)),
    Effect.ignore,
    Effect.forkIn(scope),
  );

  let lastCompanionSig = companionSettingsSignature(yield* serverSettings.getSettings);
  yield* serverSettings.streamChanges.pipe(
    Stream.runForEach((next) =>
      Effect.gen(function* () {
        const sig = companionSettingsSignature(next);
        if (sig === lastCompanionSig) return;
        lastCompanionSig = sig;
        if (!applyingRemoteSettings) {
          yield* requestVaultSync();
        }
      }),
    ),
    Effect.ignore,
    Effect.forkIn(scope),
  );

  yield* portraits.changes.pipe(
    Stream.runForEach(() => requestVaultSync()),
    Effect.ignore,
    Effect.forkIn(scope),
  );

  yield* memory.localChanges.pipe(
    Stream.runForEach(() => requestVaultSync()),
    Effect.ignore,
    Effect.forkIn(scope),
  );

  const start = Effect.fn("selfRelay.start")(function* (target: {
    readonly host: string;
    readonly port: number;
  }) {
    yield* Ref.set(localTargetRef, target);
    yield* restartTunnel();
    const config = yield* Ref.get(configRef);
    if (!config.enabled && config.syncCompanion && config.companionSyncKey && config.relayUrl) {
      yield* requestVaultSync();
    }
  });

  const awaitSettled = Effect.scoped(
    Effect.gen(function* () {
      const sub = yield* PubSub.subscribe(phasePubSub);
      while (true) {
        const phase = (yield* Ref.get(runtimeRef)).phase;
        if (phase === "connected" || phase === "error" || phase === "disabled") {
          return;
        }
        yield* PubSub.take(sub);
      }
    }),
  ).pipe(Effect.timeoutOption(Duration.millis(1_500)), Effect.asVoid);

  const configure = Effect.fn("selfRelay.configure")(function* (input: SelfRelayConfigureRequest) {
    const current = yield* Ref.get(configRef);
    let nextRelayUrl = current.relayUrl;
    if (input.relayUrl !== undefined) {
      const trimmed = input.relayUrl.trim();
      if (!trimmed) {
        nextRelayUrl = "";
      } else {
        const normalized = normalizeSelfRelayUrl(trimmed);
        if (!normalized) {
          return yield* new SelfRelayInvalidConfigError({
            reason: "Relay URL must be a valid http(s) origin.",
          });
        }
        nextRelayUrl = normalized;
      }
    }

    let nextPublicRelayUrl = current.publicRelayUrl;
    if (input.publicRelayUrl !== undefined) {
      const trimmed = input.publicRelayUrl.trim();
      if (!trimmed) {
        nextPublicRelayUrl = "";
      } else {
        const normalized = normalizeSelfRelayUrl(trimmed);
        if (!normalized) {
          return yield* new SelfRelayInvalidConfigError({
            reason: "Public CDN URL must be a valid http(s) origin.",
          });
        }
        nextPublicRelayUrl = normalized;
      }
    }

    const nextEnabled = input.enabled ?? current.enabled;
    if (nextEnabled && !nextRelayUrl) {
      return yield* new SelfRelayInvalidConfigError({
        reason: "Enter a relay server URL before enabling the relay.",
      });
    }

    const next = ensureRouteSecret({
      enabled: nextEnabled,
      relayUrl: nextRelayUrl,
      publicRelayUrl: nextPublicRelayUrl,
      accessToken: input.accessToken !== undefined ? input.accessToken.trim() : current.accessToken,
      useSubdomain: input.useSubdomain ?? current.useSubdomain,
      routeSecret: current.routeSecret,
      syncCompanion: input.syncCompanion ?? current.syncCompanion,
      companionSyncKey:
        input.companionSyncKey !== undefined
          ? input.companionSyncKey.trim()
          : current.companionSyncKey,
    });

    yield* persistConfig(next);
    yield* Ref.set(configRef, next);
    yield* PubSub.publish(routeChangesPubSub, undefined);
    yield* restartTunnel();
    if (next.enabled) {
      yield* awaitSettled;
    }
    yield* runVaultSync("manual");
    return yield* computeStatus;
  }, configLock.withPermits(1));

  const generateSyncKey = Effect.fn("selfRelay.generateSyncKey")(function* () {
    const syncKey = generateRandomSecret(32);
    const current = yield* Ref.get(configRef);
    const next = ensureRouteSecret({
      ...current,
      syncCompanion: true,
      companionSyncKey: syncKey,
    });
    yield* persistConfig(next);
    yield* Ref.set(configRef, next);
    const tunnel = yield* Ref.get(activeTunnelRef);
    if (tunnel) {
      yield* subscribeVault(tunnel.sendControl, next);
    }
    if (next.relayUrl) {
      yield* runVaultSync("manual");
    }
    return { syncKey, status: yield* computeStatus };
  }, configLock.withPermits(1));

  const rotateRoute = Effect.fn("selfRelay.rotateRoute")(function* () {
    const current = yield* Ref.get(configRef);
    const next: StoredSelfRelayConfig = {
      ...current,
      routeSecret: generateRandomSecret(32),
    };
    yield* persistConfig(next);
    yield* Ref.set(configRef, next);
    yield* PubSub.publish(routeChangesPubSub, undefined);
    yield* restartTunnel();
    if (next.enabled) {
      yield* awaitSettled;
    }
    return yield* computeStatus;
  }, configLock.withPermits(1));

  const syncNow = Effect.fn("selfRelay.syncNow")(function* () {
    const config = yield* Ref.get(configRef);
    if (!config.relayUrl || !config.companionSyncKey) {
      return yield* new SelfRelayInvalidConfigError({
        reason: "Configure both a relay server URL and a companion sync key before syncing.",
      });
    }
    yield* runVaultSync("manual");
    return yield* computeStatus;
  });

  const awaitConnected = Effect.scoped(
    Effect.gen(function* () {
      const sub = yield* PubSub.subscribe(phasePubSub);
      while ((yield* Ref.get(runtimeRef)).phase !== "connected") {
        yield* PubSub.take(sub);
      }
      return yield* computeStatus;
    }),
  );

  return {
    start,
    getStatus: computeStatus,
    connectedPublicUrl: Ref.get(activeTunnelRef).pipe(
      Effect.map((tunnel) => tunnel?.publicUrl ?? null),
    ),
    getSyncKey: Ref.get(configRef).pipe(
      Effect.map(({ companionSyncKey }) => ({ syncKey: companionSyncKey })),
    ),
    streamRouteChanges: Stream.fromPubSub(routeChangesPubSub),
    awaitConnected,
    configure,
    syncNow,
    generateSyncKey,
    rotateRoute,
  };
});

export class SelfRelayService extends Context.Service<
  SelfRelayService,
  Effect.Success<typeof make>
>()("t3/selfRelay/SelfRelayService") {}

export const layerDirect = Layer.effect(SelfRelayService, make);

export const layer = layerDirect.pipe(
  Layer.provide(Layer.mergeAll(CompanionMemory.layer, CompanionPortraits.layer)),
);
