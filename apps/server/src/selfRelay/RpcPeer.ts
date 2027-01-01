import { RELAY_PEER_CHANNEL } from "@t3tools/contracts/relayPeer";
import { peerSender, RELAY_STUN_URLS } from "@t3tools/shared/peerChannel";
import type { PeerEvents } from "@t3tools/shared/relayPeer";

export async function offerRpcPeer(events: PeerEvents) {
  const { RTCPeerConnection } = await import("werift");
  events.signal.throwIfAborted();
  const connection = new RTCPeerConnection({
    iceServers: RELAY_STUN_URLS.map((urls) => ({ urls })),
    iceUseTcp: false,
    iceStunGatherTimeout: 3,
  });
  events.signal.addEventListener("abort", () => void connection.close(), { once: true });
  const channel = connection.createDataChannel(RELAY_PEER_CHANNEL.label, {
    negotiated: true,
    id: RELAY_PEER_CHANNEL.id,
  });
  channel.onopen = events.open;
  channel.onmessage = ({ data }) => events.message(data);
  channel.onclose = events.disconnected;
  channel.onerror = events.disconnected;
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === "failed") events.disconnected();
  };
  await connection.setLocalDescription(await connection.createOffer());
  return {
    sdp: connection.localDescription!.sdp,
    accept: async (sdp: string) => {
      await connection.setRemoteDescription({ type: "answer", sdp });
    },
    send: peerSender(channel, events.signal),
  };
}
