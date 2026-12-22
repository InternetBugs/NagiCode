import {
  isLocalLoopbackHost,
  isPrivateNetworkHost,
  isSharedAddressSpaceHost,
  isTailnetHost,
} from "@t3tools/shared/hostClassification";
import type { DesktopSshEnvironmentTarget } from "@t3tools/contracts";
import {
  deriveWsBaseUrl,
  extractRelayBasePath,
  isSelfRelayEndpointUrl,
} from "@t3tools/shared/advertisedEndpoint";
import * as Option from "effect/Option";

import {
  BearerConnectionProfile,
  type ConnectionCatalogEntry,
  type ConnectionRoute,
} from "./catalog.ts";
import {
  BearerConnectionTarget,
  type ConnectionTarget,
  type PreparedConnection,
  PrimaryConnectionTarget,
  SshConnectionTarget,
} from "./model.ts";
import { mFallback, msg } from "gt-i18n";
import type { M } from "gt-i18n";

export type ConnectionRouteKind =
  | "self-relay"
  | "loopback"
  | "lan"
  | "tailnet"
  | "vpn"
  | "public"
  | "ssh";

export function connectionRouteId(target: ConnectionTarget): string {
  switch (target._tag) {
    case "PrimaryConnectionTarget":
      return "primary";
    case "BearerConnectionTarget":
    case "SshConnectionTarget":
      return target.connectionId;
  }
}

export function connectionRoutes(entry: ConnectionCatalogEntry): ReadonlyArray<ConnectionRoute> {
  return [{ target: entry.target, profile: entry.profile }, ...(entry.alternateRoutes ?? [])];
}

export function entryWithRoutes(
  entry: ConnectionCatalogEntry,
  routes: ReadonlyArray<ConnectionRoute>,
): ConnectionCatalogEntry {
  const [first, ...rest] = routes;
  if (first === undefined) {
    throw new Error("A saved environment needs at least one route.");
  }
  const { alternateRoutes: _previous, ...base } = entry;
  return {
    ...base,
    target: first.target,
    profile: first.profile,
    ...(rest.length === 0 ? {} : { alternateRoutes: rest }),
  };
}

export function routeEntry(
  entry: ConnectionCatalogEntry,
  route: ConnectionRoute,
): ConnectionCatalogEntry {
  return entryWithRoutes(entry, [route]);
}

function targetWithLabel(target: ConnectionTarget, label: string): ConnectionTarget {
  switch (target._tag) {
    case "PrimaryConnectionTarget":
      return new PrimaryConnectionTarget({ ...target, label });
    case "BearerConnectionTarget":
      return new BearerConnectionTarget({ ...target, label });
    case "SshConnectionTarget":
      return new SshConnectionTarget({ ...target, label });
  }
}

/** Every route of an environment shows the name its server reports; null when all already do. */
export function routesWithLabel(
  routes: ReadonlyArray<ConnectionRoute>,
  label: string,
): ReadonlyArray<ConnectionRoute> | null {
  if (routes.every(({ target }) => target.label === label)) return null;
  return routes.map((route) => ({ ...route, target: targetWithLabel(route.target, label) }));
}

export function entryWithLabel(
  entry: ConnectionCatalogEntry,
  label: string,
): ConnectionCatalogEntry {
  const routes = routesWithLabel(connectionRoutes(entry), label);
  return routes === null ? entry : entryWithRoutes(entry, routes);
}

export function routeHttpBaseUrl(route: ConnectionRoute): string | null {
  if (route.target._tag === "PrimaryConnectionTarget") return route.target.httpBaseUrl;
  const profile = Option.getOrNull(route.profile);
  return profile?._tag === "BearerConnectionProfile" ? profile.httpBaseUrl : null;
}

function routeHostname(route: ConnectionRoute): string | null {
  const httpBaseUrl = routeHttpBaseUrl(route);
  if (httpBaseUrl === null) return null;
  try {
    return new URL(httpBaseUrl).hostname;
  } catch {
    return null;
  }
}

function directAddressKind(hostname: string, tailscale = false) {
  if (isLocalLoopbackHost(hostname)) return "loopback";
  if (tailscale || isTailnetHost(hostname)) return "tailnet";
  if (isSharedAddressSpaceHost(hostname)) return "vpn";
  return isPrivateNetworkHost(hostname) ? "lan" : "public";
}

export function connectionRouteKind(route: ConnectionRoute): ConnectionRouteKind {
  switch (route.target._tag) {
    case "SshConnectionTarget":
      return "ssh";
    case "PrimaryConnectionTarget":
    case "BearerConnectionTarget": {
      const httpBaseUrl = routeHttpBaseUrl(route);
      if (httpBaseUrl !== null && isSelfRelayEndpointUrl(httpBaseUrl)) return "self-relay";
      const hostname = routeHostname(route);
      if (hostname === null) return "public";
      const profile = Option.getOrNull(route.profile);
      return directAddressKind(
        hostname,
        profile?._tag === "BearerConnectionProfile" && profile.network === "tailscale",
      );
    }
  }
}

/**
 * Whether the route's address reaches the same machine on every network: TLS
 * proves who answers, and loopback cannot move. Any other plain http address,
 * a tailnet one too once Tailscale is down, can belong to another machine after
 * a network change, so an answer from it is not kept.
 */
export function routeKeepsItsHost(route: ConnectionRoute): boolean {
  if (routeHttpBaseUrl(route)?.startsWith("https:") === true) return true;
  return connectionRouteKind(route) === "loopback";
}

/**
 * Whether uploads reach the server with no relay, tunnel, or forward between. Only then may a
 * file pass the usual size cap, and the server checks the same from its side.
 *
 * `tailscalePeer` is the server's word that this socket's peer has a Tailscale address. A name
 * alone cannot show that: a short MagicDNS name such as `desk` can also resolve on the LAN.
 */
export function isDirectUploadConnection(
  connection: Pick<PreparedConnection, "target" | "httpBaseUrl"> | null,
  tailscalePeer = false,
): boolean {
  const tag = connection?.target._tag;
  if (tag !== "PrimaryConnectionTarget" && tag !== "BearerConnectionTarget") return false;
  if (isSelfRelayEndpointUrl(connection!.httpBaseUrl)) return false;
  try {
    const kind = directAddressKind(new URL(connection!.httpBaseUrl).hostname, tailscalePeer);
    return kind === "loopback" || kind === "tailnet" || kind === "vpn";
  } catch {
    return false;
  }
}

/** A loopback or LAN host answers within a few seconds or is not there. */
export function isNearbyAddress(httpBaseUrl: string): boolean {
  if (isSelfRelayEndpointUrl(httpBaseUrl)) return false;
  try {
    const kind = directAddressKind(new URL(httpBaseUrl).hostname);
    return kind === "loopback" || kind === "lan";
  } catch {
    return false;
  }
}

const ROUTE_KIND_RANK: Record<ConnectionRouteKind, number> = {
  loopback: 0,
  lan: 1,
  tailnet: 2,
  vpn: 2,
  public: 3,
  ssh: 4,
  "self-relay": 5,
};

export function insertRoute(
  routes: ReadonlyArray<ConnectionRoute>,
  route: ConnectionRoute,
  { aheadOfSameKind = false }: { readonly aheadOfSameKind?: boolean } = {},
): ReadonlyArray<ConnectionRoute> {
  const kind = connectionRouteKind(route);
  const rank = ROUTE_KIND_RANK[kind];
  const index = routes.findIndex((existing) => {
    const existingKind = connectionRouteKind(existing);
    return ROUTE_KIND_RANK[existingKind] > rank || (aheadOfSameKind && existingKind === kind);
  });
  return index === -1
    ? [...routes, route]
    : [...routes.slice(0, index), route, ...routes.slice(index)];
}

export function upsertRoute(
  routes: ReadonlyArray<ConnectionRoute>,
  route: ConnectionRoute,
): ReadonlyArray<ConnectionRoute> {
  const id = connectionRouteId(route.target);
  return routes.some((existing) => connectionRouteId(existing.target) === id)
    ? routes.map((existing) => (connectionRouteId(existing.target) === id ? route : existing))
    : // A route paired at a new address, such as localhost beside a saved
      // 127.0.0.1, goes first among its kind so its fresh credential connects.
      insertRoute(routes, route, { aheadOfSameKind: true });
}

export function findRouteToSameAddress(
  routes: ReadonlyArray<ConnectionRoute>,
  route: ConnectionRoute,
): ConnectionRoute | undefined {
  const key = routeAddressKey(route);
  return key === null ? undefined : routes.find((existing) => routeAddressKey(existing) === key);
}

function routeAddressKey(route: ConnectionRoute): string | null {
  const profile = Option.getOrNull(route.profile);
  switch (profile?._tag) {
    case "BearerConnectionProfile":
      return `bearer:${profile.httpBaseUrl.replace(/\/+$/, "")}`;
    case "SshConnectionProfile":
      return `ssh:${sshTargetKey(profile.target)}`;
    default:
      return null;
  }
}

/** @public */
export function connectionRouteLabelText(route: ConnectionRoute, resolve: M = mFallback): string {
  switch (connectionRouteKind(route)) {
    case "self-relay":
      return resolve(msg("Self-hosted relay"));
    case "loopback":
      return resolve(msg("This device"));
    case "lan":
      return "LAN";
    case "tailnet":
      // Tailscale Serve answers over HTTPS on the machine's name; the same machine's
      // plain address is another route, so the two are told apart.
      return routeHttpBaseUrl(route)?.startsWith("https:") === true
        ? resolve(msg("Tailscale HTTPS"))
        : "Tailscale";
    case "vpn":
      return "VPN";
    case "ssh": {
      const profile = Option.getOrNull(route.profile);
      return profile?._tag === "SshConnectionProfile"
        ? `SSH ${profile.target.username ? `${profile.target.username}@` : ""}${profile.target.hostname}`
        : "SSH";
    }
    case "public":
      return routeHostname(route) ?? resolve(msg("Remote link"));
  }
}

export function connectionRouteAddress(route: ConnectionRoute): string | null {
  if (route.target._tag === "SshConnectionTarget") {
    const profile = Option.getOrNull(route.profile);
    return profile?._tag === "SshConnectionProfile" ? profile.target.alias : null;
  }
  return routeHttpBaseUrl(route);
}

export const hasSavedBearerRoute = (entry: ConnectionCatalogEntry) =>
  connectionRoutes(entry).some((r) => !isLearned(r) && r.target._tag === "BearerConnectionTarget");

export function mergeLearnedRoutes(input: {
  readonly entry: ConnectionCatalogEntry;
  readonly activeRoute: ConnectionRoute;
  readonly reported: ReadonlyArray<ReportedEndpoint>;
  /** Plain HTTP routes are unusable from an HTTPS page (mixed content). */
  readonly allowInsecure: boolean;
}): ReadonlyArray<ConnectionRoute> | null {
  const { entry } = input;
  const active = input.activeRoute.target;
  const saved = connectionRoutes(entry);
  if (active._tag !== "BearerConnectionTarget") return null;
  const sharedCredential = credentialConnectionId(active.connectionId);
  const reported = new Map<string, URL>();
  const tailscaleOrigins = new Set<string>();
  for (const endpoint of input.reported) {
    let url: URL;
    try {
      url = new URL(endpoint.httpBaseUrl);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (url.protocol === "http:" && !input.allowInsecure) continue;
    // A loopback address names whichever device opens it, never the server.
    if (isLocalLoopbackHost(url.hostname)) continue;
    const address = url.origin + extractRelayBasePath(url.pathname);
    reported.set(address, url);
    if (endpoint.kind === "tailnet") tailscaleOrigins.add(address);
  }
  const normalized = (url: string) => url.replace(/\/+$/, "");
  const known = new Set(
    saved.flatMap((route) => {
      const url = routeHttpBaseUrl(route);
      return url === null || isLearned(route) ? [] : [normalized(url)];
    }),
  );
  const kept = saved.flatMap((route): ReadonlyArray<ConnectionRoute> => {
    const url = routeHttpBaseUrl(route);
    if (!isLearned(route)) {
      return [
        url === null || !reported.has(normalized(url))
          ? route
          : withNetwork(route, tailscaleOrigins.has(normalized(url))),
      ];
    }
    if (url === null || !reported.has(normalized(url)) || known.has(normalized(url))) return [];
    if (sendsTokenInClear(saved, route, tailscaleOrigins.has(normalized(url)))) return [];
    known.add(normalized(url));
    return [withNetwork(route, tailscaleOrigins.has(normalized(url)))];
  });
  let next: ReadonlyArray<ConnectionRoute> = kept;
  for (const [address, url] of reported) {
    if (known.has(address)) continue;
    if (
      url.protocol === "http:" &&
      !tailscaleOrigins.has(address) &&
      !tokenAllowsPlainHttp(saved, sharedCredential)
    ) {
      continue;
    }
    const httpBaseUrl = `${address}/`;
    const connectionId = learnedConnectionId(entry.target.environmentId, address, sharedCredential);
    next = insertRoute(next, {
      target: new BearerConnectionTarget({
        environmentId: entry.target.environmentId,
        label: entry.target.label,
        connectionId,
      }),
      profile: Option.some(
        new BearerConnectionProfile({
          connectionId,
          environmentId: entry.target.environmentId,
          label: entry.target.label,
          httpBaseUrl,
          wsBaseUrl: deriveWsBaseUrl(httpBaseUrl),
          learned: true,
          ...(tailscaleOrigins.has(address) ? { network: "tailscale" as const } : {}),
        }),
      ),
    });
  }
  const signature = (routes: ReadonlyArray<ConnectionRoute>) =>
    routes
      .map(
        (route) =>
          `${connectionRouteId(route.target)} ${routeHttpBaseUrl(route) ?? ""} ${connectionRouteKind(route)}`,
      )
      .join("\n");
  return signature(saved) === signature(next) ? null : next;
}

// A paired token goes to a plain HTTP address outside the tailnet when it was
// paired over plain HTTP, or when it is a key-bound DPoP token paired over a
// self-hosted relay (so LAN direct can preempt the relay without sending a
// replayable static bearer token in the clear).
function tokenAllowsPlainHttp(
  routes: ReadonlyArray<ConnectionRoute>,
  credentialId: string,
): boolean {
  const credentialRoute = routes.find((route) => connectionRouteId(route.target) === credentialId);
  if (credentialRoute === undefined) return false;
  const profile = Option.getOrNull(credentialRoute.profile);
  if (
    connectionRouteKind(credentialRoute) === "self-relay" &&
    profile?._tag === "BearerConnectionProfile" &&
    profile.credentialBinding === "dpop"
  ) {
    return true;
  }
  return (
    routeHttpBaseUrl(credentialRoute)?.startsWith("http:") === true &&
    (connectionRouteKind(credentialRoute) === "lan" ||
      connectionRouteKind(credentialRoute) === "public")
  );
}

/**
 * Whether connecting over `route` would send a paired token over plain HTTP
 * that it wasn't paired over. Checked against the token the route borrows,
 * so a route learned before this rule existed is refused too.
 */
export function sendsTokenInClear(
  routes: ReadonlyArray<ConnectionRoute>,
  route: ConnectionRoute,
  tailscale?: boolean,
): boolean {
  const profile = Option.getOrNull(route.profile);
  if (profile?._tag !== "BearerConnectionProfile") {
    return false;
  }
  if ((tailscale ?? profile.network === "tailscale") || !profile.httpBaseUrl.startsWith("http:")) {
    return false;
  }
  const credentialId = credentialConnectionId(connectionRouteId(route.target));
  return (
    credentialId !== connectionRouteId(route.target) && !tokenAllowsPlainHttp(routes, credentialId)
  );
}

/** Routes a connect may use: none sends a paired token over plain HTTP it wasn't paired over. */
export function usableRoutes(entry: ConnectionCatalogEntry): ReadonlyArray<ConnectionRoute> {
  const routes = connectionRoutes(entry);
  return routes.filter((route) => !sendsTokenInClear(routes, route));
}

export interface ReportedEndpoint {
  readonly httpBaseUrl: string;
  readonly kind?: string;
}

function withNetwork(route: ConnectionRoute, tailscale: boolean): ConnectionRoute {
  const profile = Option.getOrNull(route.profile);
  if (profile?._tag !== "BearerConnectionProfile") return route;
  if ((profile.network === "tailscale") === tailscale) return route;
  return {
    target: route.target,
    profile: Option.some(
      new BearerConnectionProfile({
        connectionId: profile.connectionId,
        environmentId: profile.environmentId,
        label: profile.label,
        httpBaseUrl: profile.httpBaseUrl,
        wsBaseUrl: profile.wsBaseUrl,
        ...(profile.learned === undefined ? {} : { learned: profile.learned }),
        ...(profile.credentialBinding === undefined
          ? {}
          : { credentialBinding: profile.credentialBinding }),
        ...(tailscale ? { network: "tailscale" as const } : {}),
      }),
    ),
  };
}

function learnedConnectionId(
  environmentId: string,
  origin: string,
  sharedCredential: string,
): string {
  return `learned:${environmentId}:${origin}@${sharedCredential}`;
}

export function credentialConnectionId(connectionId: string): string {
  const at = connectionId.indexOf("@");
  return connectionId.startsWith("learned:") && at !== -1
    ? connectionId.slice(at + 1)
    : connectionId;
}

export function isLearned(route: ConnectionRoute): boolean {
  const profile = Option.getOrNull(route.profile);
  return profile?._tag === "BearerConnectionProfile" && profile.learned === true;
}

/** A learned route cannot outlive the paired route whose credential it borrows. */
export function routesAfterRemoving(
  routes: ReadonlyArray<ConnectionRoute>,
  removedId: string,
): ReadonlyArray<ConnectionRoute> {
  const removed = routes.find((route) => connectionRouteId(route.target) === removedId);
  if (removed === undefined) return routes;
  return routes.filter((route) => {
    if (route === removed) return false;
    if (!isLearned(route)) return true;
    return credentialConnectionId(connectionRouteId(route.target)) !== removedId;
  });
}

/**
 * A route is offered for removal only when removing it leaves a route behind.
 * A learned route would be learned again, and the last route a learned route
 * borrows from would take the whole environment with it.
 */
export function canRemoveRoute(
  routes: ReadonlyArray<ConnectionRoute>,
  route: ConnectionRoute,
): boolean {
  return (
    !isLearned(route) && routesAfterRemoving(routes, connectionRouteId(route.target)).length > 0
  );
}

/**
 * A dragged route order shows until the saved routes catch up with it. It is
 * stale, and returns null, once the saved order matches it or the saved routes
 * are no longer the same set: kept any longer, it would hide a route added
 * later whenever the count happened to match again.
 */
export function pendingRouteOrder(
  pending: ReadonlyArray<string> | null,
  savedIds: ReadonlyArray<string>,
): ReadonlyArray<string> | null {
  if (pending === null || pending.length !== savedIds.length) return null;
  const saved = new Set(savedIds);
  if (!pending.every((id) => saved.has(id))) return null;
  return pending.some((id, index) => id !== savedIds[index]) ? pending : null;
}

export function sshTargetKey(target: DesktopSshEnvironmentTarget): string {
  return JSON.stringify([target.alias, target.hostname, target.username, target.port]);
}
