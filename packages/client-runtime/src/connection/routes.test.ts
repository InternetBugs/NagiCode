import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Option from "effect/Option";
import { mFallback } from "gt-i18n";
import type { M } from "gt-i18n";

import {
  BearerConnectionProfile,
  type ConnectionCatalogEntry,
  type ConnectionRoute,
} from "./catalog.ts";
import { pullRequestRoutingConnectionKey } from "./pullRequestRoutingPermissions.ts";
import { BearerConnectionTarget } from "./model.ts";
import {
  connectionRouteId,
  connectionRouteKind,
  connectionRouteLabelText,
  credentialConnectionId,
  insertRoute,
  entryWithRoutes,
  mergeLearnedRoutes,
  isDirectUploadConnection,
  routeKeepsItsHost,
  routesAfterRemoving,
  sendsTokenInClear,
  upsertRoute,
  usableRoutes,
} from "./routes.ts";

const ENVIRONMENT_ID = EnvironmentId.make("environment-1");

function direct(id: string, httpBaseUrl: string): ConnectionRoute {
  return {
    target: new BearerConnectionTarget({
      environmentId: ENVIRONMENT_ID,
      label: "Desk",
      connectionId: id,
    }),
    profile: Option.some(
      new BearerConnectionProfile({
        connectionId: id,
        environmentId: ENVIRONMENT_ID,
        label: "Desk",
        httpBaseUrl,
        wsBaseUrl: httpBaseUrl.replace(/^http/, "ws"),
      }),
    ),
  };
}

const LAN = direct("lan", "http://192.168.1.10:3773/");
const TAILNET = direct("tailnet", "https://desk.tail1234.ts.net/");
const PUBLIC = direct("public", "https://desk.example.com/");
const SELF_RELAY = direct("self-relay", "https://relay.example.com/r/rt-abcdefghijklmnop/");
const SELF_RELAY_SUBDOMAIN = direct(
  "self-relay-sub",
  "https://rt-abcdefghijklmnop.relay.example.com/",
);

function learned(id: string, httpBaseUrl: string): ConnectionRoute {
  const route = direct(id, httpBaseUrl);
  const profile = Option.getOrThrow(route.profile) as BearerConnectionProfile;
  return {
    target: route.target,
    profile: Option.some(new BearerConnectionProfile({ ...profile, learned: true })),
  };
}

describe("connection routes", () => {
  it("knows which addresses reach the same machine on every network", () => {
    const tailnetIp = direct("ts-ip", "http://100.101.102.103:3773/");
    const profile = Option.getOrThrow(tailnetIp.profile) as BearerConnectionProfile;
    const marked = {
      target: tailnetIp.target,
      profile: Option.some(new BearerConnectionProfile({ ...profile, network: "tailscale" })),
    };
    expect(routeKeepsItsHost(PUBLIC)).toBe(true);
    expect(routeKeepsItsHost(direct("ts-tls", "https://desk.tail1234.ts.net/"))).toBe(true);
    expect(routeKeepsItsHost(direct("lo", "http://127.0.0.1:3773/"))).toBe(true);
    // With Tailscale down, a plain http tailnet address can reach another host:
    // carrier networks use 100.64.0.0/10 too, and nothing proves who answers.
    expect(routeKeepsItsHost(direct("ts", "http://desk.tail1234.ts.net:3773/"))).toBe(false);
    expect(routeKeepsItsHost(marked)).toBe(false);
    expect(routeKeepsItsHost(tailnetIp)).toBe(false);
    expect(routeKeepsItsHost(LAN)).toBe(false);
    expect(routeKeepsItsHost(direct("http", "http://desk.example.com/"))).toBe(false);
  });

  it("takes large uploads only on loopback and Tailscale routes it reaches itself", () => {
    const connection = (route: ConnectionRoute, httpBaseUrl: string) => ({
      target: route.target,
      httpBaseUrl,
    });
    const direct = (httpBaseUrl: string) => isDirectUploadConnection(connection(LAN, httpBaseUrl));
    expect(direct("http://127.0.0.1:3773/")).toBe(true);
    expect(direct("https://desk.tail1234.ts.net/")).toBe(true);
    expect(direct("http://100.101.102.103:3773/")).toBe(true);
    expect(direct("http://192.168.1.10:3773/")).toBe(false);
    expect(direct("https://desk.example.com/")).toBe(false);
    // A short MagicDNS name also resolves on a LAN, so only the server's view of the peer counts.
    expect(direct("http://desk:3773/")).toBe(false);
    expect(isDirectUploadConnection(connection(LAN, "http://desk:3773/"), true)).toBe(true);
    expect(
      isDirectUploadConnection(
        connection(SELF_RELAY, "http://127.0.0.1:8787/r/rt-abcdefghijklmnop/"),
        true,
      ),
    ).toBe(false);
    expect(isDirectUploadConnection(null)).toBe(false);
  });

  it("translates the Tailscale HTTPS label", () => {
    const resolve: M = (encodedMsg, options) => {
      const english = mFallback(encodedMsg, options);
      return `[${english}]` as typeof english;
    };
    expect(connectionRouteLabelText(TAILNET, resolve)).toBe("[Tailscale HTTPS]");
    expect(
      connectionRouteLabelText(direct("ts", "http://desk.tail1234.ts.net:3773/"), resolve),
    ).toBe("Tailscale");
  });

  it("orders direct routes by kind ahead of a self-hosted relay", () => {
    expect(insertRoute([LAN, SELF_RELAY], TAILNET)).toEqual([LAN, TAILNET, SELF_RELAY]);
    expect(insertRoute([TAILNET], LAN)).toEqual([LAN, TAILNET]);
    expect(insertRoute([SELF_RELAY], LAN)).toEqual([LAN, SELF_RELAY]);
    expect(insertRoute([LAN], SELF_RELAY)).toEqual([LAN, SELF_RELAY]);
    expect(insertRoute([SELF_RELAY_SUBDOMAIN], PUBLIC)).toEqual([PUBLIC, SELF_RELAY_SUBDOMAIN]);
    expect(connectionRouteKind(SELF_RELAY)).toBe("self-relay");
    expect(connectionRouteKind(SELF_RELAY_SUBDOMAIN)).toBe("self-relay");
  });

  it("puts a newly paired route ahead of saved routes of the same kind", () => {
    const pasted = direct("lan-2", "http://192.168.1.11:3773/");
    expect(upsertRoute([LAN, TAILNET], pasted)).toEqual([pasted, LAN, TAILNET]);
  });
});

describe("learned routes", () => {
  const dpopSelfRelay: ConnectionRoute = {
    target: SELF_RELAY.target,
    profile: Option.some(
      new BearerConnectionProfile({
        ...(Option.getOrThrow(SELF_RELAY.profile) as BearerConnectionProfile),
        credentialBinding: "dpop",
      }),
    ),
  };
  const relayOnly: ConnectionCatalogEntry = { ...dpopSelfRelay, enabled: true };
  const ids = (routes: ReadonlyArray<ConnectionRoute> | null) =>
    routes?.map((route) => connectionRouteId(route.target)) ?? null;
  const profileOf = (route: ConnectionRoute) => Option.getOrThrow(route.profile);

  it("retains distinct relay routes on a shared CDN hostname across reconnects", () => {
    const first = direct("desk", "https://cdn.example.com/r/rt-abcdefghijklmnop/");
    const other = "https://cdn.example.com/r/rt-ponmlkjihgfedcba/";
    const entry = { ...first, enabled: true };
    const reported = [
      { httpBaseUrl: "https://cdn.example.com/r/rt-abcdefghijklmnop/" },
      { httpBaseUrl: other },
    ];
    const input = { entry, activeRoute: first, reported, allowInsecure: false };
    const routes = mergeLearnedRoutes(input)!;
    expect(routes).toHaveLength(2);
    const learnedRoute = routes.find((route) => route.target !== first.target)!;
    expect(profileOf(learnedRoute)).toMatchObject({
      httpBaseUrl: other,
      wsBaseUrl: "wss://cdn.example.com/r/rt-ponmlkjihgfedcba/",
    });
    expect(
      mergeLearnedRoutes({ ...input, entry: { ...entry, alternateRoutes: [learnedRoute] } }),
    ).toBeNull();
  });

  it("replaces a learned LAN address when the server reports a new one", () => {
    const first = mergeLearnedRoutes({
      entry: relayOnly,
      activeRoute: dpopSelfRelay,
      reported: [{ httpBaseUrl: "http://192.168.1.10:3773/" }],
      allowInsecure: true,
    })!;
    const entry = entryWithRoutes(relayOnly, first);
    const moved = mergeLearnedRoutes({
      entry,
      activeRoute: dpopSelfRelay,
      reported: [{ httpBaseUrl: "http://10.0.0.42:3773/" }],
      allowInsecure: true,
    });
    expect(ids(moved)).toEqual([
      `learned:${ENVIRONMENT_ID}:http://10.0.0.42:3773@self-relay`,
      "self-relay",
    ]);
  });

  it("leaves user routes alone and does not learn an address already saved", () => {
    const entry: ConnectionCatalogEntry = {
      target: LAN.target,
      profile: LAN.profile,
      alternateRoutes: [dpopSelfRelay],
      enabled: true,
    };
    expect(
      mergeLearnedRoutes({
        entry,
        activeRoute: dpopSelfRelay,
        reported: [{ httpBaseUrl: "http://192.168.1.10:3773" }],
        allowInsecure: true,
      }),
    ).toBeNull();
    expect(
      mergeLearnedRoutes({ entry, activeRoute: dpopSelfRelay, reported: [], allowInsecure: true }),
    ).toBeNull();
  });

  it("borrows the paired token when learned over a bearer route", () => {
    const entry = { ...LAN, enabled: true };
    const routes = mergeLearnedRoutes({
      entry,
      activeRoute: LAN,
      reported: [{ httpBaseUrl: "https://desk.tail1234.ts.net/" }],
      allowInsecure: true,
    })!;
    const learned = routes.find((route) => connectionRouteKind(route) === "tailnet")!;
    expect(credentialConnectionId(connectionRouteId(learned.target))).toBe("lan");
  });

  it("keeps a token paired over HTTPS off plain HTTP addresses outside the tailnet", () => {
    const entry = entryWithRoutes(relayOnly, [PUBLIC, dpopSelfRelay]);
    const routes = mergeLearnedRoutes({
      entry,
      activeRoute: PUBLIC,
      reported: [
        { kind: "lan", httpBaseUrl: "http://192.168.1.10:3773/" },
        { kind: "tailnet", httpBaseUrl: "http://100.101.102.103:3773/" },
        { kind: "tailnet", httpBaseUrl: "https://desk.tail1234.ts.net/" },
      ],
      allowInsecure: true,
    });
    expect(ids(routes)).toEqual([
      `learned:${ENVIRONMENT_ID}:http://100.101.102.103:3773@public`,
      `learned:${ENVIRONMENT_ID}:https://desk.tail1234.ts.net@public`,
      "public",
      "self-relay",
    ]);
  });

  it("drops a stale plain HTTP route borrowing an HTTPS-paired token while another route is active", () => {
    const lanOrigin = "http://10.0.0.42:3773";
    const stale = learned(`learned:${ENVIRONMENT_ID}:${lanOrigin}@public`, `${lanOrigin}/`);
    const entry = entryWithRoutes(relayOnly, [stale, PUBLIC, dpopSelfRelay]);
    expect(sendsTokenInClear([stale, PUBLIC, dpopSelfRelay], stale)).toBe(true);
    expect(ids(usableRoutes(entry))).toEqual(["public", "self-relay"]);
    const routes = mergeLearnedRoutes({
      entry,
      activeRoute: dpopSelfRelay,
      reported: [{ kind: "lan", httpBaseUrl: `${lanOrigin}/` }],
      allowInsecure: true,
    });
    expect(ids(routes)).toEqual([
      `learned:${ENVIRONMENT_ID}:${lanOrigin}@self-relay`,
      "public",
      "self-relay",
    ]);
  });

  it("learns plain HTTP LAN addresses over a token paired over plain HTTP", () => {
    const entry = entryWithRoutes(relayOnly, [LAN, dpopSelfRelay]);
    const routes = mergeLearnedRoutes({
      entry,
      activeRoute: LAN,
      reported: [{ kind: "lan", httpBaseUrl: "http://10.0.0.42:3773/" }],
      allowInsecure: true,
    });
    expect(ids(routes)).toEqual([
      "lan",
      `learned:${ENVIRONMENT_ID}:http://10.0.0.42:3773@lan`,
      "self-relay",
    ]);
  });

  it("skips plain HTTP from an HTTPS page and never learns loopback", () => {
    expect(
      mergeLearnedRoutes({
        entry: relayOnly,
        activeRoute: dpopSelfRelay,
        reported: [
          { httpBaseUrl: "http://192.168.1.10:3773/" },
          { httpBaseUrl: "http://127.0.0.1:3773/" },
        ],
        allowInsecure: false,
      }),
    ).toBeNull();
  });

  it("removes learned routes along with the route whose credential they borrow", () => {
    const overRelay = mergeLearnedRoutes({
      entry: relayOnly,
      activeRoute: dpopSelfRelay,
      reported: [{ httpBaseUrl: "http://192.168.1.10:3773/" }],
      allowInsecure: true,
    })!;
    expect(routesAfterRemoving(overRelay, "self-relay")).toEqual([]);

    const paired = entryWithRoutes(relayOnly, [LAN, dpopSelfRelay]);
    const overLan = mergeLearnedRoutes({
      entry: paired,
      activeRoute: LAN,
      reported: [{ httpBaseUrl: "https://desk.tail1234.ts.net/" }],
      allowInsecure: true,
    })!;
    expect(ids(routesAfterRemoving(overLan, "lan"))).toEqual(["self-relay"]);
    expect(ids(routesAfterRemoving(overLan, "self-relay"))).toHaveLength(2);
  });

  it("keeps pull request routing trust when a route is learned", () => {
    const learned = mergeLearnedRoutes({
      entry: relayOnly,
      activeRoute: dpopSelfRelay,
      reported: [{ httpBaseUrl: "http://192.168.1.10:3773/" }],
      allowInsecure: true,
    })!;
    const withLearned = entryWithRoutes(relayOnly, learned);
    expect(pullRequestRoutingConnectionKey(withLearned)).toBe(
      pullRequestRoutingConnectionKey(relayOnly),
    );
  });

  it("learns a self-hosted relay endpoint behind LAN as a fallback route", () => {
    const entry = { ...LAN, enabled: true };
    const routes = mergeLearnedRoutes({
      entry,
      activeRoute: LAN,
      reported: [
        { kind: "lan", httpBaseUrl: "http://192.168.1.10:3773/" },
        { kind: "self-relay", httpBaseUrl: "https://relay.example.com/r/rt-abcdefghijklmnop/" },
      ],
      allowInsecure: true,
    })!;
    expect(ids(routes)).toEqual([
      "lan",
      `learned:${ENVIRONMENT_ID}:https://relay.example.com/r/rt-abcdefghijklmnop@lan`,
    ]);
    expect(routes.map((route) => connectionRouteKind(route))).toEqual(["lan", "self-relay"]);
  });

  it("learns LAN ahead of a DPoP-bound self-hosted relay route, but keeps static HTTPS bearer off plain HTTP", () => {
    const dpopRoutes = mergeLearnedRoutes({
      entry: relayOnly,
      activeRoute: dpopSelfRelay,
      reported: [
        { kind: "lan", httpBaseUrl: "http://192.168.1.10:3773/" },
        { kind: "self-relay", httpBaseUrl: "https://relay.example.com/r/rt-abcdefghijklmnop/" },
      ],
      allowInsecure: true,
    })!;
    expect(ids(dpopRoutes)).toEqual([
      `learned:${ENVIRONMENT_ID}:http://192.168.1.10:3773@self-relay`,
      "self-relay",
    ]);
    expect(dpopRoutes.map((route) => connectionRouteKind(route))).toEqual(["lan", "self-relay"]);
    expect(profileOf(dpopRoutes[0]!)).toMatchObject({
      learned: true,
      wsBaseUrl: "ws://192.168.1.10:3773/",
    });

    const staticBearerRoutes = mergeLearnedRoutes({
      entry: { ...SELF_RELAY, enabled: true },
      activeRoute: SELF_RELAY,
      reported: [{ kind: "lan", httpBaseUrl: "http://192.168.1.10:3773/" }],
      allowInsecure: true,
    });
    expect(staticBearerRoutes).toBeNull();
  });

  it("keeps borrowing the original credential when learning over a learned route", () => {
    const first = mergeLearnedRoutes({
      entry: relayOnly,
      activeRoute: dpopSelfRelay,
      reported: [{ httpBaseUrl: "http://192.168.1.10:3773/" }],
      allowInsecure: true,
    })!;
    const learnedLan = first[0]!;
    const entry = entryWithRoutes(relayOnly, first);
    const next = mergeLearnedRoutes({
      entry,
      activeRoute: learnedLan,
      reported: [
        { httpBaseUrl: "http://192.168.1.10:3773/" },
        { httpBaseUrl: "https://desk.tail1234.ts.net/" },
      ],
      allowInsecure: true,
    })!;
    expect(next.map(connectionRouteKind)).toEqual(["lan", "tailnet", "self-relay"]);
    for (const route of next.slice(0, 2)) {
      expect(credentialConnectionId(connectionRouteId(route.target))).toBe("self-relay");
    }
  });
});
