import {
  extractRelayBasePath,
  isSelfRelayEndpointUrl,
  RELAY_ROUTE_ID_PATTERN,
} from "@t3tools/shared/advertisedEndpoint";
import {
  getPairingTokenFromUrl,
  readHostedPairingRequest,
  readPairingAppLink,
} from "@t3tools/shared/remote";
import type { ConnectionCatalogEntry } from "./catalog.ts";
import { connectionRoutes, isLearned, routeHttpBaseUrl } from "./routes.ts";

function isIpLiteral(host: string): boolean {
  try {
    const hostname = new URL(`http://${host}`).hostname.replace(/^\[|\]$/g, "");
    if (hostname.includes(":")) return true;

    const octets = hostname.split(".");
    return (
      octets.length === 4 &&
      octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
    );
  } catch {
    return false;
  }
}

function addressUrl(address: string) {
  const url = new URL(
    address.includes("://") ? address : `${isIpLiteral(address) ? "http" : "https"}://${address}`,
  );
  if (!/^(https?|wss?):$/.test(url.protocol) || url.username || url.password) return null;
  return url;
}

export function buildPairingUrl(host: string, code: string): string {
  const h = host.trim();
  const c = code.trim();
  if (!h) return "";
  if (!c) return h;

  try {
    const url = addressUrl(h);
    if (!url) return "";
    // The code goes to the address shown, so a query cannot name another destination.
    url.search = "";
    url.hash = new URLSearchParams([["token", c]]).toString();
    return url.toString();
  } catch {
    return `${h}#token=${c}`;
  }
}

export function extractPairingUrlFromQrPayload(payload: string): string {
  const value = payload.trim();
  const link = readPairingAppLink(value);
  if (link) return link;
  try {
    const url = new URL(value);
    if (url.protocol === "t3code:") return url.searchParams.get("pairingUrl")?.trim() || value;
  } catch {}
  return value;
}

export function parsePairingUrl(value: string) {
  const input = extractPairingUrlFromQrPayload(value);
  try {
    const url = addressUrl(input);
    if (!url) return { host: "", code: "" };
    const hosted = readHostedPairingRequest(url);
    const target = hosted ? addressUrl(hosted.host) : url;
    if (!target) return { host: "", code: "" };
    const path = extractRelayBasePath(target.pathname);
    if (!path && /^\/r(?:\/|$)/.test(target.pathname)) return { host: "", code: "" };
    return { host: target.origin + path, code: getPairingTokenFromUrl(url) ?? "" };
  } catch {
    return { host: "", code: "" };
  }
}

export interface PairingDraft {
  readonly mode: "relay" | "direct";
  readonly address: string;
  readonly route: string;
  readonly code: string;
  readonly review: boolean;
}

export function emptyPairingDraft(server = "", mode: PairingDraft["mode"] = "relay"): PairingDraft {
  return { mode, address: mode === "relay" ? server : "", route: "", code: "", review: false };
}

function routeId(value: string) {
  return value
    .trim()
    .replace(/^\/?r\//, "")
    .replace(/\/$/, "");
}

export function readPairingInput(value: string, server = ""): PairingDraft | null {
  const input = value.trim();
  const route = routeId(input);
  if (RELAY_ROUTE_ID_PATTERN.test(route)) return { ...emptyPairingDraft(server), route };
  if (!input || input.startsWith("/") || /^rt-[^./]+$/.test(input)) return null;
  const { host, code } = parsePairingUrl(input);
  if (!host) return null;
  const url = new URL(host);
  const path = extractRelayBasePath(url.pathname);
  const relay = isSelfRelayEndpointUrl(host);
  if (!code && !relay && !input.includes("://") && !/[.:]/.test(input)) return null;
  return {
    mode: relay ? "relay" : "direct",
    address: url.origin,
    route: path.slice(3),
    code,
    review: code.length > 0,
  };
}

export function needsRelayPath(draft: PairingDraft) {
  if (draft.mode === "direct") return false;
  const address = draft.address.trim();
  const host = address.replace(/^(?:https?|wss?):\/\//i, "");
  const dot = host.indexOf(".");
  return dot < 0 || !RELAY_ROUTE_ID_PATTERN.test(host.slice(0, dot).toLowerCase());
}

export function changePairingField(
  draft: PairingDraft,
  field: "address" | "route" | "code",
  value: string,
): PairingDraft {
  if (field === "code") return { ...draft, code: value };
  if (field === "route" && !value.includes(".") && !value.includes("://")) {
    return { ...draft, route: routeId(value) };
  }
  const pasted = Math.abs(value.length - draft[field].length) > 1;
  if (pasted || value.includes("/r/") || value.includes("token=")) {
    const server = needsRelayPath(draft) && !draft.address.startsWith("rt-") ? draft.address : "";
    const next = readPairingInput(value, server);
    if (next?.review) return next;
    if (next?.mode === "relay") return { ...next, code: draft.code };
  }
  if (
    field === "address" &&
    !draft.route &&
    /^(?:\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(value) &&
    isIpLiteral(value)
  ) {
    return { ...draft, mode: "direct", address: value };
  }
  return { ...draft, [field]: value };
}

export function pairingTarget(draft: PairingDraft) {
  const address = draft.address.trim();
  if (!address || !draft.code.trim() || /[?#]/.test(address)) return null;
  let url;
  try {
    url = addressUrl(address);
  } catch {
    return null;
  }
  if (!url || url.pathname !== "/") return null;
  const path = needsRelayPath(draft);
  if (path && !RELAY_ROUTE_ID_PATTERN.test(draft.route)) return null;
  const host = path ? `${url.origin}/r/${draft.route}` : url.origin;
  return { pairingUrl: buildPairingUrl(host, draft.code), relayServer: path ? url.origin : null };
}

export function savedRelayServers(entries: Iterable<ConnectionCatalogEntry>, lastServer?: string) {
  const servers = new Set<string>();
  for (const entry of entries) {
    for (const route of connectionRoutes(entry)) {
      if (isLearned(route)) continue;
      const address = routeHttpBaseUrl(route);
      if (!address || !isSelfRelayEndpointUrl(address)) continue;
      const url = new URL(address);
      if (extractRelayBasePath(url.pathname)) servers.add(url.origin);
    }
  }
  const preferred = lastServer && servers.has(lastServer) ? lastServer : undefined;
  const choices = [...servers];
  return { choices, defaultServer: preferred ?? (choices.length === 1 ? choices[0] : undefined) };
}
