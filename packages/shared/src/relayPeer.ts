import { RELAY_PEER_SIGNAL } from "@t3tools/contracts/relayPeer";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Semaphore from "effect/Semaphore";
import * as Socket from "effect/socket/Socket";

import { PART_PREFIX, PART_RECEIVED_FRAME, splitSocketFrame } from "./socketFrameParts.ts";

export interface PeerEvents {
  readonly signal: AbortSignal;
  readonly open: () => void;
  readonly message: (data: unknown) => void;
  readonly disconnected: () => void;
}

export interface RpcPeer {
  readonly sdp: string;
  readonly send: (frame: string) => Promise<void> | void;
}

type HostPeer = RpcPeer & { readonly accept: (answer: string) => Promise<void> };
export type AnswerPeer = (events: PeerEvents, offer: string) => Promise<RpcPeer>;
type Options =
  | { readonly role: "host"; readonly offer: (events: PeerEvents) => Promise<HostPeer> }
  | {
      readonly role: "client";
      readonly answer: AnswerPeer;
      readonly onFrame: () => void;
      readonly onDrop: () => void;
    };

const MAX_SDP_LENGTH = 64 * 1024;
const MAX_PENDING_CHARS = 32 * 1024 * 1024;
const PEER_PART_BYTES = 16 * 1024;

const peerError = () =>
  new Socket.SocketError({
    reason: new Socket.SocketCloseError({ code: 1011, closeReason: "Peer disconnected" }),
  });

/** The authenticated WebSocket owns the session, including revocation and relay fallback. */
export const withRelayPeer = Effect.fn("RelayPeer.wrap")(function* (
  socket: Socket.Socket,
  options: Options,
) {
  const writes = Semaphore.makeUnsafe(1);
  const relayWriter = yield* Effect.cached(socket.writer);
  let outbound: { peer: RpcPeer; disconnect: () => void } | undefined;

  const wrapWriter = (writer: Socket.Writer): Socket.Writer => {
    // Every RPC frame goes through here. Only a full SCTP or WebView buffer needs a timer.
    const send = Effect.fnUntraced(
      function* (frames: readonly (string | Uint8Array)[], current: NonNullable<typeof outbound>) {
        for (const frame of frames) {
          if (typeof frame !== "string") return yield* peerError();
          for (const part of splitSocketFrame(frame, PEER_PART_BYTES)) {
            yield* Effect.try({
              try: () => {
                const drain = current.peer.send(part);
                if (!drain) return Effect.void;
                return Effect.tryPromise({ try: () => drain, catch: peerError }).pipe(
                  Effect.timeout("15 seconds"),
                  Effect.mapError(peerError),
                );
              },
              catch: peerError,
            }).pipe(Effect.flatten);
          }
        }
      },
      (effect, _frames, current) => Effect.onError(effect, () => Effect.sync(current.disconnect)),
    );
    return {
      write: (frame) =>
        writes.withPermits(1)(
          Effect.suspend(() =>
            outbound && !Socket.isCloseEvent(frame) ? send([frame], outbound) : writer.write(frame),
          ),
        ),
      writeAll: (frames) =>
        writes.withPermits(1)(
          Effect.suspend(() => (outbound ? send(frames, outbound) : writer.writeAll(frames))),
        ),
    };
  };

  return Socket.make({
    writer: Effect.map(relayWriter, wrapWriter),
    reader: Effect.gen(function* () {
      const writer = yield* relayWriter;
      const reader = yield* socket.reader;
      const inbox = yield* Queue.bounded<string | Uint8Array, Socket.SocketError>(4096);
      const description = yield* Deferred.make<string>();
      const opened = yield* Deferred.make<void>();
      const switched = yield* Deferred.make<void>();
      // oxlint-disable-next-line effecttsgo/abort-controller-in-effect -- Negotiation failure must stop ICE while the socket scope stays alive on the relay.
      const controller = new AbortController();
      let switching = false;
      let incoming = false;
      let pending = "";
      let queuedChars = 0;
      const early: string[] = [];

      // After either direction crosses its barrier, a lost message has unknown delivery.
      // Reopen via the supervisor instead of replaying requests on the old WebSocket.
      const disconnect = () => {
        if (controller.signal.aborted) return;
        if (switching || incoming) {
          if (options.role === "client") options.onDrop();
          Queue.failCauseUnsafe(inbox, Cause.fail(peerError()));
        }
        controller.abort();
      };
      yield* Effect.addFinalizer(() => Effect.sync(() => controller.abort()));

      const deliver = (message: string) => {
        if (options.role === "client") options.onFrame();
        if (!Queue.offerUnsafe(inbox, message)) disconnect();
      };
      const events: PeerEvents = {
        signal: controller.signal,
        open: () => Deferred.doneUnsafe(opened, Effect.void),
        disconnected: disconnect,
        message(data) {
          if (controller.signal.aborted) return;
          if (typeof data !== "string" || data.length > PEER_PART_BYTES) return disconnect();
          if (pending.length + queuedChars + data.length > MAX_PENDING_CHARS) return disconnect();
          if (data.startsWith(PART_PREFIX)) {
            pending += data.slice(1);
            // A slow but progressing snapshot must keep the client's idle probe satisfied.
            if (incoming && options.role === "client") deliver(PART_RECEIVED_FRAME);
            return;
          }
          const message = pending + data;
          pending = "";
          if (incoming) return deliver(message);
          if (early.length >= 4096) return disconnect();
          early.push(message);
          queuedChars += message.length;
        },
      };

      const readRelay = Effect.gen(function* () {
        while (true) {
          for (const frame of yield* reader.pull) {
            if (typeof frame !== "string" || !frame.startsWith(RELAY_PEER_SIGNAL)) {
              if (!incoming) {
                if (options.role === "client") options.onFrame();
                yield* Queue.offer(inbox, frame);
              }
              continue;
            }
            if (frame.length > 1) {
              if (frame.length <= MAX_SDP_LENGTH + 1) {
                Deferred.doneUnsafe(description, Effect.succeed(frame.slice(1)));
              }
              continue;
            }
            incoming = true;
            if (controller.signal.aborted) return yield* peerError();
            // The first SCTP messages may have overtaken the final relay frame.
            for (const message of early) deliver(message);
            early.length = 0;
            queuedChars = 0;
            Deferred.doneUnsafe(switched, Effect.void);
          }
        }
      });
      yield* readRelay.pipe(
        Effect.tapError(() => Effect.sync(disconnect)),
        Effect.catchCause((cause) => Queue.failCause(inbox, cause)),
        Effect.forkScoped,
      );

      const signal = (sdp: string) => writes.withPermits(1)(writer.write(RELAY_PEER_SIGNAL + sdp));
      const negotiate = Effect.gen(function* () {
        let peer: RpcPeer;
        if (options.role === "host") {
          const host = yield* Effect.tryPromise({
            try: () => options.offer(events),
            catch: peerError,
          });
          yield* signal(host.sdp);
          const answer = yield* Deferred.await(description);
          yield* Effect.tryPromise({ try: () => host.accept(answer), catch: peerError });
          peer = host;
        } else {
          const offer = yield* Deferred.await(description);
          peer = yield* Effect.tryPromise({
            try: () => options.answer(events, offer),
            catch: peerError,
          });
          yield* signal(peer.sdp);
        }
        yield* Deferred.await(opened);
        yield* writes.withPermits(1)(
          Effect.gen(function* () {
            if (controller.signal.aborted) return;
            switching = true;
            yield* writer.write(RELAY_PEER_SIGNAL);
            outbound = { peer, disconnect };
          }),
        );
        yield* Deferred.await(switched);
      });
      yield* negotiate.pipe(
        Effect.timeout("15 seconds"),
        Effect.catchCause(() => Effect.sync(disconnect)),
        Effect.forkScoped,
      );
      return { upgrade: reader.upgrade, pull: Queue.takeAll(inbox) };
    }),
  });
});
