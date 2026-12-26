import { buildPairingAppLink, resolveRemotePairingTarget } from "@t3tools/shared/remote";
import { describe, expect, it } from "vite-plus/test";

import {
  buildPairingUrl,
  changePairingField,
  emptyPairingDraft,
  extractPairingUrlFromQrPayload,
  parsePairingUrl,
  pairingTarget,
  readPairingInput,
} from "@t3tools/client-runtime/pairing";

describe("buildPairingUrl", () => {
  it("uses HTTP for a schemeless IP address", () => {
    expect(buildPairingUrl("192.168.1.100:3773", "pairing-token")).toBe(
      "http://192.168.1.100:3773/#token=pairing-token",
    );
  });

  it("keeps HTTPS as the default for a schemeless hostname", () => {
    expect(buildPairingUrl("remote.example.com", "pairing-token")).toBe(
      "https://remote.example.com/#token=pairing-token",
    );
  });

  it("pairs with the address's own origin when the address carries a query", () => {
    const pairingUrl = buildPairingUrl(
      "https://remote.example.com/?host=https%3A%2F%2Fother.example.com",
      "pairing-token",
    );

    expect(pairingUrl).toBe("https://remote.example.com/#token=pairing-token");
    expect(resolveRemotePairingTarget({ pairingUrl })).toEqual({
      credential: "pairing-token",
      httpBaseUrl: "https://remote.example.com/",
      wsBaseUrl: "wss://remote.example.com/",
    });
  });
});

describe("extractPairingUrlFromQrPayload", () => {
  it("unwraps mobile deep links that carry an encoded pairing url", () => {
    expect(
      extractPairingUrlFromQrPayload(
        "t3code://pair?pairingUrl=https%3A%2F%2Fremote.example.com%2Fpair%23token%3Dpairing-token",
      ),
    ).toBe("https://remote.example.com/pair#token=pairing-token");
  });
});

describe("parsePairingUrl", () => {
  it("keeps the self-hosted relay route through scan, paste and form submission", () => {
    const host = "https://cdn.example.com/r/rt-abcdefghijklmnop";
    const link = host + "/pair#token=pairing-token";
    const wrapped = buildPairingAppLink(link);
    const hosted =
      "https://cdn.example.com/pair?host=" +
      encodeURIComponent(host + "/") +
      "#token=pairing-token";
    for (const value of [link, wrapped, extractPairingUrlFromQrPayload(wrapped), hosted]) {
      const fields = parsePairingUrl(value);
      expect(fields).toEqual({ host, code: "pairing-token" });
      const draft = readPairingInput(value);
      expect(draft).toMatchObject({
        mode: "relay",
        address: "https://cdn.example.com",
        route: "rt-abcdefghijklmnop",
        review: true,
      });
      expect(pairingTarget(draft!)?.pairingUrl).toBe(buildPairingUrl(host, fields.code));
      const pairingUrl = buildPairingUrl(fields.host, fields.code);
      expect(resolveRemotePairingTarget({ pairingUrl })).toEqual({
        credential: "pairing-token",
        httpBaseUrl: host + "/",
        wsBaseUrl: "wss://cdn.example.com/r/rt-abcdefghijklmnop/",
      });
    }
  });

  it("preserves legacy short relay routes during manual pairing", () => {
    const host = "https://relay.exloli.net/r/rt-tjmq";
    const fields = parsePairingUrl(`${host}#token=pairing-token`);

    expect(fields).toEqual({ host, code: "pairing-token" });
    for (const route of ["rt-tjmq", "/r/rt-tjmq/", host]) {
      const draft = changePairingField(
        emptyPairingDraft("https://relay.exloli.net"),
        "route",
        route,
      );
      expect(pairingTarget({ ...draft, code: fields.code })?.pairingUrl).toBe(
        `${host}#token=pairing-token`,
      );
    }
    expect(
      resolveRemotePairingTarget({ pairingUrl: buildPairingUrl(fields.host, fields.code) }),
    ).toEqual({
      credential: "pairing-token",
      httpBaseUrl: `${host}/`,
      wsBaseUrl: "wss://relay.exloli.net/r/rt-tjmq/",
    });
  });

  it("never sends a relay code to the root when the path is incomplete", () => {
    const draft = emptyPairingDraft("https://relay.example.com");
    expect(pairingTarget({ ...draft, code: "secret", route: "rt-ab" })).toBeNull();
    expect(readPairingInput("https://relay.example.com/r/rt-ab/pair#token=secret")).toBeNull();
    const subdomain = readPairingInput("https://rt-abcd.relay.example.com/pair#token=secret");
    expect(pairingTarget(subdomain!)?.pairingUrl).toBe(
      "https://rt-abcd.relay.example.com/#token=secret",
    );
  });

  it("reads hosted pairing links into backend host fields", () => {
    expect(
      parsePairingUrl(
        "https://app.t3.codes/pair?host=https%3A%2F%2Fdesktop.tailnet.ts.net%2F#token=pairing-token",
      ),
    ).toEqual({
      host: "https://desktop.tailnet.ts.net",
      code: "pairing-token",
    });
  });
});
