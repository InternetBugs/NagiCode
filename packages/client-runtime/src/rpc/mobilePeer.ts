import type { AnswerPeer, RpcPeer } from "@t3tools/shared/relayPeer";

export interface MobilePeer {
  readonly id: number;
  readonly offer: string;
  readonly receive: (data: string) => void;
  readonly close: () => void;
  readonly attach: (run: (script: string) => void) => () => void;
}

let nextId = 0;
let peers: readonly MobilePeer[] = [];
const listeners = new Set<() => void>();

function update(next: readonly MobilePeer[]) {
  peers = next;
  for (const notify of listeners) notify();
}

export const mobilePeers = {
  subscribe(notify: () => void) {
    listeners.add(notify);
    return () => listeners.delete(notify);
  },
  snapshot: () => peers,
};

export function mobilePeerDocument(script: string, offer: string) {
  const start = `T3PeerStream.start(${JSON.stringify(offer)});`;
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'"><script>${(script + "\n" + start).replace(/<\/script/gi, "<\\/script")}</script>`;
}

// Each relay session gets a local WebView only while it has an active ICE attempt or channel.
export const answerMobilePeer: AnswerPeer = (events, offer) =>
  new Promise<RpcPeer>((resolve, reject) => {
    let waiting: { resolve: () => void; reject: (error: Error) => void } | undefined;
    let inFlight = 0;
    let runScript: ((script: string) => void) | undefined;
    const send = (frame: string) => {
      if (!runScript || events.signal.aborted) throw new Error("Peer view unavailable");
      runScript(`T3PeerStream.send(${JSON.stringify(frame)});true;`);
      // Bound the bridge separately from the data channel's own send buffer.
      if (++inFlight < 16) return;
      return new Promise<void>((resolve, reject) => {
        waiting = { resolve, reject };
      });
    };
    const peer: MobilePeer = {
      id: nextId++,
      offer,
      close: events.disconnected,
      attach(run) {
        runScript = run;
        return () => {
          if (runScript === run) runScript = undefined;
        };
      },
      receive(data) {
        if (events.signal.aborted) return;
        if (data.startsWith("answer:")) resolve({ sdp: data.slice(7), send });
        else if (data === "open") events.open();
        else if (data === "closed") events.disconnected();
        else if (data.startsWith("data:")) events.message(data.slice(5));
        else if (data === "sent") {
          inFlight--;
          waiting?.resolve();
          waiting = undefined;
        }
      },
    };
    events.signal.addEventListener(
      "abort",
      () => {
        const error = new Error("Peer session ended");
        reject(error);
        waiting?.reject(error);
        update(peers.filter((entry) => entry !== peer));
      },
      { once: true },
    );
    update([...peers, peer]);
  });
