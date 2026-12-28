import { RELAY_ROUTE_ID_PATTERN } from "./advertisedEndpoint.ts";

const BASE32_LOWER = "abcdefghijklmnopqrstuvwxyz234567";
const ROUTE_AUTH_PREFIX = "Bearer preimage.v1.";
const VAULT_AUTH_PREFIX = "Bearer vault.v1.";
const ROUTE_DOMAIN_PREFIX = "nagicode-relay-route-v1:";
const VAULT_AUTH_DOMAIN_PREFIX = "nagicode-vault-auth-v1:";
const VAULT_ID_DOMAIN_PREFIX = "nagicode-vault-id-v1:";
const VAULT_HKDF_SALT = new TextEncoder().encode("nagicode-vault-enc-v1");
const VAULT_HKDF_INFO = new TextEncoder().encode("aes-256-gcm");
const AES_GCM_IV_BYTES = 12;

export const SELF_RELAY_VAULT_ID_PATTERN = /^vt-[a-z2-7]{16,64}$/;
export const SELF_RELAY_BLOB_ID_PATTERN = /^[a-f0-9]{64}$/;
export const SELF_RELAY_TUNNEL_PATH = "/relay/tunnel";
export const SELF_RELAY_TOKEN_HEADER = "x-relay-token";

export const SELF_RELAY_BINARY_TAG = {
  HttpRequestChunk: 0x01,
  HttpResponseChunk: 0x02,
  WsTextFrame: 0x03,
  WsBinaryFrame: 0x04,
} as const;
export type SelfRelayBinaryTag = (typeof SELF_RELAY_BINARY_TAG)[keyof typeof SELF_RELAY_BINARY_TAG];

export type SelfRelayVaultKind = "profiles" | "journal" | "portraitsManifest";

export type SelfRelayTunnelControlMessage =
  | {
      readonly type: "http_req_start";
      readonly id: number;
      readonly method: string;
      readonly path: string;
      readonly headers: ReadonlyArray<readonly [string, string]>;
    }
  | { readonly type: "http_req_end"; readonly id: number }
  | { readonly type: "http_req_abort"; readonly id: number }
  | {
      readonly type: "http_res_start";
      readonly id: number;
      readonly status: number;
      readonly headers: ReadonlyArray<readonly [string, string]>;
    }
  | { readonly type: "http_res_end"; readonly id: number }
  | {
      readonly type: "http_res_error";
      readonly id: number;
      readonly status: number;
      readonly message: string;
    }
  | {
      readonly type: "ws_open";
      readonly id: number;
      readonly path: string;
      readonly headers: ReadonlyArray<readonly [string, string]>;
      readonly protocols?: ReadonlyArray<string>;
    }
  | { readonly type: "ws_opened"; readonly id: number; readonly protocol?: string }
  | {
      readonly type: "ws_close";
      readonly id: number;
      readonly code?: number;
      readonly reason?: string;
    }
  | { readonly type: "vault_subscribe"; readonly vaultId: string; readonly authPreimage: string }
  | {
      readonly type: "vault_updated";
      readonly vaultId: string;
      readonly kind: SelfRelayVaultKind;
      readonly revision: number;
      readonly sourceHostId: string;
    }
  | { readonly type: "ping"; readonly ts: number }
  | { readonly type: "pong"; readonly ts: number };

export interface EncryptedVaultDocument {
  readonly version: 1;
  readonly revision: number;
  readonly updatedAt: string;
  readonly iv: string;
  readonly ciphertext: string;
}

export interface VaultStateResponse {
  readonly profiles: EncryptedVaultDocument | null;
  readonly journal: EncryptedVaultDocument | null;
  readonly portraitsManifest: EncryptedVaultDocument | null;
}

function toBase32Lower(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_LOWER[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_LOWER[(value << (5 - bits)) & 31]!;
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function constantTimeEqualString(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index++) {
    diff |= a[index]! ^ b[index]!;
  }
  return diff === 0;
}

export function generateRandomSecret(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function sha256(text: string): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

/** Paseo-style cryptographic route id derived from a secret preimage (`rt-<base32>`). */
export async function deriveRouteId(secret: string): Promise<string> {
  const digest = await sha256(`${ROUTE_DOMAIN_PREFIX}${secret}`);
  return `rt-${toBase32Lower(digest).slice(0, 26)}`;
}

export async function verifyRoutePreimage(routeId: string, secret: string): Promise<boolean> {
  if (!RELAY_ROUTE_ID_PATTERN.test(routeId) || !secret) return false;
  const expected = await deriveRouteId(secret);
  return constantTimeEqualString(routeId, expected);
}

export function formatRouteAuthorizationHeader(secret: string): string {
  return `${ROUTE_AUTH_PREFIX}${secret}`;
}

export function parseRouteAuthorizationHeader(header: string | undefined): string | null {
  if (!header || !header.startsWith(ROUTE_AUTH_PREFIX)) return null;
  const secret = header.slice(ROUTE_AUTH_PREFIX.length).trim();
  return secret.length >= 16 ? secret : null;
}

/** Derives the preimage sent to the relay; the relay never learns `syncKey` or the encryption key. */
async function deriveVaultAuthPreimage(syncKey: string): Promise<string> {
  return bytesToBase64Url(await sha256(`${VAULT_AUTH_DOMAIN_PREFIX}${syncKey}`));
}

async function deriveVaultIdFromPreimage(authPreimage: string): Promise<string> {
  const digest = await sha256(`${VAULT_ID_DOMAIN_PREFIX}${authPreimage}`);
  return `vt-${toBase32Lower(digest).slice(0, 26)}`;
}

export async function deriveVaultCredentials(syncKey: string): Promise<{
  readonly vaultId: string;
  readonly authPreimage: string;
}> {
  const authPreimage = await deriveVaultAuthPreimage(syncKey);
  const vaultId = await deriveVaultIdFromPreimage(authPreimage);
  return { vaultId, authPreimage };
}

export async function verifyVaultPreimage(vaultId: string, authPreimage: string): Promise<boolean> {
  if (!SELF_RELAY_VAULT_ID_PATTERN.test(vaultId) || !authPreimage) return false;
  const expected = await deriveVaultIdFromPreimage(authPreimage);
  return constantTimeEqualString(vaultId, expected);
}

export function formatVaultAuthorizationHeader(authPreimage: string): string {
  return `${VAULT_AUTH_PREFIX}${authPreimage}`;
}

export function parseVaultAuthorizationHeader(header: string | undefined): string | null {
  if (!header || !header.startsWith(VAULT_AUTH_PREFIX)) return null;
  const preimage = header.slice(VAULT_AUTH_PREFIX.length).trim();
  return preimage.length >= 16 ? preimage : null;
}

type CryptoKey = Awaited<ReturnType<typeof globalThis.crypto.subtle.deriveKey>>;

export async function deriveVaultEncryptionKey(syncKey: string): Promise<CryptoKey> {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(syncKey),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: VAULT_HKDF_SALT,
      info: VAULT_HKDF_INFO,
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptVaultBytes(
  key: CryptoKey,
  plaintext: Uint8Array,
): Promise<{ readonly iv: string; readonly ciphertext: Uint8Array }> {
  const iv = new Uint8Array(AES_GCM_IV_BYTES);
  globalThis.crypto.getRandomValues(iv);
  const buffer = new Uint8Array(plaintext);
  const encrypted = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, buffer);
  return { iv: bytesToBase64Url(iv), ciphertext: new Uint8Array(encrypted) };
}

export async function decryptVaultBytes(
  key: CryptoKey,
  ivBase64Url: string,
  ciphertext: Uint8Array,
): Promise<Uint8Array> {
  const iv = new Uint8Array(base64UrlToBytes(ivBase64Url));
  const data = new Uint8Array(ciphertext);
  const decrypted = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return new Uint8Array(decrypted);
}

/** Packs binary blob as `[12-byte IV][ciphertext+tag]` so portrait blobs stream raw over HTTP. */
export async function encryptVaultBlob(key: CryptoKey, plaintext: Uint8Array): Promise<Uint8Array> {
  const iv = new Uint8Array(AES_GCM_IV_BYTES);
  globalThis.crypto.getRandomValues(iv);
  const encrypted = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new Uint8Array(plaintext)),
  );
  const out = new Uint8Array(iv.length + encrypted.length);
  out.set(iv, 0);
  out.set(encrypted, iv.length);
  return out;
}

export async function decryptVaultBlob(key: CryptoKey, packed: Uint8Array): Promise<Uint8Array> {
  if (packed.length <= AES_GCM_IV_BYTES) {
    throw new Error("Encrypted vault blob is truncated.");
  }
  const iv = new Uint8Array(packed.subarray(0, AES_GCM_IV_BYTES));
  const data = new Uint8Array(packed.subarray(AES_GCM_IV_BYTES));
  return new Uint8Array(await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data));
}

export function encodeTunnelBinaryFrame(
  tag: SelfRelayBinaryTag,
  streamId: number,
  payload: Uint8Array,
): Uint8Array {
  const frame = new Uint8Array(5 + payload.byteLength);
  frame[0] = tag;
  const view = new DataView(frame.buffer, frame.byteOffset, 5);
  view.setUint32(1, streamId >>> 0, false);
  frame.set(payload, 5);
  return frame;
}

export function decodeTunnelBinaryFrame(frame: Uint8Array): {
  readonly tag: SelfRelayBinaryTag;
  readonly streamId: number;
  readonly payload: Uint8Array;
} | null {
  if (frame.byteLength < 5) return null;
  const tag = frame[0];
  if (
    tag !== SELF_RELAY_BINARY_TAG.HttpRequestChunk &&
    tag !== SELF_RELAY_BINARY_TAG.HttpResponseChunk &&
    tag !== SELF_RELAY_BINARY_TAG.WsTextFrame &&
    tag !== SELF_RELAY_BINARY_TAG.WsBinaryFrame
  ) {
    return null;
  }
  const view = new DataView(frame.buffer, frame.byteOffset, 5);
  const streamId = view.getUint32(1, false);
  return { tag, streamId, payload: frame.subarray(5) };
}

export function normalizeSelfRelayUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withScheme);
    if (url.protocol === "ws:") url.protocol = "http:";
    else if (url.protocol === "wss:") url.protocol = "https:";
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.pathname = "/";
    url.search = "";
    url.hash = "";
    return url.origin;
  } catch {
    return null;
  }
}

export function buildRelayTunnelUrl(relayUrl: string, routeId: string): string {
  const url = new URL(relayUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = SELF_RELAY_TUNNEL_PATH;
  url.search = "";
  url.searchParams.set("routeId", routeId);
  url.searchParams.set("v", "1");
  return url.toString();
}

export function buildRelayPublicUrl(input: {
  readonly relayUrl: string;
  readonly routeId: string;
  readonly useSubdomain?: boolean;
}): string {
  const url = new URL(input.relayUrl);
  if (input.useSubdomain) {
    url.hostname = `${input.routeId}.${url.hostname}`;
    url.pathname = "/";
  } else {
    url.pathname = `/r/${input.routeId}/`;
  }
  url.search = "";
  url.hash = "";
  return url.toString();
}
