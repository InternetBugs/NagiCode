import {
  COMPANION_PORTRAIT_ACTIONS,
  CompanionPortraitMetadata,
  type CompanionPortraitUpload,
} from "@t3tools/contracts";
// oxlint-disable effecttsgo/node-builtin-import -- synchronous content hashing and id generation for portrait storage
import * as NodeCrypto from "node:crypto";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as ServerConfig from "../config.ts";

export const MAX_PORTRAIT_BYTES = 16 * 1024 * 1024;
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
const PREVIEW_PATTERN = /^data:image\/(?:gif|jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const COMPANION_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const ACTION_SET: ReadonlySet<string> = new Set(COMPANION_PORTRAIT_ACTIONS);
const MetadataJson = Schema.fromJsonString(CompanionPortraitMetadata);
const decodeMetadata = Schema.decodeUnknownEffect(MetadataJson);
const encodeMetadata = Schema.encodeEffect(MetadataJson);

export class CompanionPortraitStorageError extends Schema.TaggedError<CompanionPortraitStorageError>()(
  "CompanionPortraitStorageError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Companion portrait storage failed.";
  }
}

export class CompanionPortraitNotFoundError extends Schema.TaggedError<CompanionPortraitNotFoundError>()(
  "CompanionPortraitNotFoundError",
  { companionId: Schema.String, action: Schema.String },
) {
  override get message(): string {
    return "Companion portrait not found.";
  }
}

export class CompanionPortraitInvalidError extends Schema.TaggedError<CompanionPortraitInvalidError>()(
  "CompanionPortraitInvalidError",
  { reason: Schema.String },
) {
  override get message(): string {
    return `Invalid companion portrait: ${this.reason}.`;
  }
}

export interface CompanionPortraitFile {
  readonly metadata: CompanionPortraitMetadata;
  readonly bytes: Uint8Array;
}

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const writes = yield* Semaphore.make(1);
  const changeEvents = yield* PubSub.sliding<{
    readonly companionId: string;
    readonly action?: string;
    readonly deleted: boolean;
  }>(32);
  const rootDir = path.join(config.stateDir, "companion-portraits");

  const writeMetadata = Effect.fn("companion.portraits.writeMetadata")(
    function* (metadata: CompanionPortraitMetadata) {
      const contents = yield* encodeMetadata(metadata);
      yield* writeFileStringAtomically({
        filePath: path.join(rootDir, metadata.companionId, `${metadata.action}.json`),
        contents,
      });
    },
    Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })),
  );

  const list = Effect.fn("companion.portraits.list")(function* () {
    if (!(yield* fs.exists(rootDir).pipe(Effect.orElseSucceed(() => false)))) {
      return { portraits: [] };
    }
    const entries = yield* fs
      .readDirectory(rootDir)
      .pipe(Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })));
    const portraits: Array<CompanionPortraitMetadata> = [];
    for (const companionId of entries) {
      if (!COMPANION_ID_PATTERN.test(companionId)) continue;
      const companionDir = path.join(rootDir, companionId);
      const info = yield* fs.stat(companionDir).pipe(Effect.orElseSucceed(() => null));
      if (info === null || info.type !== "Directory") continue;
      for (const action of COMPANION_PORTRAIT_ACTIONS) {
        const metadataPath = path.join(companionDir, `${action}.json`);
        if (!(yield* fs.exists(metadataPath).pipe(Effect.orElseSucceed(() => false)))) continue;
        const raw = yield* fs
          .readFileString(metadataPath)
          .pipe(Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })));
        const metadata = yield* decodeMetadata(raw).pipe(
          Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })),
        );
        if (metadata.companionId !== companionId || metadata.action !== action) continue;
        portraits.push(metadata);
      }
    }
    return { portraits };
  });

  const read = Effect.fn("companion.portraits.read")(function* (
    companionId: string,
    action: string,
  ) {
    if (!COMPANION_ID_PATTERN.test(companionId) || !ACTION_SET.has(action)) {
      return yield* new CompanionPortraitNotFoundError({ companionId, action });
    }
    const metadataPath = path.join(rootDir, companionId, `${action}.json`);
    const metadataExists = yield* fs.exists(metadataPath).pipe(Effect.orElseSucceed(() => false));
    if (!metadataExists) {
      return yield* new CompanionPortraitNotFoundError({ companionId, action });
    }
    const raw = yield* fs
      .readFileString(metadataPath)
      .pipe(Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })));
    const metadata = yield* decodeMetadata(raw).pipe(
      Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })),
    );
    if (
      metadata.companionId !== companionId ||
      metadata.action !== action ||
      !/^[a-f0-9]{64}$/.test(metadata.version)
    ) {
      return yield* new CompanionPortraitNotFoundError({ companionId, action });
    }
    const versioned = path.join(rootDir, companionId, `${action}.${metadata.version}.bin`);
    const binaryPath = (yield* fs.exists(versioned).pipe(Effect.orElseSucceed(() => false)))
      ? versioned
      : path.join(rootDir, companionId, `${action}.bin`);
    if (!(yield* fs.exists(binaryPath).pipe(Effect.orElseSucceed(() => false)))) {
      return yield* new CompanionPortraitNotFoundError({ companionId, action });
    }
    const bytes = yield* fs
      .readFile(binaryPath)
      .pipe(Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })));
    return { metadata, bytes };
  }, writes.withPermits(1));

  const removeOldMedia = Effect.fn("companion.portraits.removeOldMedia")(function* (
    directory: string,
    action: string,
    keep?: string,
  ) {
    const entries = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));
    for (const entry of entries) {
      if (entry === keep || !entry.startsWith(`${action}.`)) continue;
      if (entry === `${action}.bin` || /^[a-f0-9]{64}\.bin$/.test(entry.slice(action.length + 1))) {
        yield* fs.remove(path.join(directory, entry), { force: true }).pipe(Effect.ignore);
      }
    }
  });

  const save = Effect.fn("companion.portraits.save")(function* (
    input: Omit<CompanionPortraitMetadata, "version" | "size">,
    bytes: Uint8Array,
    options?: { readonly silent?: boolean },
  ) {
    if (!COMPANION_ID_PATTERN.test(input.companionId)) {
      return yield* new CompanionPortraitInvalidError({ reason: "companion_id" });
    }
    if (!ACTION_SET.has(input.action)) {
      return yield* new CompanionPortraitInvalidError({ reason: "action" });
    }
    if (input.preview && !PREVIEW_PATTERN.test(input.preview)) {
      return yield* new CompanionPortraitInvalidError({ reason: "preview" });
    }
    if (bytes.length === 0 || bytes.length > MAX_PORTRAIT_BYTES) {
      return yield* new CompanionPortraitInvalidError({ reason: "size" });
    }
    const metadata: CompanionPortraitMetadata = {
      companionId: input.companionId,
      action: input.action,
      contentType: input.contentType,
      ...(input.sheet ? { sheet: true } : {}),
      preview: input.preview,
      size: bytes.length,
      version: NodeCrypto.createHash("sha256")
        .update(input.sheet ? "sheet" : "single")
        .update(input.preview)
        .update(bytes)
        .digest("hex"),
    };
    const companionDir = path.join(rootDir, input.companionId);
    yield* fs
      .makeDirectory(companionDir, { recursive: true })
      .pipe(Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })));
    // Publish the poster and media together by switching the metadata only after the new file lands.
    const binaryName = `${input.action}.${metadata.version}.bin`;
    const binaryPath = path.join(companionDir, binaryName);
    const tempPath = path.join(companionDir, `${input.action}.${NodeCrypto.randomUUID()}.tmp`);
    yield* fs.writeFile(tempPath, bytes, { mode: 0o600 }).pipe(
      Effect.andThen(fs.rename(tempPath, binaryPath)),
      Effect.ensuring(fs.remove(tempPath).pipe(Effect.ignore)),
      Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })),
    );
    yield* writeMetadata(metadata);
    yield* removeOldMedia(companionDir, input.action, binaryName);
    if (!options?.silent) {
      yield* PubSub.publish(changeEvents, {
        companionId: input.companionId,
        action: input.action,
        deleted: false,
      });
    }
    return metadata;
  }, writes.withPermits(1));

  const upload = Effect.fn("companion.portraits.upload")(function* (
    input: CompanionPortraitUpload,
  ) {
    if (!BASE64_PATTERN.test(input.data)) {
      return yield* new CompanionPortraitInvalidError({ reason: "data" });
    }
    if (!input.preview) return yield* new CompanionPortraitInvalidError({ reason: "preview" });
    return yield* save(input, Buffer.from(input.data, "base64"));
  });

  const removeCompanion = Effect.fn("companion.portraits.removeCompanion")(function* (
    companionId: string,
    options?: { readonly silent?: boolean },
  ) {
    if (!COMPANION_ID_PATTERN.test(companionId)) {
      return yield* new CompanionPortraitInvalidError({ reason: "companion_id" });
    }
    yield* fs
      .remove(path.join(rootDir, companionId), { recursive: true, force: true })
      .pipe(Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })));
    if (!options?.silent) {
      yield* PubSub.publish(changeEvents, { companionId, deleted: true });
    }
  }, writes.withPermits(1));

  const remove = Effect.fn("companion.portraits.remove")(function* (
    companionId: string,
    action: string,
    options?: { readonly silent?: boolean },
  ) {
    if (!COMPANION_ID_PATTERN.test(companionId)) {
      return yield* new CompanionPortraitInvalidError({ reason: "companion_id" });
    }
    if (!ACTION_SET.has(action)) {
      return yield* new CompanionPortraitInvalidError({ reason: "action" });
    }
    const companionDir = path.join(rootDir, companionId);
    yield* fs
      .remove(path.join(companionDir, `${action}.json`), { force: true })
      .pipe(Effect.mapError((cause) => new CompanionPortraitStorageError({ cause })));
    yield* removeOldMedia(companionDir, action);
    const remaining = yield* fs
      .readDirectory(companionDir)
      .pipe(Effect.orElseSucceed(() => [] as Array<string>));
    if (remaining.length === 0) {
      yield* fs.remove(companionDir, { recursive: true, force: true }).pipe(Effect.ignore);
    }
    if (!options?.silent) {
      yield* PubSub.publish(changeEvents, { companionId, action, deleted: true });
    }
  }, writes.withPermits(1));

  return {
    list,
    read,
    upload,
    save,
    remove,
    removeCompanion,
    changes: Stream.fromPubSub(changeEvents),
  };
});

export class Portraits extends Context.Service<Portraits, Effect.Success<typeof make>>()(
  "t3/companion/Portraits",
) {}
export const layer = Layer.effect(Portraits, make);
