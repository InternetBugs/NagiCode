import type { RpcPeer } from "./relayPeer.ts";

export const RELAY_STUN_URLS = [
  "stun:stun.miwifi.com:3478",
  "stun:stun.chat.bilibili.com:3478",
  "stun:stun.cloudflare.com:3478",
  "stun:stun.l.google.com:19302",
];

export function peerSender(
  channel: {
    readonly bufferedAmount: number;
    bufferedAmountLowThreshold: number;
    addEventListener(type: string, listener: () => void, options: { once: boolean }): void;
    send(data: string): void;
  },
  signal: AbortSignal,
): RpcPeer["send"] {
  channel.bufferedAmountLowThreshold = 128 * 1024;
  return (data) => {
    signal.throwIfAborted();
    channel.send(data);
    if (channel.bufferedAmount < 512 * 1024) return;
    return new Promise<void>((resolve, reject) => {
      const abort = () => reject(new Error("Peer closed"));
      signal.addEventListener("abort", abort, { once: true });
      channel.addEventListener(
        "bufferedamountlow",
        () => {
          signal.removeEventListener("abort", abort);
          resolve();
        },
        { once: true },
      );
    });
  };
}
