// oxlint-disable effecttsgo/global-timers -- A missing debugger reply must release Playwright's pending command.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- NodeHttpServer binds the dedicated loopback listener.
import * as NodeHttp from "node:http";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeHttpServerRequest from "@effect/platform-node/NodeHttpServerRequest";
import {
  activeCompanionId,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  BROWSER_EXTENSION_ORIGIN,
  BrowserExtensionEvent,
  type BrowserExtensionCommand,
  type BrowserExtensionTaskStatus,
  companionRoster,
  type CompanionTeam,
  type OrchestrationV2ThreadShell,
  type ServerSettings,
  threadCompanions,
  ThreadId,
} from "@t3tools/contracts";
import * as LoopbackOwner from "@t3tools/shared/LoopbackOwner";
import { createCdpRelayConnection } from "@t3tools/shared/previewCdpRelay";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import * as NetAddress from "effect/net/NetAddress";
import * as Socket from "effect/socket/Socket";
import type { ConnectOverCDPTransport } from "playwright-core";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as SessionStore from "../auth/SessionStore.ts";
import * as CompanionMemory from "../companion/Memory.ts";
import * as CompanionPortraits from "../companion/Portraits.ts";
import * as ServerConfig from "../config.ts";
import { ServerSettingsService } from "../serverSettings.ts";

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(BrowserExtensionEvent));
const decoder = new TextDecoder();
const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const openedTab = Schema.is(Schema.Struct({ targetId: Schema.String, userAgent: Schema.String }));
const disconnected = () =>
  new Error(
    "Enable external browser access in Settings → Browser and install Nagi Browser on this computer before opening a new external tab.",
  );

type Send = (command: BrowserExtensionCommand) => void;
type ActiveConnection = {
  readonly send: Send;
  readonly replace: () => void;
};
type Owner = Extract<BrowserExtensionCommand, { type: "control" }>["owner"];

function createTab(tabId: string, threadId: string | undefined, send: Send, remove: () => void) {
  let sequence = 0;
  let closed = false;
  let opened = false;
  let owner: Owner = "agent";
  let dialogPending = false;
  let threadStatus: BrowserExtensionTaskStatus | undefined;
  let sentStatus: BrowserExtensionTaskStatus | undefined;
  let onControl: ((take: boolean) => void) | undefined;
  const syncStatus = () => {
    if (closed || !opened) return;
    const next: BrowserExtensionTaskStatus | undefined = dialogPending
      ? "waiting"
      : (threadStatus ?? (sentStatus !== undefined ? "idle" : undefined));
    if (next === undefined || next === sentStatus) return;
    sentStatus = next;
    send({ type: "status", tabId, status: next });
  };
  const pending = new Map<number, PromiseWithResolvers<unknown>>();
  const request = async (command: (id: number) => BrowserExtensionCommand) => {
    if (closed) throw disconnected();
    const id = ++sequence;
    const reply = Promise.withResolvers<unknown>();
    pending.set(id, reply);
    const timeout = setTimeout(
      () => reply.reject(new Error("Browser extension timed out.")),
      10_000,
    );
    try {
      send(command(id));
      return await reply.promise;
    } finally {
      clearTimeout(timeout);
      pending.delete(id);
    }
  };
  const close = (closePage = true) => {
    if (closed) return;
    closed = true;
    remove();
    for (const reply of pending.values()) reply.reject(disconnected());
    if (closePage) send({ type: "close", tabId });
    transport.onclose?.();
  };
  const transport: ConnectOverCDPTransport = {
    send: (message) => relay.receive(JSON.stringify(message)),
    close,
  };
  const screencasts = new Set<string | undefined>();
  const command = async (method: string, params: Record<string, unknown>, sessionId?: string) =>
    request((id) => ({
      type: "debugger",
      tabId,
      id,
      method,
      params,
      ...(sessionId ? { sessionId } : {}),
    }));
  let targetId = "";
  let userAgent = "";
  const relay = createCdpRelayConnection(
    {
      targetId: async () => targetId,
      userAgent: () => userAgent,
      title: () => "",
      url: () => "about:blank",
      setDownloadDirectory: () => {},
      receivesScreencast: (session) => screencasts.has(session),
      sessionDetached: (session) => screencasts.delete(session),
      ackScreencastFrame: (sessionId) => {
        void command("Page.screencastFrameAck", { sessionId }).catch(() => close());
      },
      send: async (method, params, sessionId, session, received) => {
        if (method === "Page.startScreencast") screencasts.add(session);
        if (method === "Page.stopScreencast") {
          screencasts.delete(session);
          if (screencasts.size) return {};
        }
        const result = await command(method, params, sessionId);
        received?.();
        return result;
      },
    },
    (message) => transport.onmessage?.(JSON.parse(message)),
    close,
  );

  return {
    threadId,
    transport,
    close,
    async open(active: boolean) {
      const info = await request((id) => ({ type: "open", id, tabId, active }));
      if (!openedTab(info)) throw disconnected();
      targetId = info.targetId;
      userAgent = info.userAgent;
      opened = true;
      syncStatus();
    },
    listen(listener: (take: boolean) => void) {
      onControl = listener;
    },
    control(next: Owner) {
      if (closed || owner === next) return;
      owner = next;
      send({ type: "control", tabId, owner });
    },
    setDialog(pending: boolean) {
      if (closed || dialogPending === pending) return;
      dialogPending = pending;
      syncStatus();
    },
    setThreadStatus(status: BrowserExtensionTaskStatus) {
      if (closed || threadStatus === status) return;
      threadStatus = status;
      syncStatus();
    },
    receive(event: Exclude<typeof BrowserExtensionEvent.Type, { type: "ping" | "panel" }>) {
      switch (event.type) {
        case "closed":
          return close(false);
        case "control":
          return onControl?.(event.take);
        case "event":
          return relay.event(event.method, event.params, event.sessionId);
        case "reply": {
          const reply = pending.get(event.id);
          if (event.error) reply?.reject(new Error(event.error.slice(0, 512)));
          else reply?.resolve(event.result ?? {});
        }
      }
    },
  };
}
export type ExtensionTab = ReturnType<typeof createTab>;

// A loopback Origin header alone cannot identify the OS account opening the socket.
const servePanel = Effect.fn("BrowserExtension.servePanel")(
  function* (ownsConnection: Effect.Effect<boolean>, send: Send) {
    if (!(yield* ownsConnection)) return send({ type: "panel-session", token: null });
    const auth = yield* EnvironmentAuth.EnvironmentAuth;
    const sessions = yield* SessionStore.SessionStore;
    const session = yield* Effect.acquireRelease(
      auth.issueSession({
        subject: "browser-extension",
        label: "Nagi Browser",
        scopes: [AuthOrchestrationReadScope, AuthOrchestrationOperateScope],
        ttl: Duration.hours(12),
      }),
      ({ sessionId }) => auth.revokeSession(sessionId).pipe(Effect.ignore({ log: true })),
    );
    send({ type: "panel-session", token: session.token });
    yield* sessions.awaitInvalidation(session.sessionId);
    send({ type: "panel-session", token: null });
  },
  Effect.scoped,
  (effect, _ownsConnection, send) =>
    effect.pipe(
      Effect.catch(() => Effect.sync(() => send({ type: "panel-session", token: null }))),
    ),
);

export function deriveBrowserExtensionTaskStatus(
  shell: Pick<
    OrchestrationV2ThreadShell,
    "status" | "activityRunStatus" | "pendingRuntimeRequest" | "blockedOnThreadWait"
  >,
): BrowserExtensionTaskStatus {
  if (
    shell.blockedOnThreadWait ||
    (shell.pendingRuntimeRequest !== null && shell.pendingRuntimeRequest.blocking !== false) ||
    shell.activityRunStatus === "waiting" ||
    shell.status === "waiting"
  ) {
    return "waiting";
  }
  if (
    shell.activityRunStatus === "preparing" ||
    shell.activityRunStatus === "starting" ||
    shell.activityRunStatus === "running" ||
    shell.status === "queued" ||
    shell.status === "preparing" ||
    shell.status === "starting" ||
    shell.status === "running"
  ) {
    return "running";
  }
  if (shell.status === "failed") return "failed";
  if (shell.status === "completed") return "completed";
  return "idle";
}

export class BrowserExtension extends Context.Service<
  BrowserExtension,
  {
    readonly connected: () => boolean;
    readonly setThemeAccent: (accent: string) => void;
    readonly hasThread: (threadId: string) => boolean;
    readonly setThreadStatus: (threadId: string, status: BrowserExtensionTaskStatus) => void;
    readonly openedThreads: Effect.Effect<PubSub.Subscription<string>, never, Scope.Scope>;
    readonly open: (tabId: string, active: boolean, threadId?: string) => Promise<ExtensionTab>;
    readonly connect: (
      socket: Socket.Socket,
      chatPort: number | undefined,
      ownsConnection: Effect.Effect<boolean>,
    ) => Effect.Effect<
      void,
      Socket.SocketError,
      | Scope.Scope
      | ServerSettingsService
      | EnvironmentAuth.EnvironmentAuth
      | SessionStore.SessionStore
      | CompanionMemory.Memory
      | CompanionPortraits.Portraits
    >;
  }
>()("t3/preview/BrowserExtension") {}

export const layer = Layer.effect(
  BrowserExtension,
  Effect.gen(function* () {
    const openedThreads = yield* PubSub.unbounded<string>();
    let activeConnection: ActiveConnection | undefined;
    let themeAccent: string | undefined;
    const tabs = new Map<string, ExtensionTab>();
    let companionSettings: ServerSettings | null | undefined;
    let companionTeam: CompanionTeam | undefined;
    const companionPortraits = new Map<string, { preview: string; version: string } | null>();
    let sentCompanions = new Map<string, string>();
    let sentCompanionTabs: string | undefined;
    const portraits = yield* CompanionPortraits.Portraits;
    const tabChanges = yield* PubSub.unbounded<void>();
    const leadCompanion = (threadId: string | undefined) => {
      const current = companionSettings;
      if (!current?.companion?.enabled) return null;
      const id =
        threadId === undefined
          ? activeCompanionId(current)
          : threadCompanions(current, companionTeam, ThreadId.make(threadId)).leadId;
      const character = id ? companionRoster(current).get(id) : undefined;
      return id && character ? { id, name: character.name } : null;
    };
    const loadPortraits = Effect.fn("BrowserExtension.loadPortraits")(function* () {
      const ids = new Set<string>();
      const fallback = leadCompanion(undefined);
      if (fallback) ids.add(fallback.id);
      for (const tab of tabs.values()) {
        const lead = leadCompanion(tab.threadId);
        if (lead) ids.add(lead.id);
      }
      yield* Effect.forEach(
        [...ids].filter((id) => !companionPortraits.has(id)),
        (id) =>
          portraits.read(id, "idle").pipe(
            Effect.match({
              onFailure: () => companionPortraits.set(id, null),
              onSuccess: ({ metadata }) =>
                companionPortraits.set(id, {
                  preview: metadata.preview,
                  version: metadata.version,
                }),
            }),
          ),
        { concurrency: 4, discard: true },
      );
    });
    const syncCompanions = () => {
      const current = activeConnection;
      if (!current || companionSettings === undefined) return;
      const assignments: Array<{ tabId: string; companionId: string | null }> = [];
      const named = new Map<string, string>();
      const fallback = leadCompanion(undefined);
      if (fallback) named.set(fallback.id, fallback.name);
      for (const [tabId, tab] of tabs) {
        const lead = leadCompanion(tab.threadId);
        if (lead) named.set(lead.id, lead.name);
        assignments.push({ tabId, companionId: lead?.id ?? null });
      }
      for (const [id, name] of named) {
        const portrait = companionPortraits.get(id);
        const signature = name + "\n" + (portrait?.version ?? "");
        if (sentCompanions.get(id) === signature) continue;
        sentCompanions.set(id, signature);
        current.send({ type: "companion", id, name, portrait: portrait?.preview ?? null });
      }
      const defaultId = fallback?.id ?? null;
      const snapshot = JSON.stringify([defaultId, assignments]);
      if (sentCompanionTabs === snapshot) return;
      sentCompanionTabs = snapshot;
      current.send({ type: "companion-tabs", defaultId, tabs: assignments });
    };
    return BrowserExtension.of({
      connected: () => activeConnection !== undefined,
      setThemeAccent(accent) {
        if (themeAccent === accent) return;
        themeAccent = accent;
        activeConnection?.send({ type: "theme", accent });
      },
      hasThread(threadId) {
        for (const tab of tabs.values()) {
          if (tab.threadId === threadId) return true;
        }
        return false;
      },
      setThreadStatus(threadId, status) {
        for (const tab of tabs.values()) {
          if (tab.threadId === threadId) tab.setThreadStatus(status);
        }
      },
      openedThreads: PubSub.subscribe(openedThreads),
      open: async (tabId, active, threadId) => {
        const connection = activeConnection;
        if (!connection) throw disconnected();
        const tab = createTab(tabId, threadId, connection.send, () => {
          tabs.delete(tabId);
          syncCompanions();
        });
        tabs.set(tabId, tab);
        PubSub.publishUnsafe(tabChanges, undefined);
        try {
          await tab.open(active);
          if (threadId !== undefined) PubSub.publishUnsafe(openedThreads, threadId);
          return tab;
        } catch (cause) {
          tab.close();
          throw cause;
        }
      },
      connect: Effect.fn("BrowserExtension.connect")(function* (socket, chatPort, ownsConnection) {
        const reader = yield* socket.reader;
        const writer = yield* socket.writer;
        const settings = yield* ServerSettingsService;
        const changes = yield* settings.subscribeChanges;
        const currentSettings = yield* settings.getSettings.pipe(Effect.orElseSucceed(() => null));
        const enabled = currentSettings?.enableExternalBrowserAccess ?? false;
        const disconnect = writer.write(
          new Socket.CloseEvent(4403, "External browser access disabled"),
        );
        if (!enabled) return yield* disconnect;
        const output = yield* Queue.dropping<BrowserExtensionCommand>(512);
        const replaced = yield* Deferred.make<void>();
        const publish: Send = (message) => {
          if (!Queue.offerUnsafe(output, message)) Queue.shutdownUnsafe(output);
        };
        const current: ActiveConnection = {
          send: publish,
          replace: () => {
            Deferred.doneUnsafe(replaced, Exit.void);
          },
        };
        const previous = activeConnection;
        activeConnection = undefined;
        if (previous) {
          for (const tab of tabs.values()) tab.close(false);
          tabs.clear();
        }
        activeConnection = current;
        sentCompanions = new Map();
        sentCompanionTabs = undefined;
        // Let the new socket take over stale or previous browser sessions cleanly.
        if (previous) previous.replace();
        const memory = yield* CompanionMemory.Memory;
        const refreshCompanions = Effect.fn("BrowserExtension.refreshCompanions")(function* () {
          companionSettings = yield* settings.getSettings.pipe(Effect.orElseSucceed(() => null));
          companionTeam = yield* memory
            .team({ type: "read" })
            .pipe(Effect.orElseSucceed(() => undefined));
          yield* loadPortraits();
          if (activeConnection !== current) return;
          syncCompanions();
        });
        const companionWatcher = Stream.mergeAll(
          [
            Stream.make("initial"),
            changes.pipe(Stream.map(() => "settings")),
            memory.journalChanges.pipe(Stream.map(() => "team")),
            Stream.fromPubSub(tabChanges).pipe(Stream.map(() => "tab")),
            portraits.changes.pipe(
              Stream.tap((change) =>
                Effect.sync(() => {
                  if (change.deleted || change.action === "idle")
                    companionPortraits.delete(change.companionId);
                }),
              ),
              Stream.map(() => "portrait"),
            ),
          ],
          { concurrency: "unbounded" },
        ).pipe(Stream.runForEach(() => refreshCompanions()));
        const settingsWatcher = changes.pipe(
          Stream.filter((current) => !current.enableExternalBrowserAccess),
          Stream.runHead,
          Effect.flatMap((change) => (Option.isSome(change) ? disconnect : Effect.never)),
        );
        const replacedWatcher = Deferred.await(replaced).pipe(
          Effect.flatMap(() =>
            writer
              .write(new Socket.CloseEvent(4409, "Replaced by another browser"))
              .pipe(Effect.timeoutOption("1 second")),
          ),
        );
        if (themeAccent) publish({ type: "theme", accent: themeAccent });
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (activeConnection !== current) return;
            activeConnection = undefined;
            sentCompanions = new Map();
            sentCompanionTabs = undefined;
            for (const tab of tabs.values()) tab.close(false);
            tabs.clear();
          }),
        );
        yield* writer.write(
          encode({
            type: "ready",
            protocol,
            chatPort,
            panelAuth: true,
          } satisfies BrowserExtensionCommand),
        );
        const panels = yield* Queue.dropping<boolean>(8);
        const panel = Stream.fromQueue(panels).pipe(
          Stream.changes,
          Stream.switchMap((open) =>
            open ? Stream.fromEffect(servePanel(ownsConnection, publish)) : Stream.empty,
          ),
          Stream.runDrain,
        );
        const incoming = reader.pull.pipe(
          Effect.map((chunks) => {
            for (const chunk of chunks) {
              const message = decode(typeof chunk === "string" ? chunk : decoder.decode(chunk));
              if (Option.isNone(message)) continue;
              const event = message.value;
              if (event.type === "ping") publish({ type: "pong" });
              else if (activeConnection !== current) continue;
              else if (event.type === "panel") {
                if (!Queue.offerUnsafe(panels, event.open)) Queue.shutdownUnsafe(output);
              } else tabs.get(event.tabId)?.receive(event);
            }
          }),
        );
        const outgoing = Queue.take(output).pipe(
          Effect.flatMap((message) => writer.write(encode(message))),
        );
        yield* Effect.raceFirst(Effect.forever(incoming), Effect.forever(outgoing)).pipe(
          Effect.raceFirst(panel),
          Effect.raceFirst(settingsWatcher),
          Effect.raceFirst(companionWatcher),
          Effect.raceFirst(replacedWatcher),
          Effect.ignoreCause,
        );
      }),
    });
  }),
);

const localPorts = [13769, 13770, 13771, 13772];
const protocol = "nagi-browser-v1";

export const localRoutes = (chatPort: number | undefined) =>
  HttpRouter.add(
    "GET",
    "/api/browser-extension/ws",
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (
        Option.getOrUndefined(request.remoteAddress) !== "127.0.0.1" ||
        !/^127[.]0[.]0[.]1:[0-9]+$/.test(request.headers.host ?? "") ||
        request.headers.origin !== BROWSER_EXTENSION_ORIGIN
      ) {
        return HttpServerResponse.empty({ status: 403 });
      }
      if (!request.headers.upgrade) {
        return HttpServerResponse.empty({
          status: 204,
          headers: {
            "access-control-allow-origin": BROWSER_EXTENSION_ORIGIN,
            "access-control-expose-headers": "x-nagi-browser",
            "cache-control": "no-store",
            "x-nagi-browser": protocol,
          },
        });
      }
      if (
        request.headers["sec-websocket-protocol"] !== protocol ||
        request.headers.upgrade?.toLowerCase() !== "websocket"
      ) {
        return HttpServerResponse.empty({ status: 403 });
      }
      const extension = yield* BrowserExtension;
      const peer = NodeHttpServerRequest.toIncomingMessage(request).socket;
      const ownsSocket = yield* LoopbackOwner.make;
      let verified = false;
      const ownsConnection = Effect.gen(function* () {
        if (verified) return true;
        if (!peer.remotePort || !peer.localPort) return false;
        verified = yield* ownsSocket(
          { address: "127.0.0.1", port: peer.remotePort },
          { address: "127.0.0.1", port: peer.localPort },
        );
        return verified;
      });
      yield* request.upgrade.pipe(
        Effect.flatMap((socket) => extension.connect(socket, chatPort, ownsConnection)),
        Effect.scoped,
        Effect.ignore,
      );
      return HttpServerResponse.empty();
    }),
  );

const listen = (port: number, chatPort: number | undefined) =>
  HttpRouter.serve(localRoutes(chatPort), { disableListenLog: true, disableLogger: true }).pipe(
    Layer.provide(
      NodeHttpServer.layer(NodeHttp.createServer, {
        host: "127.0.0.1",
        port,
        gracefulShutdownTimeout: "1 second",
      }),
    ),
    Layer.launch,
  );

// Bind directly so another process cannot claim a port between checking and listening.
export const routeLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { address } = yield* HttpServer.HttpServer;
    const { devUrl } = yield* ServerConfig.ServerConfig;
    const chatPort =
      devUrl?.hostname === "127.0.0.1"
        ? Number(devUrl.port)
        : NetAddress.isInetAddress(address)
          ? address.port
          : undefined;
    const settings = yield* ServerSettingsService;
    const changes = yield* settings.subscribeChanges;
    const initial = yield* settings.getSettings.pipe(
      Effect.map((current) => current.enableExternalBrowserAccess),
      Effect.orElseSucceed(() => false),
    );
    const serve = Effect.firstSuccessOf(localPorts.map((port) => listen(port, chatPort))).pipe(
      // oxlint-disable-next-line t3code/no-unbounded-retry -- Releasing a busy port emits no event. Switching access off cancels the listener and retry schedule.
      Effect.retry(Schedule.spaced("10 seconds")),
    );
    yield* Stream.make(initial).pipe(
      Stream.concat(changes.pipe(Stream.map((current) => current.enableExternalBrowserAccess))),
      Stream.changes,
      Stream.switchMap((enabled) => (enabled ? Stream.fromEffect(serve) : Stream.empty)),
      Stream.runDrain,
      Effect.forkScoped,
    );
  }),
);
