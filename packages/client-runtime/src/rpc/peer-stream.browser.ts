import type { RpcPeer } from "@t3tools/shared/relayPeer";
import { answerBrowserPeer } from "./browserPeer.ts";

let peer: RpcPeer | undefined;
let sending = Promise.resolve();

declare global {
  interface Window {
    ReactNativeWebView: { postMessage: (message: string) => void };
  }
}

function post(data: string) {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Native WebView bridges accept a single string.
  window.ReactNativeWebView.postMessage(data);
}

function closed() {
  post("closed");
}

export function start(offer: string) {
  const controller = new AbortController();
  window.addEventListener("pagehide", () => controller.abort(), { once: true });
  void answerBrowserPeer(
    {
      signal: controller.signal,
      open: () => post("open"),
      disconnected: closed,
      message: (data) => {
        if (typeof data === "string") post("data:" + data);
        else closed();
      },
    },
    offer,
  ).then((answer) => {
    peer = answer;
    post("answer:" + answer.sdp);
  }, closed);
}

export function send(frame: string) {
  sending = sending
    .then(async () => {
      if (!peer) return closed();
      await peer.send(frame);
      post("sent");
    })
    .catch(closed);
}
