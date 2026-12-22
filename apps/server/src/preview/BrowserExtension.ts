// oxlint-disable effecttsgo/global-timers -- A missing debugger reply must release Playwright's pending command.
import {
  AuthPreviewOperateScope,
  BrowserExtensionEvent,
  type BrowserExtensionCommand,
} from "@t3tools/contracts";
import { createCdpRelayConnection } from "@t3tools/shared/previewCdpRelay";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import * as Socket from "effect/socket/Socket";
import type { ConnectOverCDPTransport } from "playwright-core";

import { authenticateMediaRequest, failEnvironmentInternal } from "../auth/http.ts";
import * as SessionStore from "../auth/SessionStore.ts";
import { requestUrl } from "../requestUrl.ts";
import { ServerSettingsService } from "../serverSettings.ts";

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(BrowserExtensionEvent));
const decoder = new TextDecoder();
const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const openedTab = Schema.is(Schema.Struct({ targetId: Schema.String, userAgent: Schema.String }));
const disconnected = () =>
  new Error(
    "Enable external browser access in Settings → Browser and pair Nagi Browser before opening a new external tab.",
  );

type Send = (command: BrowserExtensionCommand) => void;
type Owner = Extract<BrowserExtensionCommand, { type: "control" }>["owner"];

function createTab(tabId: string, send: Send, remove: () => void) {
  let sequence = 0;
  let closed = false;
  let owner: Owner = "agent";
  let onControl: ((take: boolean) => void) | undefined;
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
    transport,
    close,
    async open(active: boolean) {
      const info = await request((id) => ({ type: "open", id, tabId, active }));
      if (!openedTab(info)) throw disconnected();
      targetId = info.targetId;
      userAgent = info.userAgent;
    },
    listen(listener: (take: boolean) => void) {
      onControl = listener;
    },
    control(next: Owner) {
      if (closed || owner === next) return;
      owner = next;
      send({ type: "control", tabId, owner });
    },
    receive(event: Exclude<typeof BrowserExtensionEvent.Type, { type: "ping" }>) {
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

export class BrowserExtension extends Context.Service<
  BrowserExtension,
  {
    readonly connected: () => boolean;
    readonly open: (tabId: string, active: boolean) => Promise<ExtensionTab>;
    readonly connect: (
      socket: Socket.Socket,
    ) => Effect.Effect<
      void,
      Socket.SocketError,
      import("effect/Scope").Scope | ServerSettingsService
    >;
  }
>()("t3/preview/BrowserExtension") {}

export const layer = Layer.sync(BrowserExtension, () => {
  let send: Send | undefined;
  const tabs = new Map<string, ExtensionTab>();
  return BrowserExtension.of({
    connected: () => send !== undefined,
    open: async (tabId, active) => {
      if (!send) throw disconnected();
      const tab = createTab(tabId, send, () => tabs.delete(tabId));
      tabs.set(tabId, tab);
      try {
        await tab.open(active);
        return tab;
      } catch (cause) {
        tab.close();
        throw cause;
      }
    },
    connect: Effect.fn("BrowserExtension.connect")(function* (socket) {
      const reader = yield* socket.reader;
      const writer = yield* socket.writer;
      const settings = yield* ServerSettingsService;
      const changes = yield* settings.subscribeChanges;
      const enabled = yield* settings.getSettings.pipe(
        Effect.map((current) => current.enableExternalBrowserAccess),
        Effect.orElseSucceed(() => false),
      );
      const disconnect = writer.write(
        new Socket.CloseEvent(4403, "External browser access disabled"),
      );
      if (!enabled) return yield* disconnect;
      const revoked = changes.pipe(
        Stream.filter((current) => !current.enableExternalBrowserAccess),
        Stream.runHead,
        Effect.flatMap((change) => (Option.isSome(change) ? disconnect : Effect.never)),
      );
      const output = yield* Queue.dropping<BrowserExtensionCommand>(512);
      if (send)
        return yield* writer.write(new Socket.CloseEvent(4409, "Another browser is connected"));
      send = (message) => {
        if (!Queue.offerUnsafe(output, message)) Queue.shutdownUnsafe(output);
      };
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          send = undefined;
          for (const tab of tabs.values()) tab.close(false);
        }),
      );
      yield* writer.write(encode({ type: "ready" }));
      const incoming = reader.pull.pipe(
        Effect.map((chunks) => {
          for (const chunk of chunks) {
            const message = decode(typeof chunk === "string" ? chunk : decoder.decode(chunk));
            if (Option.isNone(message)) continue;
            const event = message.value;
            if (event.type === "ping") send?.({ type: "pong" });
            else tabs.get(event.tabId)?.receive(event);
          }
        }),
      );
      const outgoing = Queue.take(output).pipe(
        Effect.flatMap((message) => writer.write(encode(message))),
      );
      yield* Effect.raceFirst(Effect.forever(incoming), Effect.forever(outgoing)).pipe(
        Effect.raceFirst(revoked),
        Effect.ignoreCause,
      );
    }),
  });
});

export const routeLayer = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const extension = yield* BrowserExtension;
    yield* router.add(
      "GET",
      "/api/browser-extension/ws",
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const url = requestUrl(request);
        if (
          request.headers.upgrade?.toLowerCase() !== "websocket" ||
          Option.isNone(url) ||
          !url.value.searchParams.get("wsTicket")
        ) {
          return HttpServerResponse.empty({ status: 400 });
        }
        const session = yield* authenticateMediaRequest(AuthPreviewOperateScope);
        const sessions = yield* SessionStore.SessionStore;
        const stream = request.upgrade.pipe(
          Effect.flatMap(extension.connect),
          Effect.scoped,
          Effect.ignore,
        );
        yield* Effect.raceFirst(
          stream,
          sessions.awaitInvalidation(session.sessionId).pipe(
            Effect.catchTags({
              SessionCredentialVerificationError: (error) =>
                failEnvironmentInternal("internal_error", error),
            }),
          ),
        );
        return HttpServerResponse.empty();
      }),
    );
  }),
);
