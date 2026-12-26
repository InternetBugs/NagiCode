import * as NodeZlib from "node:zlib";
import {
  DEFAULT_COMPANION_TEAM,
  DEFAULT_SERVER_SETTINGS,
  IROHA_COMPANION_ID,
  ServerSettingsError,
  companionRole,
  type CompanionCharacter,
  type CompanionTeam,
  type CompanionTeamCommand,
} from "@t3tools/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as CharacterBundle from "./CharacterBundle.ts";
import * as Memory from "./Memory.ts";
import * as Portraits from "./Portraits.ts";

const PNG_4X4 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAD0lEQVR4nGNgqKtHIOI4AJNzD9EJ/0k7AAAAAElFTkSuQmCC",
  "base64",
);
const PNG_3X3 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAADUlEQVR4nGNgQAX/GQABAAEAo9x2fAAAAABJRU5ErkJggg==",
  "base64",
);
const FAKE_MP4 = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from("ftypisom"),
  Buffer.from("0000moov0000vide0000000000000000"),
]);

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

function makeMemoryLayer(initialTeam: CompanionTeam = DEFAULT_COMPANION_TEAM) {
  let teamState = initialTeam;
  return Layer.succeed(Memory.Memory, {
    team: (command: CompanionTeamCommand) =>
      Effect.sync(() => {
        if (command.type === "read") return teamState;
        if (command.type === "role" && command.revision === teamState.revision) {
          teamState = {
            ...teamState,
            revision: teamState.revision + 1,
            roles: [...teamState.roles.filter((role) => role.id !== command.role.id), command.role],
          };
          return teamState;
        }
        return undefined;
      }),
  } as unknown as Memory.Memory["Service"]);
}

function makeTestLayer(options: {
  readonly stateDir: string;
  readonly settingsLayer?: Layer.Layer<ServerSettings.ServerSettingsService, ServerSettingsError>;
  readonly initialTeam?: CompanionTeam;
}) {
  const baseDeps = Layer.mergeAll(
    ServerConfig.layerTest(options.stateDir, options.stateDir),
    options.settingsLayer ?? ServerSettings.layerTest(),
    makeMemoryLayer(options.initialTeam),
  );
  const portraitsLayer = Portraits.layer.pipe(Layer.provide(baseDeps));
  const fullDeps = Layer.mergeAll(baseDeps, portraitsLayer);
  return CharacterBundle.layer.pipe(
    Layer.provideMerge(fullDeps),
    Layer.provide(NodeServices.layer),
  );
}

const SAMPLE_PROFILE: CompanionCharacter = {
  name: "Alice",
  address: "Captain",
  personality: "Curious and calm.",
  style: "Concise with nautical metaphors.",
  background: "Maintains an old lighthouse.",
  instructions: "Keep code answers brief.",
  greetings: {
    project: "Ready to chart {project}, Captain.",
    reminder: "Time to rest your eyes.",
  },
};

it.effect(
  "round-trips a custom character with profile, role, still, sprite sheet, and video portraits",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-char-bundle-rt-" });
      const originalId = "11111111-1111-4111-8111-111111111111";

      yield* Effect.gen(function* () {
        const bundles = yield* CharacterBundle.CharacterBundle;
        const portraits = yield* Portraits.Portraits;
        const settingsService = yield* ServerSettings.ServerSettingsService;
        const memory = yield* Memory.Memory;

        yield* settingsService.updateSettings({
          companionLibrary: { type: "create", id: originalId, profile: SAMPLE_PROFILE },
        });
        yield* memory.team({
          type: "role",
          role: {
            id: originalId,
            nickname: "Ali",
            expertise: "Systems & security",
            model: null,
          },
          revision: 0,
        });

        const previewDataUrl = `data:image/png;base64,${PNG_4X4.toString("base64")}`;
        yield* portraits.save(
          {
            companionId: originalId,
            action: "idle",
            contentType: "image/png",
            preview: previewDataUrl,
          },
          PNG_4X4,
        );
        yield* portraits.save(
          {
            companionId: originalId,
            action: "thinking",
            contentType: "image/png",
            sheet: true,
            preview: previewDataUrl,
          },
          PNG_4X4,
        );
        yield* portraits.save(
          {
            companionId: originalId,
            action: "coding",
            contentType: "video/mp4",
            preview: previewDataUrl,
          },
          FAKE_MP4,
        );

        // Switch away to built-in so we also confirm inactive custom characters export cleanly.
        yield* settingsService.updateSettings({
          companionLibrary: { type: "select", id: IROHA_COMPANION_ID },
        });

        const exported = yield* bundles.exportCharacter(originalId);
        assert.isAbove(exported.length, 0);

        const imported = yield* bundles.importCharacter(exported);
        assert.notStrictEqual(imported.id, originalId);
        assert.strictEqual(imported.name, "Alice");
        assert.strictEqual(imported.portraitCount, 3);

        const nextSettings = yield* settingsService.getSettings;
        assert.strictEqual(nextSettings.companionLibrary?.activeId, imported.id);
        assert.strictEqual(nextSettings.companion?.name, "Alice");
        assert.strictEqual(nextSettings.companion?.address, "Captain");
        assert.deepStrictEqual(nextSettings.companion?.greetings, SAMPLE_PROFILE.greetings);
        // Original character stays intact in inactive library.
        assert.isTrue(
          nextSettings.companionLibrary?.inactive.some((entry) => entry.id === originalId),
        );

        const importedIdle = yield* portraits.read(imported.id, "idle");
        assert.strictEqual(importedIdle.metadata.contentType, "image/png");
        assert.strictEqual(importedIdle.metadata.preview, previewDataUrl);
        assert.deepStrictEqual(Buffer.from(importedIdle.bytes), PNG_4X4);

        const importedThinking = yield* portraits.read(imported.id, "thinking");
        assert.strictEqual(importedThinking.metadata.sheet, true);
        assert.deepStrictEqual(Buffer.from(importedThinking.bytes), PNG_4X4);

        const importedCoding = yield* portraits.read(imported.id, "coding");
        assert.strictEqual(importedCoding.metadata.contentType, "video/mp4");
        assert.strictEqual(importedCoding.metadata.preview, previewDataUrl);
        assert.deepStrictEqual(Buffer.from(importedCoding.bytes), FAKE_MP4);

        const team = yield* memory.team({ type: "read" });
        assert.isDefined(team);
        const importedRole = companionRole(team!, imported.id);
        assert.strictEqual(importedRole.nickname, "Ali");
        assert.strictEqual(importedRole.expertise, "Systems & security");
      }).pipe(Effect.provide(makeTestLayer({ stateDir })));
    }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("exports profile-only custom characters and imports macOS-wrapped bundles", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-char-bundle-wrap-" });
    const legacyId = "legacy";

    yield* Effect.gen(function* () {
      const bundles = yield* CharacterBundle.CharacterBundle;
      const portraits = yield* Portraits.Portraits;

      const exported = yield* bundles.exportCharacter(legacyId);
      const importedFromExport = yield* bundles.importCharacter(exported);
      assert.strictEqual(importedFromExport.name, "Nova");
      assert.strictEqual(importedFromExport.portraitCount, 0);

      // Simulate a user unzipping and re-zipping in macOS Finder with a top-level folder and __MACOSX junk.
      const wrappedZip = buildStoredZip([
        { name: "nova-pack/", data: Buffer.alloc(0) },
        { name: "__MACOSX/nova-pack/._character.json", data: Buffer.from("appledouble") },
        { name: "nova-pack/.DS_Store", data: Buffer.from("dsstore") },
        {
          name: "nova-pack/character.json",
          data: Buffer.from(
            JSON.stringify({
              schemaVersion: 1,
              profile: {
                name: "Nova",
                address: "",
                personality: "Gentle",
                style: "Quiet",
                background: "Star gazer",
                instructions: "",
              },
              portraits: {
                idle: {
                  file: "portraits/idle.png",
                  contentType: "image/png",
                },
              },
            }),
            "utf8",
          ),
        },
        { name: "nova-pack/portraits/", data: Buffer.alloc(0) },
        { name: "nova-pack/portraits/idle.png", data: PNG_4X4 },
      ]);

      const importedWrapped = yield* bundles.importCharacter(wrappedZip);
      assert.strictEqual(importedWrapped.name, "Nova");
      assert.strictEqual(importedWrapped.portraitCount, 1);
      const idle = yield* portraits.read(importedWrapped.id, "idle");
      assert.strictEqual(
        idle.metadata.preview,
        `data:image/png;base64,${PNG_4X4.toString("base64")}`,
      );
    }).pipe(
      Effect.provide(
        makeTestLayer({
          stateDir,
          settingsLayer: ServerSettings.layerTest({
            companion: {
              ...DEFAULT_SERVER_SETTINGS.companion!,
              name: "Nova",
              address: "",
              personality: "Gentle",
              style: "Quiet",
              background: "Star gazer",
              instructions: "",
            },
          }),
        }),
      ),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("rejects built-in exports, path traversal, forged media, and invalid sprite sheets", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-char-bundle-sec-" });

    yield* Effect.gen(function* () {
      const bundles = yield* CharacterBundle.CharacterBundle;

      const builtInErr = yield* bundles.exportCharacter(IROHA_COMPANION_ID).pipe(Effect.flip);
      assert.strictEqual(builtInErr._tag, "CompanionCharacterBundleInvalidError");

      const missingErr = yield* bundles
        .exportCharacter("22222222-2222-4222-8222-222222222222")
        .pipe(Effect.flip);
      assert.strictEqual(missingErr._tag, "CompanionCharacterNotFoundError");

      const traversalZip = buildStoredZip([
        { name: "../character.json", data: Buffer.from("{}", "utf8") },
      ]);
      const traversalErr = yield* bundles.importCharacter(traversalZip).pipe(Effect.flip);
      assert.strictEqual(traversalErr._tag, "CompanionCharacterBundleInvalidError");

      const fakeMediaZip = buildStoredZip([
        {
          name: "character.json",
          data: Buffer.from(
            JSON.stringify({
              schemaVersion: 1,
              profile: SAMPLE_PROFILE,
              portraits: {
                idle: { file: "portraits/idle.png", contentType: "image/png" },
              },
            }),
            "utf8",
          ),
        },
        { name: "portraits/idle.png", data: Buffer.from("not-a-real-png") },
      ]);
      const fakeMediaErr = yield* bundles.importCharacter(fakeMediaZip).pipe(Effect.flip);
      assert.strictEqual(fakeMediaErr._tag, "CompanionCharacterBundleInvalidError");

      const oddSheetZip = buildStoredZip([
        {
          name: "character.json",
          data: Buffer.from(
            JSON.stringify({
              schemaVersion: 1,
              profile: SAMPLE_PROFILE,
              portraits: {
                idle: { file: "portraits/idle.png", contentType: "image/png", sheet: true },
              },
            }),
            "utf8",
          ),
        },
        { name: "portraits/idle.png", data: PNG_3X3 },
      ]);
      const oddSheetErr = yield* bundles.importCharacter(oddSheetZip).pipe(Effect.flip);
      assert.strictEqual(oddSheetErr._tag, "CompanionCharacterBundleInvalidError");

      const unknownActionZip = buildStoredZip([
        {
          name: "character.json",
          data: Buffer.from(
            JSON.stringify({
              schemaVersion: 1,
              profile: SAMPLE_PROFILE,
              portraits: {
                dancing: { file: "portraits/idle.png", contentType: "image/png" },
              },
            }),
            "utf8",
          ),
        },
        { name: "portraits/idle.png", data: PNG_4X4 },
      ]);
      const unknownActionErr = yield* bundles.importCharacter(unknownActionZip).pipe(Effect.flip);
      assert.strictEqual(unknownActionErr._tag, "CompanionCharacterBundleInvalidError");
    }).pipe(Effect.provide(makeTestLayer({ stateDir })));
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("cleans up written portraits if saving settings fails during import", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const stateDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-char-bundle-rollback-" });

    const failingSettingsLayer = Layer.effect(
      ServerSettings.ServerSettingsService,
      Effect.gen(function* () {
        const base = yield* ServerSettings.ServerSettingsService;
        return {
          ...base,
          updateSettings: () =>
            Effect.fail(
              new ServerSettingsError({
                settingsPath: "test-settings.json",
                operation: "write-file",
              }),
            ),
        };
      }),
    ).pipe(Layer.provide(ServerSettings.layerTest()));

    yield* Effect.gen(function* () {
      const bundles = yield* CharacterBundle.CharacterBundle;
      const portraits = yield* Portraits.Portraits;

      const validZip = buildStoredZip([
        {
          name: "character.json",
          data: Buffer.from(
            JSON.stringify({
              schemaVersion: 1,
              profile: SAMPLE_PROFILE,
              portraits: {
                idle: { file: "portraits/idle.png", contentType: "image/png" },
              },
            }),
            "utf8",
          ),
        },
        { name: "portraits/idle.png", data: PNG_4X4 },
      ]);

      const err = yield* bundles.importCharacter(validZip).pipe(Effect.flip);
      assert.strictEqual(err._tag, "CompanionCharacterBundleStorageError");
      const remaining = yield* portraits.list();
      assert.strictEqual(remaining.portraits.length, 0);
    }).pipe(Effect.provide(makeTestLayer({ stateDir, settingsLayer: failingSettingsLayer })));
  }).pipe(Effect.provide(NodeServices.layer)),
);
