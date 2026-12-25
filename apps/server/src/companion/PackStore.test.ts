import * as NodeZlib from "node:zlib";
import { COMPANION_PORTRAIT_ACTIONS } from "@t3tools/contracts";
import {
  COMPANION_PACK_DEFAULT_BASE_URL,
  findCompanionPackSpec,
} from "@t3tools/shared/companionPacks";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as ServerConfig from "../config.ts";
import * as PackStore from "./PackStore.ts";

function buildStoredZip(
  entries: ReadonlyArray<{ readonly name: string; readonly data: Uint8Array }>,
): Uint8Array {
  const localParts: Array<Uint8Array> = [];
  const centralParts: Array<Uint8Array> = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, "utf8");
    const data = entry.data;
    const crc = NodeZlib.crc32(data) >>> 0;

    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(local, 30);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBytes.copy(central, 46);

    localParts.push(local, data);
    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, chunk) => sum + chunk.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function fakeMp4(tag: string): Uint8Array {
  return Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from("ftypisom"),
    Buffer.from(tag),
  ]);
}

function buildValidHarePackZip(): Uint8Array {
  const spec = findCompanionPackSpec("hare", "standard")!;
  const files = Array.from(new Set(Object.values(spec.actions)));
  return buildStoredZip([
    {
      name: "pack.json",
      data: Buffer.from(
        JSON.stringify({
          schemaVersion: 1,
          companionId: "hare",
          tier: "standard",
          version: "1",
          actions: spec.actions,
        }),
        "utf8",
      ),
    },
    ...files.map((fileName) => ({ name: fileName, data: fakeMp4(fileName) })),
  ]);
}

function makeTestLayer(
  stateDir: string,
  handler: (url: string) => Response = () => new Response("not found", { status: 404 }),
) {
  const httpLayer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, handler(request.url))),
    ),
  );
  return PackStore.layer.pipe(
    Layer.provide(Layer.mergeAll(ServerConfig.layerTest(stateDir, stateDir), httpLayer)),
    Layer.provide(NodeServices.layer),
  );
}

it.effect(
  "lists bundled and downloadable packs, imports valid zip, serves files, and deletes cleanly",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-pack-store-" });

      yield* Effect.gen(function* () {
        const store = yield* PackStore.PackStore;
        const initial = yield* store.list();

        const irohaStd = initial.packs.find(
          (p) => p.companionId === "iroha" && p.tier === "standard",
        );
        const hareStd = initial.packs.find(
          (p) => p.companionId === "hare" && p.tier === "standard",
        );
        assert.strictEqual(irohaStd?.status, "bundled");
        assert.strictEqual(hareStd?.status, "not_installed");
        assert.strictEqual(initial.totalInstalledBytes, 0);
        assert.strictEqual(initial.effectiveBaseUrl, COMPANION_PACK_DEFAULT_BASE_URL);

        const imported = yield* store.importZip(buildValidHarePackZip());
        assert.strictEqual(imported.status, "installed");
        assert.strictEqual(imported.companionId, "hare");
        assert.strictEqual(imported.tier, "standard");

        const afterImport = yield* store.list();
        const installedHare = afterImport.packs.find(
          (p) => p.companionId === "hare" && p.tier === "standard",
        );
        assert.strictEqual(installedHare?.status, "installed");
        assert.isAbove(afterImport.totalInstalledBytes, 0);

        const idleBytes = yield* store.readFile("hare", "standard", "idle.mp4");
        assert.deepStrictEqual(idleBytes, fakeMp4("idle.mp4"));

        const afterDelete = yield* store.remove("hare", "standard");
        const removedHare = afterDelete.packs.find(
          (p) => p.companionId === "hare" && p.tier === "standard",
        );
        assert.strictEqual(removedHare?.status, "not_installed");
        assert.strictEqual(afterDelete.totalInstalledBytes, 0);
      }).pipe(Effect.provide(makeTestLayer(stateDir)));
    }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("rejects unsafe archive paths, non-MP4 payloads, and invalid source URLs", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-pack-store-sec-" });

    yield* Effect.gen(function* () {
      const store = yield* PackStore.PackStore;

      const traversalZip = buildStoredZip([{ name: "../evil.mp4", data: fakeMp4("evil") }]);
      const traversalErr = yield* store.importZip(traversalZip).pipe(Effect.flip);
      assert.strictEqual(traversalErr._tag, "CompanionPackInvalidError");

      const badMediaActions = Object.fromEntries(
        COMPANION_PORTRAIT_ACTIONS.map((action) => [action, "idle.mp4"]),
      );
      const badMediaZip = buildStoredZip([
        {
          name: "pack.json",
          data: Buffer.from(
            JSON.stringify({
              schemaVersion: 1,
              companionId: "hare",
              tier: "standard",
              version: "1",
              actions: badMediaActions,
            }),
            "utf8",
          ),
        },
        { name: "idle.mp4", data: Buffer.from("not-an-mp4-payload") },
      ]);
      const mediaErr = yield* store.importZip(badMediaZip).pipe(Effect.flip);
      assert.strictEqual(mediaErr._tag, "CompanionPackInvalidError");
      if (mediaErr._tag === "CompanionPackInvalidError") {
        assert.strictEqual(mediaErr.reason, "invalid_media");
      }

      const badSourceErr = yield* store.updateSource("file:///tmp/packs").pipe(Effect.flip);
      assert.strictEqual(badSourceErr._tag, "CompanionPackInvalidError");

      const updated = yield* store.updateSource("https://mirror.example.com/nagicode/");
      assert.strictEqual(updated.customBaseUrl, "https://mirror.example.com/nagicode");
      assert.strictEqual(updated.effectiveBaseUrl, "https://mirror.example.com/nagicode");

      const reset = yield* store.updateSource(null);
      assert.strictEqual(reset.customBaseUrl, null);
      assert.strictEqual(reset.effectiveBaseUrl, COMPANION_PACK_DEFAULT_BASE_URL);
    }).pipe(Effect.provide(makeTestLayer(stateDir)));
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("records checksum mismatch error when remote download fails SHA-256 verification", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-pack-store-dl-" });
    const fakeZip = buildValidHarePackZip();

    yield* Effect.gen(function* () {
      const store = yield* PackStore.PackStore;
      yield* store.install("hare", "standard");
      yield* store.drain();
      const catalog = yield* store.list();
      const entry = catalog.packs.find((p) => p.companionId === "hare" && p.tier === "standard");
      assert.strictEqual(entry?.status, "error");
      assert.strictEqual(entry?.error, "checksum_mismatch");
    }).pipe(
      Effect.provide(
        makeTestLayer(
          stateDir,
          () =>
            new Response(new Uint8Array(fakeZip), {
              status: 200,
              headers: { "content-type": "application/octet-stream" },
            }),
        ),
      ),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);
