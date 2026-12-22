// oxlint-disable effecttsgo/node-builtin-import -- NodeHttp.createServer is required by NodeHttpServer.layer.
import * as NodeHttp from "node:http";
import { RELAY_ROUTE_ID_PATTERN } from "@t3tools/shared/advertisedEndpoint";
import {
  constantTimeEqualString,
  decodeTunnelBinaryFrame,
  encodeTunnelBinaryFrame,
  generateRandomSecret,
  parseRouteAuthorizationHeader,
  parseVaultAuthorizationHeader,
  SELF_RELAY_BINARY_TAG,
  SELF_RELAY_BLOB_ID_PATTERN,
  SELF_RELAY_TOKEN_HEADER,
  SELF_RELAY_TUNNEL_PATH,
  SELF_RELAY_VAULT_ID_PATTERN,
  verifyRoutePreimage,
  verifyVaultPreimage,
  type EncryptedVaultDocument,
  type SelfRelayTunnelControlMessage,
  type SelfRelayVaultKind,
  type VaultStateResponse,
} from "@t3tools/shared/selfRelay";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import * as Mime from "effect/http/Mime";
import * as Socket from "effect/socket/Socket";

const DEFAULT_MAX_BLOB_BYTES = 24 * 1024 * 1024;
const DEFAULT_MAX_VAULT_JSON_BYTES = 8 * 1024 * 1024;
const MAX_BLOB_CHUNK_BYTES = 4 * 1024 * 1024;
const MAX_BLOB_CHUNKS = 64;
const BLOB_UPLOAD_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;
const WS_OPEN_TIMEOUT = Duration.seconds(15);
const TUNNEL_CHUNK_BYTES = 64 * 1024;
const TUNNEL_PING_IDLE_MS = 25_000;
const TUNNEL_STALE_TIMEOUT_MS = 55_000;
const TUNNEL_WATCHDOG_INTERVAL = Duration.seconds(10);
const CDN_NO_STORE_HEADERS = {
  "cache-control": "no-store, no-transform",
  "cdn-cache-control": "no-store",
  "x-accel-buffering": "no",
} as const;
const VAULT_KINDS = new Set<SelfRelayVaultKind>(["profiles", "journal", "portraitsManifest"]);
const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
]);
const RELAY_WS_FORWARD_HEADERS = new Set([
  "authorization",
  "cookie",
  "dpop",
  "origin",
  "sec-websocket-protocol",
  "user-agent",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-prefix",
  "x-forwarded-proto",
]);

const UnknownJson = Schema.fromJsonString(Schema.Unknown);
const decodeUnknownJson = Schema.decodeUnknownOption(UnknownJson);
const encodeUnknownJson = Schema.encodeSync(UnknownJson);

function safeDecodePathname(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

export interface SelfRelayServerOptions {
  readonly host?: string;
  readonly port?: number;
  readonly dataDir: string;
  readonly accessToken?: string;
  readonly staticDir?: string;
  readonly subdomainBase?: string;
  readonly maxBlobBytes?: number;
  readonly requestTimeoutMs?: number;
}

export interface RunningSelfRelayServer {
  readonly host: string;
  readonly port: number;
  readonly url: string;
  readonly activeTunnelCount: () => number;
}

interface PendingHttpStream {
  readonly started: Deferred.Deferred<
    | {
        readonly ok: true;
        readonly status: number;
        readonly headers: ReadonlyArray<readonly [string, string]>;
      }
    | { readonly ok: false; readonly status: number; readonly message: string }
  >;
  readonly bodyQueue: Queue.Queue<Uint8Array, Cause.Done>;
}

interface PendingWsStream {
  readonly opened: Deferred.Deferred<
    { readonly ok: true } | { readonly ok: false; readonly reason: string }
  >;
  readonly incomingQueue: Queue.Queue<Uint8Array | string, Cause.Done>;
}

interface HostTunnel {
  readonly routeId: string;
  readonly sendText: (text: string) => Effect.Effect<void>;
  readonly sendBytes: (bytes: Uint8Array) => Effect.Effect<void>;
  readonly close: (code: number, reason: string) => Effect.Effect<void>;
  readonly subscribedVaults: Set<string>;
  readonly httpStreams: Map<number, PendingHttpStream>;
  readonly wsStreams: Map<number, PendingWsStream>;
  lastActivityMs: number;
  closed: boolean;
}

function resolveCdnClientIp(
  headers: Readonly<Record<string, string | undefined>>,
): string | undefined {
  return (
    headers["cf-connecting-ip"]?.trim() ||
    headers["true-client-ip"]?.trim() ||
    headers["x-real-ip"]?.trim() ||
    undefined
  );
}

function isWebSocketUpgrade(request: HttpServerRequest.HttpServerRequest): boolean {
  return request.headers.upgrade?.toLowerCase() === "websocket";
}

function isAccessTokenValid(
  headers: Readonly<Record<string, string | undefined>>,
  expectedToken: string | undefined,
): boolean {
  if (!expectedToken) return true;
  const presented = headers[SELF_RELAY_TOKEN_HEADER]?.trim();
  return presented !== undefined && constantTimeEqualString(presented, expectedToken);
}

function collectRequestHeaders(
  request: HttpServerRequest.HttpServerRequest,
  forwardedPrefix: string,
): Array<readonly [string, string]> {
  const headers: Array<readonly [string, string]> = [];
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || lower === "host") continue;
    headers.push([lower, value]);
  }
  const incomingHost = request.headers.host;
  if (incomingHost) headers.push(["x-forwarded-host", incomingHost]);
  if (!request.headers["x-forwarded-for"]) {
    const clientIp = resolveCdnClientIp(request.headers);
    if (clientIp) headers.push(["x-forwarded-for", clientIp]);
  }
  if (!request.headers["x-forwarded-proto"]) {
    headers.push(["x-forwarded-proto", request.protocol === "https" ? "https" : "http"]);
  }
  if (forwardedPrefix) headers.push(["x-forwarded-prefix", forwardedPrefix]);
  return headers;
}

function collectWsHeaders(
  request: HttpServerRequest.HttpServerRequest,
  forwardedPrefix: string,
): Array<readonly [string, string]> {
  const headers: Array<readonly [string, string]> = [];
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    const lower = key.toLowerCase();
    if (!RELAY_WS_FORWARD_HEADERS.has(lower)) continue;
    headers.push([lower, value]);
  }
  const incomingHost = request.headers.host;
  if (incomingHost) headers.push(["x-forwarded-host", incomingHost]);
  if (!request.headers["x-forwarded-for"]) {
    const clientIp = resolveCdnClientIp(request.headers);
    if (clientIp) headers.push(["x-forwarded-for", clientIp]);
  }
  if (!request.headers["x-forwarded-proto"]) {
    headers.push(["x-forwarded-proto", request.protocol === "https" ? "https" : "http"]);
  }
  if (forwardedPrefix) headers.push(["x-forwarded-prefix", forwardedPrefix]);
  return headers;
}

function resolveTunnelRoute(
  request: HttpServerRequest.HttpServerRequest,
  parsedUrl: URL,
  subdomainBase: string | undefined,
): {
  readonly routeId: string;
  readonly forwardedPath: string;
  readonly forwardedPrefix: string;
} | null {
  const pathMatch = /^\/r\/(rt-[a-z2-7]{16,64})(\/.*)?$/.exec(parsedUrl.pathname);
  if (pathMatch?.[1]) {
    const routeId = pathMatch[1];
    return {
      routeId,
      forwardedPath: `${pathMatch[2] || "/"}${parsedUrl.search}`,
      forwardedPrefix: `/r/${routeId}`,
    };
  }
  const rawHost = request.headers.host;
  if (!rawHost) return null;
  const hostname = rawHost.split(":", 1)[0]?.toLowerCase() ?? "";
  if (subdomainBase) {
    const suffix = `.${subdomainBase.toLowerCase()}`;
    if (hostname.endsWith(suffix)) {
      const label = hostname.slice(0, -suffix.length);
      if (RELAY_ROUTE_ID_PATTERN.test(label)) {
        return {
          routeId: label,
          forwardedPath: `${parsedUrl.pathname}${parsedUrl.search}`,
          forwardedPrefix: "",
        };
      }
    }
    return null;
  }
  const dot = hostname.indexOf(".");
  if (dot > 0) {
    const label = hostname.slice(0, dot);
    if (RELAY_ROUTE_ID_PATTERN.test(label)) {
      return {
        routeId: label,
        forwardedPath: `${parsedUrl.pathname}${parsedUrl.search}`,
        forwardedPrefix: "",
      };
    }
  }
  return null;
}

function jsonResponse(status: number, body: unknown): HttpServerResponse.HttpServerResponse {
  return HttpServerResponse.text(JSON.stringify(body), {
    status,
    contentType: "application/json; charset=utf-8",
    headers: CDN_NO_STORE_HEADERS,
  });
}

function sanitizeWsCloseCode(code: number | undefined): number {
  if (
    code === undefined ||
    !Number.isInteger(code) ||
    code < 1000 ||
    code > 4999 ||
    code === 1004 ||
    code === 1005 ||
    code === 1006 ||
    code === 1015
  ) {
    return 1000;
  }
  return code;
}

export const makeSelfRelayServer = Effect.fn("selfRelay.makeServer")(function* (
  options: SelfRelayServerOptions,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const scope = yield* Effect.scope;

  const host = options.host ?? "0.0.0.0";
  const port = options.port ?? 8787;
  const dataDir = path.resolve(options.dataDir);
  const accessToken = options.accessToken?.trim() || undefined;
  const staticDir = options.staticDir ? path.resolve(options.staticDir) : undefined;
  const subdomainBase = options.subdomainBase?.trim().replace(/^\.+|\.+$/g, "") || undefined;
  const maxBlobBytes = options.maxBlobBytes ?? DEFAULT_MAX_BLOB_BYTES;
  const requestTimeout = Duration.millis(options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);

  yield* fs.makeDirectory(dataDir, { recursive: true });

  const tunnels = new Map<string, HostTunnel>();
  const vaultLocks = new Map<string, Semaphore.Semaphore>();
  let nextStreamId = 1;

  const allocStreamId = () => {
    const id = nextStreamId;
    nextStreamId = nextStreamId >= 0x7fff_ffff ? 1 : nextStreamId + 1;
    return id;
  };

  const getVaultLock = (vaultId: string) => {
    let lock = vaultLocks.get(vaultId);
    if (!lock) {
      lock = Semaphore.makeUnsafe(1);
      vaultLocks.set(vaultId, lock);
    }
    return lock;
  };

  const sendControl = (tunnel: HostTunnel, message: SelfRelayTunnelControlMessage) =>
    tunnel.closed ? Effect.void : tunnel.sendText(JSON.stringify(message));

  const sendBinary = (
    tunnel: HostTunnel,
    tag: (typeof SELF_RELAY_BINARY_TAG)[keyof typeof SELF_RELAY_BINARY_TAG],
    streamId: number,
    payload: Uint8Array,
  ) =>
    tunnel.closed ? Effect.void : tunnel.sendBytes(encodeTunnelBinaryFrame(tag, streamId, payload));

  const broadcastVaultUpdate = (
    vaultId: string,
    kind: SelfRelayVaultKind,
    revision: number,
    sourceHostId: string,
  ) =>
    Effect.forEach(
      Array.from(tunnels.values()),
      (tunnel) =>
        tunnel.subscribedVaults.has(vaultId)
          ? sendControl(tunnel, {
              type: "vault_updated",
              vaultId,
              kind,
              revision,
              sourceHostId,
            })
          : Effect.void,
      { discard: true },
    );

  const teardownTunnel = Effect.fn("selfRelay.server.teardownTunnel")(function* (
    tunnel: HostTunnel,
  ) {
    tunnel.closed = true;
    if (tunnels.get(tunnel.routeId) === tunnel) {
      tunnels.delete(tunnel.routeId);
    }
    for (const stream of tunnel.httpStreams.values()) {
      yield* Deferred.succeed(stream.started, {
        ok: false,
        status: 502,
        message: "host_disconnected",
      }).pipe(Effect.ignore);
      yield* Queue.end(stream.bodyQueue).pipe(Effect.ignore);
    }
    tunnel.httpStreams.clear();
    for (const wsStream of tunnel.wsStreams.values()) {
      yield* Deferred.succeed(wsStream.opened, {
        ok: false,
        reason: "host_disconnected",
      }).pipe(Effect.ignore);
      yield* Queue.end(wsStream.incomingQueue).pipe(Effect.ignore);
    }
    tunnel.wsStreams.clear();
  });

  const handleTunnelFrame =
    /* Frame dispatch runs per tunnel chunk; avoid per-chunk span overhead. */
    Effect.fnUntraced(function* (tunnel: HostTunnel, frame: Uint8Array | string) {
      if (frame instanceof Uint8Array) {
        const decoded = decodeTunnelBinaryFrame(frame);
        if (!decoded) return;
        if (decoded.tag === SELF_RELAY_BINARY_TAG.HttpResponseChunk) {
          const stream = tunnel.httpStreams.get(decoded.streamId);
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
          const wsStream = tunnel.wsStreams.get(decoded.streamId);
          if (wsStream) {
            const payload =
              decoded.tag === SELF_RELAY_BINARY_TAG.WsTextFrame
                ? new TextDecoder().decode(decoded.payload)
                : new Uint8Array(decoded.payload);
            yield* Queue.offer(wsStream.incomingQueue, payload).pipe(Effect.ignore);
          }
        }
        return;
      }

      const parsed = decodeUnknownJson(frame);
      if (Option.isNone(parsed) || typeof parsed.value !== "object" || parsed.value === null) {
        return;
      }
      const message = parsed.value as SelfRelayTunnelControlMessage;
      switch (message.type) {
        case "ping":
          yield* sendControl(tunnel, { type: "pong", ts: message.ts });
          return;
        case "pong":
          return;
        case "vault_subscribe": {
          const ok = yield* Effect.promise(() =>
            verifyVaultPreimage(message.vaultId, message.authPreimage),
          );
          if (ok) tunnel.subscribedVaults.add(message.vaultId);
          return;
        }
        case "http_res_start": {
          const stream = tunnel.httpStreams.get(message.id);
          if (!stream) return;
          yield* Deferred.succeed(stream.started, {
            ok: true,
            status: message.status,
            headers: message.headers,
          }).pipe(Effect.ignore);
          return;
        }
        case "http_res_end": {
          const stream = tunnel.httpStreams.get(message.id);
          if (!stream) return;
          tunnel.httpStreams.delete(message.id);
          yield* Queue.end(stream.bodyQueue).pipe(Effect.ignore);
          return;
        }
        case "http_res_error": {
          const stream = tunnel.httpStreams.get(message.id);
          if (!stream) return;
          tunnel.httpStreams.delete(message.id);
          yield* Deferred.succeed(stream.started, {
            ok: false,
            status: message.status || 502,
            message: message.message || "bad_gateway",
          }).pipe(Effect.ignore);
          yield* Queue.end(stream.bodyQueue).pipe(Effect.ignore);
          return;
        }
        case "ws_opened": {
          const wsStream = tunnel.wsStreams.get(message.id);
          if (!wsStream) return;
          yield* Deferred.succeed(wsStream.opened, { ok: true }).pipe(Effect.ignore);
          return;
        }
        case "ws_close": {
          const wsStream = tunnel.wsStreams.get(message.id);
          if (!wsStream) return;
          tunnel.wsStreams.delete(message.id);
          yield* Deferred.succeed(wsStream.opened, {
            ok: false,
            reason: message.reason || "ws_upstream_closed",
          }).pipe(Effect.ignore);
          yield* Queue.end(wsStream.incomingQueue).pipe(Effect.ignore);
          return;
        }
        default:
          return;
      }
    });

  const readVaultDoc = Effect.fn("selfRelay.server.readVaultDoc")(function* (
    vaultId: string,
    kind: SelfRelayVaultKind,
  ) {
    const filePath = path.join(dataDir, "vaults", vaultId, `${kind}.json`);
    const raw = yield* fs.readFileString(filePath).pipe(Effect.option);
    if (Option.isNone(raw)) return null;
    const parsed = decodeUnknownJson(raw.value);
    return Option.isSome(parsed) ? (parsed.value as EncryptedVaultDocument) : null;
  });

  const writeBlobAtomically = Effect.fn("selfRelay.server.writeBlobAtomically")(function* (
    filePath: string,
    bytes: Uint8Array,
  ) {
    yield* fs.makeDirectory(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${generateRandomSecret(12)}.tmp`;
    yield* fs
      .writeFile(tempPath, bytes, { mode: 0o600 })
      .pipe(
        Effect.andThen(fs.rename(tempPath, filePath)),
        Effect.ensuring(fs.remove(tempPath, { force: true }).pipe(Effect.ignore)),
      );
  });

  const handleVaultRequest = Effect.fn("selfRelay.server.handleVaultRequest")(function* (
    request: HttpServerRequest.HttpServerRequest,
    parsedUrl: URL,
  ) {
    const match = /^\/relay\/vault\/(vt-[a-z2-7]{16,64})\/(.*)$/.exec(parsedUrl.pathname);
    if (!match?.[1] || match[2] === undefined) return null;
    const vaultId = match[1];
    const subpath = match[2];

    if (!isAccessTokenValid(request.headers, accessToken)) {
      return jsonResponse(401, { error: "invalid_relay_token" });
    }
    const authPreimage = parseVaultAuthorizationHeader(request.headers.authorization);
    if (!SELF_RELAY_VAULT_ID_PATTERN.test(vaultId) || !authPreimage) {
      return jsonResponse(401, { error: "missing_vault_authorization" });
    }
    const validPreimage = yield* Effect.promise(() => verifyVaultPreimage(vaultId, authPreimage));
    if (!validPreimage) {
      return jsonResponse(403, { error: "invalid_vault_preimage" });
    }

    if (subpath === "state" && request.method === "GET") {
      const [profiles, journal, portraitsManifest] = yield* Effect.all([
        readVaultDoc(vaultId, "profiles"),
        readVaultDoc(vaultId, "journal"),
        readVaultDoc(vaultId, "portraitsManifest"),
      ]);
      const payload: VaultStateResponse = { profiles, journal, portraitsManifest };
      return jsonResponse(200, payload);
    }

    const stateMatch = /^state\/(profiles|journal|portraitsManifest)$/.exec(subpath);
    if (stateMatch?.[1] && request.method === "PUT") {
      const kind = stateMatch[1] as SelfRelayVaultKind;
      if (!VAULT_KINDS.has(kind)) return jsonResponse(400, { error: "invalid_vault_kind" });
      const rawBytes = yield* request.arrayBuffer.pipe(
        Effect.map((buf) => new Uint8Array(buf)),
        Effect.orElseSucceed(() => new Uint8Array()),
      );
      if (rawBytes.byteLength > DEFAULT_MAX_VAULT_JSON_BYTES) {
        return jsonResponse(413, { error: "payload_too_large" });
      }
      const parsedOpt = decodeUnknownJson(new TextDecoder().decode(rawBytes));
      if (
        Option.isNone(parsedOpt) ||
        typeof parsedOpt.value !== "object" ||
        parsedOpt.value === null
      ) {
        return jsonResponse(400, { error: "invalid_body" });
      }
      const body = parsedOpt.value as {
        expectedRevision?: unknown;
        iv?: unknown;
        ciphertext?: unknown;
        sourceHostId?: unknown;
      };
      if (
        typeof body.expectedRevision !== "number" ||
        !Number.isInteger(body.expectedRevision) ||
        body.expectedRevision < 0 ||
        typeof body.iv !== "string" ||
        body.iv.length === 0 ||
        typeof body.ciphertext !== "string" ||
        body.ciphertext.length === 0
      ) {
        return jsonResponse(400, { error: "invalid_vault_document" });
      }
      const expectedRevision = body.expectedRevision;
      const iv = body.iv;
      const ciphertext = body.ciphertext;
      const sourceHostId = typeof body.sourceHostId === "string" ? body.sourceHostId : "";
      const lock = getVaultLock(vaultId);
      const outcome = yield* lock.withPermits(1)(
        Effect.gen(function* () {
          const current = yield* readVaultDoc(vaultId, kind);
          const currentRevision = current?.revision ?? 0;
          if (currentRevision !== expectedRevision) {
            return { conflict: true as const, current };
          }
          const now = yield* DateTime.now;
          const saved: EncryptedVaultDocument = {
            version: 1,
            revision: currentRevision + 1,
            updatedAt: DateTime.formatIso(now),
            iv,
            ciphertext,
          };
          const filePath = path.join(dataDir, "vaults", vaultId, `${kind}.json`);
          yield* writeFileStringAtomically({
            filePath,
            contents: encodeUnknownJson(saved),
          }).pipe(
            Effect.provideService(FileSystem.FileSystem, fs),
            Effect.provideService(Path.Path, path),
            Effect.orDie,
          );
          return { conflict: false as const, saved };
        }),
      );
      if (outcome.conflict) {
        return jsonResponse(409, { conflict: true, current: outcome.current });
      }
      yield* broadcastVaultUpdate(vaultId, kind, outcome.saved.revision, sourceHostId);
      return jsonResponse(200, outcome.saved);
    }

    const blobChunkMatch = /^blobs\/([a-f0-9]{64})\/chunks\/(\d+)$/.exec(subpath);
    if (blobChunkMatch?.[1] && blobChunkMatch[2] !== undefined && request.method === "PUT") {
      const blobId = blobChunkMatch[1];
      const index = Number(blobChunkMatch[2]);
      const uploadId = parsedUrl.searchParams.get("uploadId")?.trim() ?? "";
      const total = Number(parsedUrl.searchParams.get("total") ?? "");
      if (
        !SELF_RELAY_BLOB_ID_PATTERN.test(blobId) ||
        !BLOB_UPLOAD_ID_PATTERN.test(uploadId) ||
        !Number.isInteger(total) ||
        total < 1 ||
        total > MAX_BLOB_CHUNKS ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= total
      ) {
        return jsonResponse(400, { error: "invalid_blob_chunk" });
      }
      const bytes = yield* request.arrayBuffer.pipe(
        Effect.map((buf) => new Uint8Array(buf)),
        Effect.orElseSucceed(() => new Uint8Array()),
      );
      if (bytes.byteLength === 0) return jsonResponse(400, { error: "empty_chunk" });
      if (bytes.byteLength > MAX_BLOB_CHUNK_BYTES) {
        return jsonResponse(413, { error: "chunk_too_large" });
      }
      const chunkPath = path.join(
        dataDir,
        "vaults",
        vaultId,
        "uploads",
        `${blobId}-${uploadId}`,
        `${index}.part`,
      );
      const written = yield* writeBlobAtomically(chunkPath, bytes).pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false),
      );
      return written
        ? HttpServerResponse.empty({ status: 204, headers: CDN_NO_STORE_HEADERS })
        : jsonResponse(500, { error: "chunk_write_failed" });
    }

    const blobCommitMatch = /^blobs\/([a-f0-9]{64})\/commit$/.exec(subpath);
    if (blobCommitMatch?.[1] && request.method === "POST") {
      const blobId = blobCommitMatch[1];
      if (!SELF_RELAY_BLOB_ID_PATTERN.test(blobId)) {
        return jsonResponse(400, { error: "invalid_blob_id" });
      }
      const rawBytes = yield* request.arrayBuffer.pipe(
        Effect.map((buf) => new Uint8Array(buf)),
        Effect.orElseSucceed(() => new Uint8Array()),
      );
      const parsedOpt = decodeUnknownJson(new TextDecoder().decode(rawBytes));
      if (
        Option.isNone(parsedOpt) ||
        typeof parsedOpt.value !== "object" ||
        parsedOpt.value === null
      ) {
        return jsonResponse(400, { error: "invalid_commit_body" });
      }
      const body = parsedOpt.value as { uploadId?: unknown; total?: unknown };
      const uploadId = typeof body.uploadId === "string" ? body.uploadId.trim() : "";
      const total = typeof body.total === "number" ? body.total : -1;
      if (
        !BLOB_UPLOAD_ID_PATTERN.test(uploadId) ||
        !Number.isInteger(total) ||
        total < 1 ||
        total > MAX_BLOB_CHUNKS
      ) {
        return jsonResponse(400, { error: "invalid_commit_params" });
      }
      const uploadDir = path.join(dataDir, "vaults", vaultId, "uploads", `${blobId}-${uploadId}`);
      const parts: Array<Uint8Array> = [];
      let totalBytes = 0;
      for (let idx = 0; idx < total; idx++) {
        const partOpt = yield* fs.readFile(path.join(uploadDir, `${idx}.part`)).pipe(Effect.option);
        if (Option.isNone(partOpt)) {
          return jsonResponse(400, { error: "missing_blob_chunk", index: idx });
        }
        totalBytes += partOpt.value.byteLength;
        if (totalBytes > maxBlobBytes) {
          yield* fs.remove(uploadDir, { recursive: true, force: true }).pipe(Effect.ignore);
          return jsonResponse(413, { error: "payload_too_large" });
        }
        parts.push(partOpt.value);
      }
      const assembled = new Uint8Array(totalBytes);
      let offset = 0;
      for (const part of parts) {
        assembled.set(part, offset);
        offset += part.byteLength;
      }
      const blobPath = path.join(dataDir, "vaults", vaultId, "blobs", `${blobId}.enc`);
      const written = yield* writeBlobAtomically(blobPath, assembled).pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false),
      );
      yield* fs.remove(uploadDir, { recursive: true, force: true }).pipe(Effect.ignore);
      return written
        ? HttpServerResponse.empty({ status: 204, headers: CDN_NO_STORE_HEADERS })
        : jsonResponse(500, { error: "blob_commit_failed" });
    }

    const blobMatch = /^blobs\/([a-f0-9]{64})$/.exec(subpath);
    if (blobMatch?.[1]) {
      const blobId = blobMatch[1];
      if (!SELF_RELAY_BLOB_ID_PATTERN.test(blobId)) {
        return jsonResponse(400, { error: "invalid_blob_id" });
      }
      const blobPath = path.join(dataDir, "vaults", vaultId, "blobs", `${blobId}.enc`);
      if (request.method === "HEAD") {
        const stat = yield* fs.stat(blobPath).pipe(Effect.option);
        if (Option.isNone(stat) || stat.value.type !== "File") {
          return HttpServerResponse.empty({ status: 404, headers: CDN_NO_STORE_HEADERS });
        }
        return HttpServerResponse.empty({
          status: 200,
          headers: {
            "content-type": "application/octet-stream",
            "content-length": String(stat.value.size),
            ...CDN_NO_STORE_HEADERS,
          },
        });
      }
      if (request.method === "GET") {
        const bytes = yield* fs.readFile(blobPath).pipe(Effect.option);
        if (Option.isNone(bytes)) return jsonResponse(404, { error: "blob_not_found" });
        return HttpServerResponse.uint8Array(bytes.value, {
          status: 200,
          contentType: "application/octet-stream",
          headers: CDN_NO_STORE_HEADERS,
        });
      }
      if (request.method === "PUT") {
        const bytes = yield* request.arrayBuffer.pipe(
          Effect.map((buf) => new Uint8Array(buf)),
          Effect.orElseSucceed(() => new Uint8Array()),
        );
        if (bytes.byteLength === 0) return jsonResponse(400, { error: "empty_blob" });
        if (bytes.byteLength > maxBlobBytes) {
          return jsonResponse(413, { error: "payload_too_large" });
        }
        const written = yield* writeBlobAtomically(blobPath, bytes).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        );
        return written
          ? HttpServerResponse.empty({ status: 204, headers: CDN_NO_STORE_HEADERS })
          : jsonResponse(500, { error: "blob_write_failed" });
      }
      if (request.method === "DELETE") {
        yield* fs.remove(blobPath, { force: true }).pipe(Effect.ignore);
        return HttpServerResponse.empty({ status: 204, headers: CDN_NO_STORE_HEADERS });
      }
    }

    return jsonResponse(404, { error: "not_found" });
  });

  const handleTunnelUpgrade = Effect.fn("selfRelay.server.handleTunnelUpgrade")(function* (
    request: HttpServerRequest.HttpServerRequest,
    parsedUrl: URL,
  ) {
    if (!isAccessTokenValid(request.headers, accessToken)) {
      return jsonResponse(401, { error: "invalid_relay_token" });
    }
    const routeId = parsedUrl.searchParams.get("routeId")?.trim() ?? "";
    const secret = parseRouteAuthorizationHeader(request.headers.authorization);
    const valid = secret
      ? yield* Effect.promise(() => verifyRoutePreimage(routeId, secret))
      : false;
    if (!valid) {
      return jsonResponse(403, { error: "invalid_route_preimage" });
    }
    const socket = yield* request.upgrade.pipe(Effect.orElseSucceed(() => null));
    if (!socket) return jsonResponse(400, { error: "upgrade_required" });

    yield* Effect.scoped(
      Effect.gen(function* () {
        const writeLock = yield* Semaphore.make(1);
        const writer = yield* socket.writer;
        const stale = yield* Deferred.make<void>();
        const tunnel: HostTunnel = {
          routeId,
          sendText: (text) => writeLock.withPermits(1)(writer.write(text).pipe(Effect.ignore)),
          sendBytes: (bytes) => writeLock.withPermits(1)(writer.write(bytes).pipe(Effect.ignore)),
          close: (code, reason) =>
            writeLock.withPermits(1)(
              writer
                .write(new Socket.CloseEvent(sanitizeWsCloseCode(code), reason))
                .pipe(Effect.ignore),
            ),
          subscribedVaults: new Set(),
          httpStreams: new Map(),
          wsStreams: new Map(),
          lastActivityMs: yield* Clock.currentTimeMillis,
          closed: false,
        };

        const previous = tunnels.get(routeId);
        if (previous) {
          yield* teardownTunnel(previous);
          yield* previous.close(4001, "Replaced by newer tunnel");
        }
        tunnels.set(routeId, tunnel);

        yield* Effect.addFinalizer(() => teardownTunnel(tunnel));

        // Detect half-open CDN edge sockets and send keepalive pings when idle.
        yield* Effect.gen(function* () {
          while (!tunnel.closed) {
            yield* Effect.sleep(TUNNEL_WATCHDOG_INTERVAL);
            if (tunnel.closed) return;
            const now = yield* Clock.currentTimeMillis;
            const idleMs = now - tunnel.lastActivityMs;
            if (idleMs >= TUNNEL_STALE_TIMEOUT_MS) {
              yield* tunnel.close(4002, "Heartbeat timeout");
              yield* Deferred.succeed(stale, undefined).pipe(Effect.ignore);
              return;
            }
            if (idleMs >= TUNNEL_PING_IDLE_MS) {
              yield* sendControl(tunnel, { type: "ping", ts: now });
            }
          }
        }).pipe(Effect.forkScoped);

        const { pull } = yield* socket.reader;
        const readLoop = Effect.gen(function* () {
          while (true) {
            const batch = yield* pull;
            tunnel.lastActivityMs = yield* Clock.currentTimeMillis;
            for (const item of batch) {
              yield* handleTunnelFrame(tunnel, item);
            }
          }
        });
        yield* Effect.raceFirst(readLoop, Deferred.await(stale));
      }),
    ).pipe(Effect.ignoreCause);

    return HttpServerResponse.empty();
  });

  const handleProxiedWs = Effect.fn("selfRelay.server.handleProxiedWs")(function* (
    request: HttpServerRequest.HttpServerRequest,
    tunnel: HostTunnel,
    forwardedPath: string,
    forwardedPrefix: string,
  ) {
    const streamId = allocStreamId();
    const opened = yield* Deferred.make<
      { readonly ok: true } | { readonly ok: false; readonly reason: string }
    >();
    const incomingQueue = yield* Queue.unbounded<Uint8Array | string, Cause.Done>();
    tunnel.wsStreams.set(streamId, { opened, incomingQueue });

    const rawProtocols = request.headers["sec-websocket-protocol"];
    const protocols = rawProtocols
      ? rawProtocols
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean)
      : undefined;

    yield* sendControl(tunnel, {
      type: "ws_open",
      id: streamId,
      path: forwardedPath,
      headers: collectWsHeaders(request, forwardedPrefix),
      ...(protocols && protocols.length > 0 ? { protocols } : {}),
    });

    const openResult = yield* Deferred.await(opened).pipe(Effect.timeoutOption(WS_OPEN_TIMEOUT));
    if (Option.isNone(openResult)) {
      tunnel.wsStreams.delete(streamId);
      yield* sendControl(tunnel, {
        type: "ws_close",
        id: streamId,
        code: 1011,
        reason: "timeout",
      });
      return jsonResponse(504, { error: "ws_open_timeout" });
    }
    if (!openResult.value.ok) {
      tunnel.wsStreams.delete(streamId);
      yield* sendControl(tunnel, {
        type: "ws_close",
        id: streamId,
        code: 1011,
        reason: "failed",
      });
      return jsonResponse(502, { error: openResult.value.reason });
    }

    const clientSocket = yield* request.upgrade.pipe(Effect.orElseSucceed(() => null));
    if (!clientSocket) {
      tunnel.wsStreams.delete(streamId);
      yield* sendControl(tunnel, { type: "ws_close", id: streamId, code: 1001 });
      return jsonResponse(400, { error: "upgrade_required" });
    }

    yield* Effect.scoped(
      Effect.gen(function* () {
        const clientWriter = yield* clientSocket.writer;
        const { pull } = yield* clientSocket.reader;

        const pumpToClient = Stream.fromQueue(incomingQueue).pipe(
          Stream.runForEach((frame) => clientWriter.write(frame)),
        );
        const pumpToHost = Effect.gen(function* () {
          while (true) {
            const batch = yield* pull;
            for (const item of batch) {
              if (typeof item === "string") {
                yield* sendBinary(
                  tunnel,
                  SELF_RELAY_BINARY_TAG.WsTextFrame,
                  streamId,
                  new TextEncoder().encode(item),
                );
              } else {
                yield* sendBinary(tunnel, SELF_RELAY_BINARY_TAG.WsBinaryFrame, streamId, item);
              }
            }
          }
        });

        yield* Effect.raceFirst(pumpToClient, pumpToHost).pipe(
          Effect.ensuring(
            Effect.gen(function* () {
              tunnel.wsStreams.delete(streamId);
              yield* Queue.end(incomingQueue).pipe(Effect.ignore);
              yield* sendControl(tunnel, { type: "ws_close", id: streamId, code: 1000 });
            }),
          ),
        );
      }),
    ).pipe(Effect.ignoreCause);

    return HttpServerResponse.empty();
  });

  const handleProxiedHttp = Effect.fn("selfRelay.server.handleProxiedHttp")(function* (
    request: HttpServerRequest.HttpServerRequest,
    tunnel: HostTunnel,
    forwardedPath: string,
    forwardedPrefix: string,
  ) {
    const streamId = allocStreamId();
    const started = yield* Deferred.make<
      | {
          readonly ok: true;
          readonly status: number;
          readonly headers: ReadonlyArray<readonly [string, string]>;
        }
      | { readonly ok: false; readonly status: number; readonly message: string }
    >();
    const bodyQueue = yield* Queue.unbounded<Uint8Array, Cause.Done>();
    tunnel.httpStreams.set(streamId, { started, bodyQueue });

    yield* sendControl(tunnel, {
      type: "http_req_start",
      id: streamId,
      method: request.method,
      path: forwardedPath,
      headers: collectRequestHeaders(request, forwardedPrefix),
    });

    yield* request.stream.pipe(
      Stream.runForEach((chunk) =>
        Effect.gen(function* () {
          for (let offset = 0; offset < chunk.byteLength; offset += TUNNEL_CHUNK_BYTES) {
            yield* sendBinary(
              tunnel,
              SELF_RELAY_BINARY_TAG.HttpRequestChunk,
              streamId,
              chunk.subarray(offset, Math.min(chunk.byteLength, offset + TUNNEL_CHUNK_BYTES)),
            );
          }
        }),
      ),
      Effect.andThen(sendControl(tunnel, { type: "http_req_end", id: streamId })),
      Effect.catchCause(() => sendControl(tunnel, { type: "http_req_abort", id: streamId })),
      Effect.forkIn(scope),
    );

    const startResult = yield* Deferred.await(started).pipe(Effect.timeoutOption(requestTimeout));
    if (Option.isNone(startResult)) {
      tunnel.httpStreams.delete(streamId);
      yield* Queue.end(bodyQueue).pipe(Effect.ignore);
      yield* sendControl(tunnel, { type: "http_req_abort", id: streamId });
      return jsonResponse(504, { error: "gateway_timeout" });
    }
    if (!startResult.value.ok) {
      tunnel.httpStreams.delete(streamId);
      yield* Queue.end(bodyQueue).pipe(Effect.ignore);
      return jsonResponse(startResult.value.status, { error: startResult.value.message });
    }

    const status = startResult.value.status;
    const isEmptyBody = status === 204 || status === 304 || request.method === "HEAD";
    const responseHeaders: Record<string, string> = {};
    for (const [key, value] of startResult.value.headers) {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower)) continue;
      if (!isEmptyBody && (lower === "content-length" || lower === "content-encoding")) continue;
      responseHeaders[lower] =
        responseHeaders[lower] === undefined ? value : `${responseHeaders[lower]}, ${value}`;
    }
    if (!responseHeaders["cache-control"]) {
      responseHeaders["cache-control"] = "private, no-store, no-transform";
    }
    responseHeaders["cdn-cache-control"] = "no-store";
    responseHeaders["x-accel-buffering"] = "no";

    if (isEmptyBody) {
      tunnel.httpStreams.delete(streamId);
      yield* Queue.end(bodyQueue).pipe(Effect.ignore);
      return HttpServerResponse.empty({ status, headers: responseHeaders });
    }

    const bodyStream = Stream.fromQueue(bodyQueue).pipe(
      Stream.onEnd(
        Effect.sync(() => {
          tunnel.httpStreams.delete(streamId);
        }),
      ),
    );
    return HttpServerResponse.stream(bodyStream, {
      status,
      headers: responseHeaders,
    });
  });

  const serveStaticWeb = Effect.fn("selfRelay.server.serveStaticWeb")(function* (
    request: HttpServerRequest.HttpServerRequest,
    parsedUrl: URL,
  ) {
    if (!staticDir || (request.method !== "GET" && request.method !== "HEAD")) return null;
    const decodedPath = safeDecodePathname(parsedUrl.pathname);
    const relativePath = decodedPath.replace(/^\/+/, "");
    const candidate = path.resolve(staticDir, relativePath || "index.html");
    const insideStatic = candidate === staticDir || candidate.startsWith(`${staticDir}${path.sep}`);
    let filePath = insideStatic ? candidate : path.join(staticDir, "index.html");
    let stat = yield* fs.stat(filePath).pipe(Effect.option);
    if (Option.isNone(stat) || stat.value.type !== "File") {
      filePath = path.join(staticDir, "index.html");
      stat = yield* fs.stat(filePath).pipe(Effect.option);
    }
    if (Option.isNone(stat) || stat.value.type !== "File") return null;

    if (filePath.endsWith(".html")) {
      const html = yield* fs.readFileString(filePath).pipe(Effect.orElseSucceed(() => ""));
      const marker = '<meta name="nagicode-hosted-relay" content="1">';
      const injected = html.includes(marker)
        ? html
        : html.replace("</head>", `  ${marker}\n  </head>`);
      return HttpServerResponse.text(request.method === "HEAD" ? "" : injected, {
        status: 200,
        contentType: "text/html; charset=utf-8",
        headers: {
          "cache-control": "no-cache, no-transform",
          "cdn-cache-control": "no-store",
        },
      });
    }

    const bytes = yield* fs.readFile(filePath).pipe(Effect.option);
    if (Option.isNone(bytes)) return null;
    const contentType = Option.getOrElse(Mime.getType(filePath), () => "application/octet-stream");
    return HttpServerResponse.uint8Array(
      request.method === "HEAD" ? new Uint8Array() : bytes.value,
      {
        status: 200,
        contentType,
        headers: {
          "cache-control": relativePath.startsWith("assets/")
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        },
      },
    );
  });

  const handleRequest = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const parsedUrl = new URL(request.url, `http://${request.headers.host ?? "localhost"}`);

    if (parsedUrl.pathname === "/relay/health" && request.method === "GET") {
      return jsonResponse(200, {
        ok: true,
        service: "nagicode-relay",
        activeTunnels: tunnels.size,
      });
    }

    if (parsedUrl.pathname === SELF_RELAY_TUNNEL_PATH && isWebSocketUpgrade(request)) {
      return yield* handleTunnelUpgrade(request, parsedUrl);
    }

    const vaultResponse = yield* handleVaultRequest(request, parsedUrl);
    if (vaultResponse) return vaultResponse;

    const route = resolveTunnelRoute(request, parsedUrl, subdomainBase);
    if (route) {
      const tunnel = tunnels.get(route.routeId);
      if (!tunnel || tunnel.closed) {
        return jsonResponse(503, { error: "host_offline", routeId: route.routeId });
      }
      if (isWebSocketUpgrade(request)) {
        return yield* handleProxiedWs(request, tunnel, route.forwardedPath, route.forwardedPrefix);
      }
      return yield* handleProxiedHttp(request, tunnel, route.forwardedPath, route.forwardedPrefix);
    }

    const staticResponse = yield* serveStaticWeb(request, parsedUrl);
    if (staticResponse) return staticResponse;

    return jsonResponse(200, {
      ok: true,
      service: "nagicode-relay",
      activeTunnels: tunnels.size,
    });
  });

  const routesLayer = Layer.effectDiscard(
    Effect.gen(function* () {
      const router = yield* HttpRouter.HttpRouter;
      yield* router.add("*", "/*", handleRequest);
    }),
  );

  const serverLayer = HttpRouter.serve(routesLayer, { disableLogger: true }).pipe(
    Layer.provideMerge(NodeHttpServer.layer(NodeHttp.createServer, { host, port })),
  );

  const built = yield* Layer.buildWithScope(serverLayer, scope);
  const httpServer = yield* Effect.serviceOption(HttpServer.HttpServer).pipe(Effect.provide(built));
  const address = Option.isSome(httpServer) ? httpServer.value.address : undefined;
  const actualPort =
    address && typeof address !== "string" && "port" in address ? address.port : port;
  const displayHost = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;

  yield* Effect.addFinalizer(() =>
    Effect.forEach(
      Array.from(tunnels.values()),
      (tunnel) =>
        teardownTunnel(tunnel).pipe(Effect.andThen(tunnel.close(1001, "Relay shutting down"))),
      { discard: true },
    ),
  );

  return {
    host,
    port: actualPort,
    url: `http://${displayHost}:${actualPort}`,
    activeTunnelCount: () => tunnels.size,
  } satisfies RunningSelfRelayServer;
});
