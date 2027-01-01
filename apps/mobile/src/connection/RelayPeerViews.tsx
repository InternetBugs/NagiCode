import {
  mobilePeers,
  mobilePeerDocument,
  type MobilePeer,
} from "@t3tools/client-runtime/rpc/mobile-peer";
import script from "@t3tools/mobile-peer-stream";
import { useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";

function PeerView({ peer }: { peer: MobilePeer }) {
  const [source] = useState(() => ({
    html: mobilePeerDocument(script, peer.offer),
    baseUrl: "https://localhost/",
  }));
  return (
    <WebView<object>
      source={source}
      ref={(view) => (view ? peer.attach((code) => view.injectJavaScript(code)) : undefined)}
      onShouldStartLoadWithRequest={({ url }) => url === "about:blank" || url === source.baseUrl}
      onMessage={({ nativeEvent }) => peer.receive(nativeEvent.data)}
      onContentProcessDidTerminate={peer.close}
      onRenderProcessGone={peer.close}
      onError={peer.close}
    />
  );
}

export function RelayPeerViews() {
  const peers = useSyncExternalStore(mobilePeers.subscribe, mobilePeers.snapshot);
  if (!peers.length) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, left: -2 }}>
      {peers.map((peer) => (
        <PeerView key={peer.id} peer={peer} />
      ))}
    </View>
  );
}
