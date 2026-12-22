import { describe, expect, it } from "vite-plus/test";
import {
  extractRelayBasePath,
  joinEndpointPath,
  normalizeHttpBaseUrl,
} from "./advertisedEndpoint.ts";
import { resolveRemotePairingTarget } from "./remote.ts";
import {
  buildRelayPublicUrl,
  buildRelayTunnelUrl,
  decodeTunnelBinaryFrame,
  decryptVaultBlob,
  decryptVaultBytes,
  deriveRouteId,
  deriveVaultCredentials,
  deriveVaultEncryptionKey,
  encodeTunnelBinaryFrame,
  encryptVaultBlob,
  encryptVaultBytes,
  generateRandomSecret,
  normalizeSelfRelayUrl,
  SELF_RELAY_BINARY_TAG,
  verifyRoutePreimage,
  verifyVaultPreimage,
} from "./selfRelay.ts";

describe("selfRelay crypto and routing", () => {
  it("derives and verifies paseo-style route preimages", async () => {
    const secret = generateRandomSecret(32);
    const routeId = await deriveRouteId(secret);
    expect(routeId).toMatch(/^rt-[a-z2-7]{26}$/);
    expect(await verifyRoutePreimage(routeId, secret)).toBe(true);
    expect(await verifyRoutePreimage(routeId, generateRandomSecret(32))).toBe(false);
    expect(await verifyRoutePreimage("rt-invalid!", secret)).toBe(false);
  });

  it("derives zero-knowledge vault credentials and round-trips AES-256-GCM payloads", async () => {
    const syncKey = generateRandomSecret(32);
    const { vaultId, authPreimage } = await deriveVaultCredentials(syncKey);
    expect(vaultId).toMatch(/^vt-[a-z2-7]{26}$/);
    expect(await verifyVaultPreimage(vaultId, authPreimage)).toBe(true);
    expect(await verifyVaultPreimage(vaultId, "wrong-preimage-value-123456")).toBe(false);

    const encKey = await deriveVaultEncryptionKey(syncKey);
    const wrongKey = await deriveVaultEncryptionKey(generateRandomSecret(32));
    const plaintext = new TextEncoder().encode("伊吕波的秘密日记");

    const { iv, ciphertext } = await encryptVaultBytes(encKey, plaintext);
    expect(new TextDecoder().decode(ciphertext)).not.toContain("伊吕波");
    const decrypted = await decryptVaultBytes(encKey, iv, ciphertext);
    expect(new TextDecoder().decode(decrypted)).toBe("伊吕波的秘密日记");
    await expect(decryptVaultBytes(wrongKey, iv, ciphertext)).rejects.toThrow();

    const packed = await encryptVaultBlob(encKey, plaintext);
    const unpacked = await decryptVaultBlob(encKey, packed);
    expect(new TextDecoder().decode(unpacked)).toBe("伊吕波的秘密日记");
  });

  it("encodes and decodes multiplexed binary tunnel frames", () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    const frame = encodeTunnelBinaryFrame(SELF_RELAY_BINARY_TAG.HttpResponseChunk, 42, payload);
    const decoded = decodeTunnelBinaryFrame(frame);
    expect(decoded).not.toBeNull();
    expect(decoded?.tag).toBe(SELF_RELAY_BINARY_TAG.HttpResponseChunk);
    expect(decoded?.streamId).toBe(42);
    expect(Array.from(decoded?.payload ?? [])).toEqual([1, 2, 3, 4, 5]);
  });

  it("preserves /r/rt-... relay path prefixes while still stripping non-relay paths", async () => {
    const routeId = await deriveRouteId("my-host-secret-1234567890");
    const publicPathUrl = buildRelayPublicUrl({
      relayUrl: "https://relay.example.com",
      routeId,
      useSubdomain: false,
    });
    expect(publicPathUrl).toBe(`https://relay.example.com/r/${routeId}/`);
    expect(
      buildRelayPublicUrl({
        relayUrl: "https://relay.example.com",
        routeId,
        useSubdomain: true,
      }),
    ).toBe(`https://${routeId}.relay.example.com/`);
    expect(buildRelayTunnelUrl("https://relay.example.com", routeId)).toBe(
      `wss://relay.example.com/relay/tunnel?routeId=${routeId}&v=1`,
    );
    expect(normalizeSelfRelayUrl("relay.example.com/some/path")).toBe("https://relay.example.com");

    expect(extractRelayBasePath(`/r/${routeId}/api/companion/portraits`)).toBe(`/r/${routeId}`);
    expect(normalizeHttpBaseUrl(`https://relay.example.com/r/${routeId}/pair?token=abc`)).toBe(
      `https://relay.example.com/r/${routeId}/`,
    );
    expect(normalizeHttpBaseUrl("https://host.example.com/pair?token=abc")).toBe(
      "https://host.example.com/",
    );
    expect(joinEndpointPath(publicPathUrl, "/api/companion/portraits")).toBe(
      `https://relay.example.com/r/${routeId}/api/companion/portraits`,
    );

    const paired = resolveRemotePairingTarget({
      pairingUrl: `https://relay.example.com/pair?host=${encodeURIComponent(publicPathUrl)}#token=CODE1234`,
    });
    expect(paired.httpBaseUrl).toBe(`https://relay.example.com/r/${routeId}/`);
    expect(paired.wsBaseUrl).toBe(`wss://relay.example.com/r/${routeId}/`);
    expect(paired.credential).toBe("CODE1234");
  });
});
