// oxlint-disable effecttsgo/node-builtin-import -- synchronous UUID generation and CRC-32 hashing for ZIP character bundles
import * as NodeCrypto from "node:crypto";
import * as NodeZlib from "node:zlib";
import {
  activeCompanionId,
  COMPANION_PORTRAIT_ACTIONS,
  CompanionCharacter,
  CompanionPortraitContentType,
  companionRole,
  isBuiltInCompanionId,
  MAX_COMPANION_BUNDLE_BYTES,
  type CompanionCharacterImportResult,
  type CompanionGreetings,
  type CompanionPortraitAction,
  type CompanionPortraitContentType as CompanionPortraitContentTypeValue,
  type ServerSettings as ServerSettingsData,
} from "@t3tools/contracts";
import { fromJsonStringPretty } from "@t3tools/shared/schemaJson";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Yauzl from "yauzl";
import * as ServerSettings from "../serverSettings.ts";
import * as Memory from "./Memory.ts";
import { MAX_PORTRAIT_POSTER_BYTES, validatePortraitBytes } from "./portraitImport.ts";
import * as Portraits from "./Portraits.ts";

const MAX_RAW_ZIP_ENTRIES = 64;
const MAX_BUNDLE_FILES = 32;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_PREVIEW_DATA_URL_LENGTH = 2_000_000;
const AUTO_PREVIEW_IMAGE_MAX_BYTES = 1_000_000;
const PORTRAIT_ENTRY_PATTERN = /^portraits\/[a-z0-9_.-]{1,64}\.(?:png|jpe?g|gif|webp|mp4|webm)$/;
const PREVIEW_DATA_URL_PATTERN =
  /^data:(image\/(?:gif|jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;
const ACTION_SET: ReadonlySet<string> = new Set(COMPANION_PORTRAIT_ACTIONS);
const GREETING_KEYS: ReadonlyArray<keyof CompanionGreetings> = [
  "project",
  "noProject",
  "scratch",
  "sleepy",
  "sleeping",
  "reminder",
  "working",
  "success",
  "failed",
  "happy",
  "idle",
];

const PreviewContentType = Schema.Literals(["image/gif", "image/jpeg", "image/png", "image/webp"]);
type PreviewContentType = typeof PreviewContentType.Type;

const BundlePortraitEntry = Schema.Struct({
  file: Schema.String.check(Schema.isPattern(PORTRAIT_ENTRY_PATTERN)),
  contentType: CompanionPortraitContentType,
  sheet: Schema.optionalKey(Schema.Boolean),
  previewFile: Schema.optionalKey(Schema.String.check(Schema.isPattern(PORTRAIT_ENTRY_PATTERN))),
  previewContentType: Schema.optionalKey(PreviewContentType),
});
type BundlePortraitEntry = typeof BundlePortraitEntry.Type;

const BundlePortraits = Schema.Struct({
  idle: Schema.optionalKey(BundlePortraitEntry),
  thinking: Schema.optionalKey(BundlePortraitEntry),
  reading: Schema.optionalKey(BundlePortraitEntry),
  coding: Schema.optionalKey(BundlePortraitEntry),
  searching: Schema.optionalKey(BundlePortraitEntry),
  running: Schema.optionalKey(BundlePortraitEntry),
  waiting: Schema.optionalKey(BundlePortraitEntry),
  success: Schema.optionalKey(BundlePortraitEntry),
  failed: Schema.optionalKey(BundlePortraitEntry),
  happy: Schema.optionalKey(BundlePortraitEntry),
  sleepy: Schema.optionalKey(BundlePortraitEntry),
  sleeping: Schema.optionalKey(BundlePortraitEntry),
});

const BundleRole = Schema.Struct({
  nickname: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(60))),
  expertise: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(500))),
});

const CharacterBundleManifest = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  profile: CompanionCharacter,
  role: Schema.optionalKey(BundleRole),
  portraits: Schema.optionalKey(BundlePortraits),
});
type CharacterBundleManifest = typeof CharacterBundleManifest.Type;

const decodeUnknownJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const decodeManifest = Schema.decodeUnknownEffect(CharacterBundleManifest);
const encodeManifest = Schema.encodeEffect(fromJsonStringPretty(CharacterBundleManifest));

const EXTENSION_BY_CONTENT_TYPE: Readonly<Record<CompanionPortraitContentTypeValue, string>> = {
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export class CompanionCharacterNotFoundError extends Schema.TaggedError<CompanionCharacterNotFoundError>()(
  "CompanionCharacterNotFoundError",
  {
    companionId: Schema.String,
  },
) {
  override get message(): string {
    return "Custom companion character not found.";
  }
}

export class CompanionCharacterBundleInvalidError extends Schema.TaggedError<CompanionCharacterBundleInvalidError>()(
  "CompanionCharacterBundleInvalidError",
  {
    reason: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Invalid companion character bundle: ${this.reason}.`;
  }
}

export class CompanionCharacterBundleStorageError extends Schema.TaggedError<CompanionCharacterBundleStorageError>()(
  "CompanionCharacterBundleStorageError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Companion character bundle failed during ${this.operation}.`;
  }
}

interface ZipEntry {
  readonly name: string;
  readonly data: Uint8Array;
}

// Store-only ZIP writer: images and videos are already compressed and deterministic headers stay compact.
function buildStoredZip(entries: ReadonlyArray<ZipEntry>): Uint8Array {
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
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x0021, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    nameBytes.copy(local, 30);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x0021, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBytes.copy(central, 46);

    localParts.push(local, data);
    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, chunk) => sum + chunk.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function classifyBundleEntry(
  rawName: string,
):
  | { readonly kind: "skip" }
  | { readonly kind: "file"; readonly prefix: string; readonly relativeName: string }
  | null {
  if (rawName.includes("\\") || rawName.includes("\0") || rawName.startsWith("/")) {
    return null;
  }
  if (rawName.endsWith("/")) {
    const trimmed = rawName.slice(0, -1);
    if (!trimmed) return null;
    const segments = trimmed.split("/");
    if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
      return null;
    }
    return { kind: "skip" };
  }
  const segments = rawName.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    return null;
  }
  const fileName = segments.at(-1)!;
  if (
    segments[0] === "__MACOSX" ||
    fileName === ".DS_Store" ||
    fileName === "Thumbs.db" ||
    fileName.startsWith("._")
  ) {
    return { kind: "skip" };
  }
  if (rawName === "character.json" || PORTRAIT_ENTRY_PATTERN.test(rawName)) {
    return { kind: "file", prefix: "", relativeName: rawName };
  }
  if (segments.length >= 2 && segments[0] !== "portraits" && segments[0]!.length <= 128) {
    const rest = segments.slice(1).join("/");
    if (rest === "character.json" || PORTRAIT_ENTRY_PATTERN.test(rest)) {
      return { kind: "file", prefix: `${segments[0]}/`, relativeName: rest };
    }
  }
  return null;
}

function readBundleZipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    Yauzl.fromBuffer(
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      {
        lazyEntries: true,
        autoClose: true,
        validateEntrySizes: true,
        strictFileNames: true,
      },
      (openErr, zip) => {
        if (openErr || !zip) {
          reject(openErr ?? new Error("invalid_zip"));
          return;
        }
        if (zip.entryCount === 0 || zip.entryCount > MAX_RAW_ZIP_ENTRIES) {
          zip.close();
          reject(new Error("entry_count"));
          return;
        }
        const entries = new Map<string, Uint8Array>();
        let rootPrefix: string | null = null;
        let expanded = 0;
        let settled = false;

        const fail = (error: unknown) => {
          if (settled) return;
          settled = true;
          zip.close();
          reject(error);
        };

        zip.on("error", fail);
        zip.on("end", () => {
          if (!settled) {
            settled = true;
            resolve(entries);
          }
        });
        zip.on("entry", (entry: Yauzl.Entry) => {
          if (settled) return;
          const classified = classifyBundleEntry(entry.fileName);
          if (!classified) {
            fail(new Error("unsafe_entry_name"));
            return;
          }
          if (classified.kind === "skip") {
            zip.readEntry();
            return;
          }
          if (rootPrefix === null) {
            rootPrefix = classified.prefix;
          } else if (classified.prefix !== rootPrefix) {
            fail(new Error("unsafe_entry_name"));
            return;
          }
          const relativeName = classified.relativeName;
          if (entries.has(relativeName)) {
            fail(new Error("duplicate_entry"));
            return;
          }
          if (entries.size >= MAX_BUNDLE_FILES) {
            fail(new Error("entry_count"));
            return;
          }
          const maxFileBytes =
            relativeName === "character.json" ? MAX_MANIFEST_BYTES : Portraits.MAX_PORTRAIT_BYTES;
          if (entry.uncompressedSize > maxFileBytes) {
            fail(new Error("entry_too_large"));
            return;
          }
          if (expanded + entry.uncompressedSize > MAX_COMPANION_BUNDLE_BYTES) {
            fail(new Error("archive_too_large"));
            return;
          }
          zip.openReadStream(entry, (streamErr, stream) => {
            if (streamErr || !stream) {
              fail(streamErr ?? new Error("read_stream"));
              return;
            }
            const chunks: Array<Buffer> = [];
            let received = 0;
            stream.on("data", (chunk: Buffer) => {
              received += chunk.length;
              if (received > maxFileBytes || expanded + received > MAX_COMPANION_BUNDLE_BYTES) {
                stream.destroy();
                fail(new Error("entry_too_large"));
                return;
              }
              chunks.push(chunk);
            });
            stream.on("error", fail);
            stream.on("end", () => {
              expanded += received;
              entries.set(relativeName, Buffer.concat(chunks, received));
              zip.readEntry();
            });
          });
        });
        zip.readEntry();
      },
    );
  });
}

function normalizeGreetings(greetings?: CompanionGreetings): CompanionGreetings | undefined {
  if (!greetings) return undefined;
  const next: Partial<Record<keyof CompanionGreetings, string>> = {};
  for (const key of GREETING_KEYS) {
    const value = greetings[key]?.trim();
    if (value) next[key] = value;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function normalizeCharacter(profile: CompanionCharacter): CompanionCharacter {
  const { greetings: rawGreetings, ...fields } = profile;
  const greetings = normalizeGreetings(rawGreetings);
  return {
    ...fields,
    name: fields.name.trim(),
    ...(greetings ? { greetings } : {}),
  };
}

function findCustomCharacter(
  settings: Pick<ServerSettingsData, "companion" | "companionLibrary">,
  companionId: string,
): CompanionCharacter | null {
  if (isBuiltInCompanionId(companionId)) return null;
  if (activeCompanionId(settings) === companionId && settings.companion) {
    const {
      enabled: _enabled,
      subagentPersonaEnabled: _subagentPersonaEnabled,
      ...character
    } = settings.companion;
    return character;
  }
  return (
    settings.companionLibrary?.inactive.find((entry) => entry.id === companionId)?.profile ?? null
  );
}

export class CharacterBundle extends Context.Service<
  CharacterBundle,
  {
    readonly exportCharacter: (
      companionId: string,
    ) => Effect.Effect<
      Uint8Array,
      | CompanionCharacterNotFoundError
      | CompanionCharacterBundleInvalidError
      | CompanionCharacterBundleStorageError
    >;
    readonly importCharacter: (
      bytes: Uint8Array,
    ) => Effect.Effect<
      CompanionCharacterImportResult,
      CompanionCharacterBundleInvalidError | CompanionCharacterBundleStorageError
    >;
  }
>()("t3/companion/CharacterBundle") {}

const make = Effect.gen(function* () {
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const portraits = yield* Portraits.Portraits;
  const memory = yield* Memory.Memory;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const writes = yield* Semaphore.make(1);

  const exportCharacter = Effect.fn("companion.bundle.exportCharacter")(function* (
    companionId: string,
  ) {
    if (isBuiltInCompanionId(companionId)) {
      return yield* new CompanionCharacterBundleInvalidError({ reason: "built_in_character" });
    }
    const settings = yield* serverSettings.getSettings.pipe(
      Effect.mapError(
        (cause) => new CompanionCharacterBundleStorageError({ operation: "read_settings", cause }),
      ),
    );
    const character = findCustomCharacter(settings, companionId);
    if (!character) {
      return yield* new CompanionCharacterNotFoundError({ companionId });
    }

    const team = yield* memory.team({ type: "read" }).pipe(Effect.orElseSucceed(() => undefined));
    const savedRole = team ? companionRole(team, companionId) : undefined;
    const nickname = savedRole?.nickname?.trim() || undefined;
    const expertise = savedRole?.expertise.trim() || undefined;
    const role =
      nickname !== undefined || expertise !== undefined
        ? {
            ...(nickname !== undefined ? { nickname } : {}),
            ...(expertise !== undefined ? { expertise } : {}),
          }
        : undefined;

    const library = yield* portraits
      .list()
      .pipe(
        Effect.mapError(
          (cause) =>
            new CompanionCharacterBundleStorageError({ operation: "list_portraits", cause }),
        ),
      );
    const portraitMap = new Map(
      library.portraits
        .filter((entry) => entry.companionId === companionId)
        .map((entry) => [entry.action, entry]),
    );

    const mediaEntries: Array<ZipEntry> = [];
    const manifestPortraits: Partial<Record<CompanionPortraitAction, BundlePortraitEntry>> = {};
    let payloadBytes = 0;

    for (const action of COMPANION_PORTRAIT_ACTIONS) {
      if (!portraitMap.has(action)) continue;
      const loaded = yield* portraits.read(companionId, action).pipe(
        Effect.catchTags({
          CompanionPortraitNotFoundError: () => Effect.succeed(null),
          CompanionPortraitStorageError: (cause) =>
            Effect.fail(
              new CompanionCharacterBundleStorageError({ operation: "read_portrait", cause }),
            ),
        }),
      );
      if (!loaded) continue;

      const ext = EXTENSION_BY_CONTENT_TYPE[loaded.metadata.contentType];
      const file = `portraits/${action}.${ext}`;
      payloadBytes += loaded.bytes.length;
      if (payloadBytes > MAX_COMPANION_BUNDLE_BYTES) {
        return yield* new CompanionCharacterBundleInvalidError({ reason: "archive_too_large" });
      }
      mediaEntries.push({ name: file, data: loaded.bytes });

      let previewFile: string | undefined;
      let previewContentType: PreviewContentType | undefined;
      const previewMatch = PREVIEW_DATA_URL_PATTERN.exec(loaded.metadata.preview);
      if (previewMatch) {
        const mime = previewMatch[1] as PreviewContentType;
        const previewBytes = Buffer.from(previewMatch[2]!, "base64");
        if (previewBytes.length > 0 && previewBytes.length <= MAX_PORTRAIT_POSTER_BYTES) {
          payloadBytes += previewBytes.length;
          if (payloadBytes > MAX_COMPANION_BUNDLE_BYTES) {
            return yield* new CompanionCharacterBundleInvalidError({ reason: "archive_too_large" });
          }
          previewContentType = mime;
          previewFile = `portraits/${action}.preview.${EXTENSION_BY_CONTENT_TYPE[mime]}`;
          mediaEntries.push({ name: previewFile, data: previewBytes });
        }
      }

      manifestPortraits[action] = {
        file,
        contentType: loaded.metadata.contentType,
        ...(loaded.metadata.sheet ? { sheet: true } : {}),
        ...(previewFile ? { previewFile } : {}),
        ...(previewContentType ? { previewContentType } : {}),
      };
    }

    const manifest: CharacterBundleManifest = {
      schemaVersion: 1,
      profile: normalizeCharacter(character),
      ...(role ? { role } : {}),
      ...(Object.keys(manifestPortraits).length > 0 ? { portraits: manifestPortraits } : {}),
    };
    const manifestJson = yield* encodeManifest(manifest).pipe(
      Effect.mapError(
        (cause) =>
          new CompanionCharacterBundleStorageError({ operation: "encode_manifest", cause }),
      ),
    );
    const manifestBytes = Buffer.from(`${manifestJson}\n`, "utf8");
    const zipBytes = buildStoredZip([
      { name: "character.json", data: manifestBytes },
      ...mediaEntries,
    ]);
    if (zipBytes.length > MAX_COMPANION_BUNDLE_BYTES) {
      return yield* new CompanionCharacterBundleInvalidError({ reason: "archive_too_large" });
    }
    return zipBytes;
  });

  const importCharacter = Effect.fn("companion.bundle.importCharacter")(function* (
    bytes: Uint8Array,
  ) {
    if (bytes.length === 0 || bytes.length > MAX_COMPANION_BUNDLE_BYTES) {
      return yield* new CompanionCharacterBundleInvalidError({ reason: "archive_size" });
    }
    const entries = yield* Effect.tryPromise({
      try: () => readBundleZipEntries(bytes),
      catch: (cause) =>
        new CompanionCharacterBundleInvalidError({
          reason: cause instanceof Error ? cause.message : "invalid_zip",
        }),
    });
    const manifestBytes = entries.get("character.json");
    if (!manifestBytes) {
      return yield* new CompanionCharacterBundleInvalidError({ reason: "missing_manifest" });
    }
    const parsedJson = yield* decodeUnknownJson(new TextDecoder().decode(manifestBytes)).pipe(
      Effect.mapError(
        (cause) => new CompanionCharacterBundleInvalidError({ reason: "invalid_manifest", cause }),
      ),
    );
    if (
      parsedJson !== null &&
      typeof parsedJson === "object" &&
      !Array.isArray(parsedJson) &&
      "portraits" in parsedJson &&
      parsedJson.portraits !== undefined
    ) {
      const rawPortraits = parsedJson.portraits;
      if (
        rawPortraits === null ||
        typeof rawPortraits !== "object" ||
        Array.isArray(rawPortraits) ||
        Object.keys(rawPortraits).some((action) => !ACTION_SET.has(action))
      ) {
        return yield* new CompanionCharacterBundleInvalidError({ reason: "invalid_portraits" });
      }
    }
    const manifest = yield* decodeManifest(parsedJson).pipe(
      Effect.mapError(
        (cause) => new CompanionCharacterBundleInvalidError({ reason: "invalid_manifest", cause }),
      ),
    );

    const validatedPortraits: Array<{
      readonly action: CompanionPortraitAction;
      readonly contentType: CompanionPortraitContentTypeValue;
      readonly sheet: boolean;
      readonly preview: string;
      readonly bytes: Uint8Array;
    }> = [];

    for (const action of COMPANION_PORTRAIT_ACTIONS) {
      const spec = manifest.portraits?.[action];
      if (!spec) continue;
      const mediaBytes = entries.get(spec.file);
      if (!mediaBytes) {
        return yield* new CompanionCharacterBundleInvalidError({ reason: "missing_media" });
      }
      const validated = yield* validatePortraitBytes(
        mediaBytes,
        spec.sheet ? "sheet" : "portrait",
      ).pipe(
        Effect.mapError(
          (cause) => new CompanionCharacterBundleInvalidError({ reason: "invalid_media", cause }),
        ),
      );
      if (validated.contentType !== spec.contentType) {
        return yield* new CompanionCharacterBundleInvalidError({ reason: "media_type_mismatch" });
      }

      let preview = "";
      if (spec.previewFile) {
        const previewBytes = entries.get(spec.previewFile);
        if (!previewBytes) {
          return yield* new CompanionCharacterBundleInvalidError({ reason: "missing_preview" });
        }
        const validatedPreview = yield* validatePortraitBytes(previewBytes, "preview").pipe(
          Effect.mapError(
            (cause) =>
              new CompanionCharacterBundleInvalidError({ reason: "invalid_preview", cause }),
          ),
        );
        if (
          spec.previewContentType !== undefined &&
          spec.previewContentType !== validatedPreview.contentType
        ) {
          return yield* new CompanionCharacterBundleInvalidError({
            reason: "preview_type_mismatch",
          });
        }
        const dataUrl = `data:${validatedPreview.contentType};base64,${Buffer.from(previewBytes).toString("base64")}`;
        if (dataUrl.length > MAX_PREVIEW_DATA_URL_LENGTH) {
          return yield* new CompanionCharacterBundleInvalidError({ reason: "preview_too_large" });
        }
        preview = dataUrl;
      } else if (
        !spec.sheet &&
        validated.contentType.startsWith("image/") &&
        mediaBytes.length <= AUTO_PREVIEW_IMAGE_MAX_BYTES
      ) {
        const dataUrl = `data:${validated.contentType};base64,${Buffer.from(mediaBytes).toString("base64")}`;
        if (dataUrl.length <= MAX_PREVIEW_DATA_URL_LENGTH) {
          preview = dataUrl;
        }
      }

      validatedPortraits.push({
        action,
        contentType: validated.contentType,
        sheet: Boolean(spec.sheet),
        preview,
        bytes: mediaBytes,
      });
    }

    const profile = normalizeCharacter(manifest.profile);
    const id = NodeCrypto.randomUUID();

    // Save portraits before switching settings so connected clients see artwork on the first sync.
    yield* Effect.gen(function* () {
      for (const portrait of validatedPortraits) {
        yield* portraits
          .save(
            {
              companionId: id,
              action: portrait.action,
              contentType: portrait.contentType,
              ...(portrait.sheet ? { sheet: true } : {}),
              preview: portrait.preview,
            },
            portrait.bytes,
          )
          .pipe(
            Effect.provideService(FileSystem.FileSystem, fs),
            Effect.provideService(Path.Path, path),
            Effect.mapError(
              (cause) =>
                new CompanionCharacterBundleStorageError({ operation: "save_portrait", cause }),
            ),
          );
      }

      const saved = yield* serverSettings
        .updateSettings({ companionLibrary: { type: "create", id, profile } })
        .pipe(
          Effect.mapError(
            (cause) =>
              new CompanionCharacterBundleStorageError({ operation: "save_character", cause }),
          ),
        );
      if (saved.companionLibrary?.activeId !== id) {
        return yield* new CompanionCharacterBundleStorageError({
          operation: "save_character",
          cause: new Error("Imported character was not persisted."),
        });
      }
    }).pipe(
      Effect.onError(() => portraits.removeCompanion(id, { silent: true }).pipe(Effect.ignore)),
    );

    const nickname = manifest.role?.nickname?.trim() ?? "";
    const expertise = manifest.role?.expertise?.trim() ?? "";
    if (nickname || expertise) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const currentTeam = yield* memory
          .team({ type: "read" })
          .pipe(Effect.orElseSucceed(() => undefined));
        if (!currentTeam) break;
        const savedRole = yield* memory
          .team({
            type: "role",
            role: {
              id,
              ...(nickname ? { nickname } : {}),
              expertise,
              model: null,
            },
            revision: currentTeam.revision,
          })
          .pipe(Effect.orElseSucceed(() => undefined));
        if (savedRole) break;
      }
    }

    return {
      id,
      name: profile.name,
      portraitCount: validatedPortraits.length,
    } satisfies CompanionCharacterImportResult;
  }, writes.withPermits(1));

  return CharacterBundle.of({
    exportCharacter,
    importCharacter,
  });
});

export const layer = Layer.effect(CharacterBundle, make);
