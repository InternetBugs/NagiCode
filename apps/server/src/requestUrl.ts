import { extractRelayBasePath } from "@t3tools/shared/advertisedEndpoint";
import * as Option from "effect/Option";
import { HttpServerRequest } from "effect/http";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function isLoopbackHostHeader(host: string | undefined): boolean {
  if (!host) return false;
  try {
    return LOOPBACK_HOSTS.has(new URL(`http://${host}`).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * `HttpServerRequest.toURL` that honors `X-Forwarded-Proto: https`, and for loopback-tunneled
 * self-hosted relay traffic also honors `X-Forwarded-Host` and `/r/rt-...` `X-Forwarded-Prefix`.
 */
export const requestUrl = (request: HttpServerRequest.HttpServerRequest): Option.Option<URL> => {
  const modified =
    request.headers["x-forwarded-proto"] === "https" && request.protocol !== "https"
      ? request.modify({ protocol: "https" })
      : request;
  return Option.map(HttpServerRequest.toURL(modified), (url) => {
    if (!isLoopbackHostHeader(request.headers.host)) return url;
    const forwardedHost = request.headers["x-forwarded-host"]?.split(",", 1)[0]?.trim();
    if (forwardedHost && !/[\s/@\\]/.test(forwardedHost)) {
      try {
        const parsed = new URL(`${url.protocol}//${forwardedHost}`);
        // Setting host alone keeps the tunnel's local port when the public host omits it.
        url.hostname = parsed.hostname;
        url.port = parsed.port;
      } catch {
        // Ignore malformed forwarded host.
      }
    }
    const prefix = extractRelayBasePath(request.headers["x-forwarded-prefix"] ?? "");
    if (prefix && !url.pathname.startsWith(`${prefix}/`) && url.pathname !== prefix) {
      url.pathname = `${prefix}${url.pathname}`;
    }
    return url;
  });
};
