// Only an opted-in client can receive these frames. The empty payload marks
// the last WebSocket frame before ordered RPC delivery moves to SCTP.
export const RELAY_PEER_QUERY = "rpcPeer";
export const RELAY_PEER_VERSION = "1";
export const RELAY_PEER_SIGNAL = "\u001f";
export const RELAY_PEER_CHANNEL = { label: "nagicode-rpc", id: 0 } as const;
