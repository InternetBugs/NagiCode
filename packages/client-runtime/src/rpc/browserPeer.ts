import { RELAY_PEER_CHANNEL } from "@t3tools/contracts/relayPeer";
import { peerSender, RELAY_STUN_URLS } from "@t3tools/shared/peerChannel";
import type { AnswerPeer } from "@t3tools/shared/relayPeer";

export const answerBrowserPeer: AnswerPeer = async (events, offer) => {
  const connection = new RTCPeerConnection({
    iceServers: RELAY_STUN_URLS.map((urls) => ({ urls })),
  });
  events.signal.addEventListener("abort", () => connection.close(), { once: true });
  const channel = connection.createDataChannel(RELAY_PEER_CHANNEL.label, {
    negotiated: true,
    id: RELAY_PEER_CHANNEL.id,
  });
  channel.onopen = events.open;
  channel.onmessage = (event) => events.message(event.data);
  channel.onclose = events.disconnected;
  channel.onerror = events.disconnected;
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === "failed") events.disconnected();
  };

  await connection.setRemoteDescription({ type: "offer", sdp: offer });
  await connection.setLocalDescription(await connection.createAnswer());
  // Send one SDP with all available candidates even when a regional STUN endpoint is unreachable.
  if (connection.iceGatheringState !== "complete") {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        connection.onicegatheringstatechange = null;
        events.signal.removeEventListener("abort", finish);
        resolve();
      };
      // oxlint-disable-next-line effecttsgo/global-timers -- This adapter also runs inside the mobile WebView, outside the Effect runtime.
      const timer = setTimeout(finish, 3_000);
      events.signal.addEventListener("abort", finish, { once: true });
      connection.onicegatheringstatechange = () => {
        if (connection.iceGatheringState === "complete") finish();
      };
    });
  }
  events.signal.throwIfAborted();
  return { sdp: connection.localDescription!.sdp, send: peerSender(channel, events.signal) };
};
