import * as DpopProof from "@t3tools/client-runtime/dpop";
import { DpopPublicJwk } from "@t3tools/shared/dpopCommon";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Signature from "effect/crypto/Signature";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";

import { m } from "../i18n/messages";

// Existing direct sessions are bound to the key at this original IndexedDB location.
const DATABASE_NAME = "t3code:cloud-auth";
const KEY_STORE = "keys";
const KEY_ID = "relay-dpop-proof-key";
const decodePublicJwk = Schema.decodeUnknownSync(DpopPublicJwk);

interface BrowserKey {
  readonly privateKey: CryptoKey;
  readonly publicJwk: DpopPublicJwk;
}

function readOrInsertKey(database: IDBDatabase, candidate?: BrowserKey) {
  return new Promise<BrowserKey | undefined>((resolve, reject) => {
    const transaction = database.transaction(KEY_STORE, candidate ? "readwrite" : "readonly");
    const store = transaction.objectStore(KEY_STORE);
    const request = store.get(KEY_ID);
    request.addEventListener("success", () => {
      // Another tab may have saved its key while this one was generating a candidate.
      if (request.result === undefined && candidate) store.add(candidate, KEY_ID);
    });
    transaction.addEventListener("abort", () => reject(transaction.error));
    transaction.addEventListener("complete", () => resolve(request.result));
  });
}

async function loadOrCreateBrowserKey() {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.addEventListener("upgradeneeded", () => request.result.createObjectStore(KEY_STORE));
    request.addEventListener("error", () => reject(request.error));
    request.addEventListener("success", () => resolve(request.result));
  });
  try {
    const stored = await readOrInsertKey(database);
    if (stored) return stored;
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
      "sign",
      "verify",
    ]);
    const candidate = {
      privateKey: pair.privateKey,
      publicJwk: decodePublicJwk(await crypto.subtle.exportKey("jwk", pair.publicKey)),
    };
    return (await readOrInsertKey(database, candidate)) ?? candidate;
  } finally {
    database.close();
  }
}

const loadOrCreateKey = Effect.gen(function* () {
  const signature = yield* Signature.Signature;
  const key = yield* Effect.tryPromise({
    try: loadOrCreateBrowserKey,
    catch: (cause) => new DpopProof.DpopKeyLoadError({ keyStore: "indexed-db", cause }),
  });
  const privateKey = yield* Signature.privateKeyFromCryptoKey(Signature.ecdsaP256, key.privateKey);
  return {
    publicJwk: key.publicJwk,
    sign: (input) =>
      signature.sign(privateKey, input).pipe(
        Effect.mapError(
          (cause) =>
            new DpopProof.DpopProofError({
              message: m(msg("Could not sign DPoP proof.")),
              cause,
            }),
        ),
      ),
  } satisfies DpopProof.DpopProofKey;
});

export const layer = DpopProof.layerSigner({ keyStore: "indexed-db", loadOrCreateKey }).pipe(
  Layer.provideMerge(Layer.mergeAll(Digest.layerWebCrypto, Signature.layerWebCrypto)),
  Layer.provideMerge(SecureRandom.layerWebCrypto),
);
