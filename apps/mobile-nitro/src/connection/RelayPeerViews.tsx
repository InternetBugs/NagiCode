import {
  mobilePeers,
  mobilePeerDocument,
  type MobilePeer,
} from "@t3tools/client-runtime/rpc/mobile-peer";
import { useState, useSyncExternalStore } from "react";

import { WebView } from "../ui/WebView.tsx";
import script from "./peerStream.generated.ts";

function PeerView({ peer }: { peer: MobilePeer }) {
  const [source] = useState(() => ({
    html: mobilePeerDocument(script, peer.offer),
    baseURL: "https://localhost/",
  }));
  return (
    <WebView
      source={source}
      allowedURLs={["about:blank", source.baseURL]}
      layout={{ position: "absolute", width: 1, height: 1, left: -2 }}
      onAttach={(_post, run) => peer.attach(run)}
      onMessage={peer.receive}
      onTerminate={peer.close}
      onLoadError={peer.close}
    />
  );
}

export function RelayPeerViews() {
  const peers = useSyncExternalStore(mobilePeers.subscribe, mobilePeers.snapshot);
  return peers.map((peer) => <PeerView key={peer.id} peer={peer} />);
}
