import { describe, expect, it } from "vite-plus/test";

import {
  createAdvertisedEndpoint,
  isSelfRelayEndpointUrl,
  type CreateAdvertisedEndpointInput,
} from "./advertisedEndpoint.ts";

describe("createAdvertisedEndpoint", () => {
  const input = {
    id: "e1",
    label: "Local",
    provider: { id: "desktop-core", label: "Desktop", kind: "core", isAddon: false },
    reachability: "loopback",
    source: "desktop-core",
  } satisfies Omit<CreateAdvertisedEndpointInput, "httpBaseUrl">;

  it("marks plain-http endpoints as mixed-content blocked for hosted apps", () => {
    const endpoint = createAdvertisedEndpoint({
      ...input,
      httpBaseUrl: "http://192.168.1.10:8317",
    });
    expect(endpoint.compatibility.hostedHttpsApp).toBe("mixed-content-blocked");
    expect(endpoint.compatibility.desktopApp).toBe("compatible");
    expect(endpoint.wsBaseUrl).toBe("ws://192.168.1.10:8317/");
  });
});

describe("isSelfRelayEndpointUrl", () => {
  it("recognizes path-prefix and subdomain self-hosted relay endpoints", () => {
    expect(isSelfRelayEndpointUrl("https://relay.example.com/r/rt-abcdefghijklmnop/")).toBe(true);
    expect(isSelfRelayEndpointUrl("https://rt-abcdefghijklmnop.relay.example.com/")).toBe(true);
    expect(isSelfRelayEndpointUrl("http://127.0.0.1:8787/r/rt-abcdefghijklmnop/")).toBe(true);
  });

  it("ignores direct loopback, LAN, Tailscale, and public URLs", () => {
    expect(isSelfRelayEndpointUrl("http://192.168.1.10:3773/")).toBe(false);
    expect(isSelfRelayEndpointUrl("http://127.0.0.1:3773/")).toBe(false);
    expect(isSelfRelayEndpointUrl("https://desk.tail1234.ts.net/")).toBe(false);
    expect(isSelfRelayEndpointUrl("https://desk.example.com/")).toBe(false);
    expect(isSelfRelayEndpointUrl("not a url")).toBe(false);
  });
});
