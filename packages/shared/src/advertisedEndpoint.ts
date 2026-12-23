import type {
  AdvertisedEndpoint,
  AdvertisedEndpointHostedHttpsCompatibility,
  AdvertisedEndpointProvider,
  AdvertisedEndpointReachability,
  AdvertisedEndpointSource,
  AdvertisedEndpointStatus,
} from "@t3tools/contracts";

export interface CreateAdvertisedEndpointInput {
  readonly id: string;
  readonly label: string;
  readonly provider: AdvertisedEndpointProvider;
  readonly httpBaseUrl: string;
  readonly reachability: AdvertisedEndpointReachability;
  readonly hostedHttpsCompatibility?: AdvertisedEndpointHostedHttpsCompatibility;
  readonly source: AdvertisedEndpointSource;
  readonly status?: AdvertisedEndpointStatus;
  readonly isDefault?: boolean;
  readonly description?: string;
}

// Keep accepting short IDs because older self-hosted relays issued them.
export const RELAY_ROUTE_ID_PATTERN = /^rt-[a-z2-7]{4,64}$/;
const RELAY_BASE_PATH_PATTERN = /^(\/r\/rt-[a-z2-7]{4,64})(?:\/|$)/;

/** Preserves `/r/rt-...` path prefixes used by single-domain self-hosted relays. */
export function extractRelayBasePath(pathname: string): string {
  const match = RELAY_BASE_PATH_PATTERN.exec(pathname);
  return match?.[1] ?? "";
}

/** Matches either `/r/rt-...` path-prefix or `rt-....<domain>` subdomain self-hosted relay endpoints. */
export function isSelfRelayEndpointUrl(rawValue: string): boolean {
  try {
    const url = new URL(rawValue);
    if (extractRelayBasePath(url.pathname) !== "") return true;
    const firstLabel = url.hostname.toLowerCase().split(".")[0] ?? "";
    return RELAY_ROUTE_ID_PATTERN.test(firstLabel);
  } catch {
    return false;
  }
}

export function joinEndpointPath(baseUrl: string, pathname: string): string {
  const url = new URL(baseUrl);
  const prefix = extractRelayBasePath(url.pathname);
  const target = new URL(pathname.startsWith("/") ? pathname : `/${pathname}`, "http://local.t3");
  url.pathname = `${prefix}${target.pathname}`;
  url.search = target.search;
  url.hash = target.hash;
  return url.toString();
}

export function normalizeHttpBaseUrl(rawValue: string): string {
  const url = new URL(rawValue);
  if (url.protocol === "ws:") {
    url.protocol = "http:";
  } else if (url.protocol === "wss:") {
    url.protocol = "https:";
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Endpoint must use HTTP or HTTPS. Received ${url.protocol}`);
  }

  const prefix = extractRelayBasePath(url.pathname);
  url.pathname = prefix ? `${prefix}/` : "/";
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function deriveWsBaseUrl(httpBaseUrl: string): string {
  const url = new URL(normalizeHttpBaseUrl(httpBaseUrl));
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

function classifyHostedHttpsCompatibility(
  httpBaseUrl: string,
  fallback: AdvertisedEndpointHostedHttpsCompatibility = "unknown",
): AdvertisedEndpointHostedHttpsCompatibility {
  const url = new URL(normalizeHttpBaseUrl(httpBaseUrl));
  if (url.protocol === "http:") {
    return "mixed-content-blocked";
  }
  return fallback === "mixed-content-blocked" ? "unknown" : fallback;
}

export function createAdvertisedEndpoint(input: CreateAdvertisedEndpointInput): AdvertisedEndpoint {
  const httpBaseUrl = normalizeHttpBaseUrl(input.httpBaseUrl);
  return {
    id: input.id,
    label: input.label,
    provider: input.provider,
    httpBaseUrl,
    wsBaseUrl: deriveWsBaseUrl(httpBaseUrl),
    reachability: input.reachability,
    compatibility: {
      hostedHttpsApp:
        input.hostedHttpsCompatibility ?? classifyHostedHttpsCompatibility(httpBaseUrl),
      desktopApp: "compatible",
    },
    source: input.source,
    status: input.status ?? "available",
    ...(input.isDefault === undefined ? {} : { isDefault: input.isDefault }),
    ...(input.description === undefined ? {} : { description: input.description }),
  };
}
