// oxlint-disable effecttsgo/node-builtin-import -- synchronous SHA-256 hashing and UUID staging names for pack verification
import * as NodeCrypto from "node:crypto";
import {
  COMPANION_PORTRAIT_ACTIONS,
  CompanionPackActions,
  CompanionPackTier,
  CompanionPortraitId,
  type CompanionPackCatalog,
  type CompanionPackEntry,
  type CompanionPackTier as CompanionPackTierType,
} from "@t3tools/contracts";
import {
  BUNDLED_COMPANION_PACKS,
  COMPANION_PACK_BASE_URL_ENV,
  COMPANION_PACK_DEFAULT_BASE_URL,
  COMPANION_PACK_MANIFEST,
  companionPackDownloadUrl,
  findCompanionPackSpec,
  normalizeCompanionPackBaseUrl,
} from "@t3tools/shared/companionPacks";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpClient, HttpClientRequest } from "effect/http";
import * as Yauzl from "yauzl";
import * as ServerConfig from "../config.ts";

export const MAX_COMPANION_PACK_BYTES = 48 * 1024 * 1024;
const MAX_COMPANION_PACK_ENTRIES = 64;
const DOWNLOAD_TIMEOUT = Duration.minutes(5);
const FILE_NAME_PATTERN = /^[a-z0-9_-]{1,64}\.mp4$/;

const PackArchiveManifest = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  companionId: CompanionPortraitId,
  tier: CompanionPackTier,
  version: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  actions: CompanionPackActions,
});

const InstalledPackRecord = Schema.Struct({
  companionId: CompanionPortraitId,
  tier: CompanionPackTier,
  version: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  sha256: Schema.String.check(Schema.isMaxLength(64)),
  size: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  actions: CompanionPackActions,
});
type InstalledPackRecord = typeof InstalledPackRecord.Type;

const PackSourceConfig = Schema.Struct({
  customBaseUrl: Schema.NullOr(Schema.String.check(Schema.isMaxLength(512))),
});

const PackArchiveManifestJson = Schema.fromJsonString(PackArchiveManifest);
const InstalledPackRecordJson = Schema.fromJsonString(InstalledPackRecord);
const PackSourceConfigJson = Schema.fromJsonString(PackSourceConfig);

const decodeArchiveManifest = Schema.decodeUnknownEffect(PackArchiveManifestJson);
const decodeInstalledRecord = Schema.decodeUnknownEffect(InstalledPackRecordJson);
const encodeInstalledRecord = Schema.encodeEffect(InstalledPackRecordJson);
const decodeSourceConfig = Schema.decodeUnknownEffect(PackSourceConfigJson);
const encodeSourceConfig = Schema.encodeEffect(PackSourceConfigJson);

export class CompanionPackStorageError extends Schema.TaggedError<CompanionPackStorageError>()(
  "CompanionPackStorageError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Companion pack storage failed during ${this.operation}.`;
  }
}

export class CompanionPackNotFoundError extends Schema.TaggedError<CompanionPackNotFoundError>()(
  "CompanionPackNotFoundError",
  {
    companionId: Schema.String,
    tier: Schema.String,
    file: Schema.optionalKey(Schema.String),
  },
) {
  override get message(): string {
    return "Companion animation pack or file not found.";
  }
}

export class CompanionPackInvalidError extends Schema.TaggedError<CompanionPackInvalidError>()(
  "CompanionPackInvalidError",
  {
    reason: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Invalid companion animation pack: ${this.reason}.`;
  }
}

interface DownloadState {
  inFlight: boolean;
  downloadedBytes: number;
  error?: string;
}

function packKey(companionId: string, tier: CompanionPackTierType) {
  return `${companionId}:${tier}`;
}

function hasMp4Magic(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  return (
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70 // p
  );
}

function readZipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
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
        if (zip.entryCount === 0 || zip.entryCount > MAX_COMPANION_PACK_ENTRIES) {
          zip.close();
          reject(new Error("entry_count"));
          return;
        }
        const entries = new Map<string, Uint8Array>();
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
          const name = entry.fileName;
          if (
            name.endsWith("/") ||
            name.includes("/") ||
            name.includes("\\") ||
            name.includes("..") ||
            (name !== "pack.json" && !FILE_NAME_PATTERN.test(name))
          ) {
            fail(new Error("unsafe_entry_name"));
            return;
          }
          if (entries.has(name)) {
            fail(new Error("duplicate_entry"));
            return;
          }
          if (entry.uncompressedSize > MAX_COMPANION_PACK_BYTES) {
            fail(new Error("entry_too_large"));
            return;
          }
          expanded += entry.uncompressedSize;
          if (expanded > MAX_COMPANION_PACK_BYTES) {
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
              if (received > MAX_COMPANION_PACK_BYTES) {
                stream.destroy();
                fail(new Error("entry_too_large"));
                return;
              }
              chunks.push(chunk);
            });
            stream.on("error", fail);
            stream.on("end", () => {
              entries.set(name, Buffer.concat(chunks, received));
              zip.readEntry();
            });
          });
        });
        zip.readEntry();
      },
    );
  });
}

function concatUint8Arrays(chunks: ReadonlyArray<Uint8Array>, totalBytes: number): Uint8Array {
  const result = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

export class PackStore extends Context.Service<
  PackStore,
  {
    readonly list: () => Effect.Effect<CompanionPackCatalog, CompanionPackStorageError>;
    readonly install: (
      companionId: string,
      tier: CompanionPackTierType,
    ) => Effect.Effect<
      CompanionPackCatalog,
      CompanionPackNotFoundError | CompanionPackInvalidError | CompanionPackStorageError
    >;
    readonly importZip: (
      bytes: Uint8Array,
    ) => Effect.Effect<CompanionPackEntry, CompanionPackInvalidError | CompanionPackStorageError>;
    readonly remove: (
      companionId: string,
      tier: CompanionPackTierType,
    ) => Effect.Effect<CompanionPackCatalog, CompanionPackInvalidError | CompanionPackStorageError>;
    readonly readFile: (
      companionId: string,
      tier: CompanionPackTierType,
      file: string,
    ) => Effect.Effect<Uint8Array, CompanionPackNotFoundError | CompanionPackStorageError>;
    readonly updateSource: (
      baseUrl: string | null,
    ) => Effect.Effect<CompanionPackCatalog, CompanionPackInvalidError | CompanionPackStorageError>;
    readonly drain: () => Effect.Effect<void>;
  }
>()("t3/companion/PackStore") {}

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const httpClient = yield* HttpClient.HttpClient;
  const scope = yield* Effect.scope;
  const envBaseUrlRaw = Option.getOrUndefined(
    yield* Config.String(COMPANION_PACK_BASE_URL_ENV).pipe(Config.option),
  );
  const envBaseUrl = normalizeCompanionPackBaseUrl(envBaseUrlRaw);
  const writes = yield* Semaphore.make(1);
  const downloads = new Map<string, DownloadState>();
  const activeFibers = new Set<Fiber.Fiber<void, never>>();
  const rootDir = path.join(config.stateDir, "companion-packs");
  const configPath = path.join(rootDir, "config.json");

  const readCustomBaseUrl = Effect.fn("companion.packs.readCustomBaseUrl")(function* () {
    if (!(yield* fs.exists(configPath).pipe(Effect.orElseSucceed(() => false)))) {
      return null;
    }
    const raw = yield* fs.readFileString(configPath).pipe(Effect.orElseSucceed(() => ""));
    if (!raw) return null;
    const parsed = yield* decodeSourceConfig(raw).pipe(Effect.orElseSucceed(() => null));
    return normalizeCompanionPackBaseUrl(parsed?.customBaseUrl);
  });

  const resolveEffectiveBaseUrl = Effect.fn("companion.packs.resolveEffectiveBaseUrl")(
    function* () {
      const customBaseUrl = yield* readCustomBaseUrl();
      const effectiveBaseUrl = customBaseUrl ?? envBaseUrl ?? COMPANION_PACK_DEFAULT_BASE_URL;
      return {
        customBaseUrl,
        effectiveBaseUrl,
        envBaseUrlSet: envBaseUrl !== null,
      };
    },
  );

  const packDir = (companionId: string, tier: CompanionPackTierType) =>
    path.join(rootDir, companionId, tier);

  const readInstalledRecord = Effect.fn("companion.packs.readInstalledRecord")(function* (
    companionId: string,
    tier: CompanionPackTierType,
  ) {
    const metaPath = path.join(packDir(companionId, tier), "installed.json");
    if (!(yield* fs.exists(metaPath).pipe(Effect.orElseSucceed(() => false)))) {
      return null;
    }
    const raw = yield* fs
      .readFileString(metaPath)
      .pipe(
        Effect.mapError(
          (cause) => new CompanionPackStorageError({ operation: "read_metadata", cause }),
        ),
      );
    const record = yield* decodeInstalledRecord(raw).pipe(Effect.orElseSucceed(() => null));
    if (!record || record.companionId !== companionId || record.tier !== tier) return null;
    return record;
  });

  const extractAndStorePack = Effect.fn("companion.packs.extractAndStorePack")(function* (
    bytes: Uint8Array,
    expected?: {
      readonly companionId: string;
      readonly tier: CompanionPackTierType;
      readonly sha256: string;
    },
  ) {
    if (bytes.length === 0 || bytes.length > MAX_COMPANION_PACK_BYTES) {
      return yield* new CompanionPackInvalidError({ reason: "archive_size" });
    }
    const actualSha256 = NodeCrypto.createHash("sha256").update(bytes).digest("hex");
    if (expected && actualSha256 !== expected.sha256) {
      return yield* new CompanionPackInvalidError({ reason: "checksum_mismatch" });
    }
    const entries = yield* Effect.tryPromise({
      try: () => readZipEntries(bytes),
      catch: (cause) =>
        new CompanionPackInvalidError({
          reason: cause instanceof Error ? cause.message : "invalid_zip",
        }),
    });
    const manifestBytes = entries.get("pack.json");
    if (!manifestBytes) {
      return yield* new CompanionPackInvalidError({ reason: "missing_manifest" });
    }
    const manifest = yield* decodeArchiveManifest(new TextDecoder().decode(manifestBytes)).pipe(
      Effect.mapError(
        (cause) => new CompanionPackInvalidError({ reason: "invalid_manifest", cause }),
      ),
    );

    if (
      expected &&
      (manifest.companionId !== expected.companionId || manifest.tier !== expected.tier)
    ) {
      return yield* new CompanionPackInvalidError({ reason: "pack_mismatch" });
    }
    const spec = findCompanionPackSpec(manifest.companionId, manifest.tier);
    if (!spec) {
      return yield* new CompanionPackInvalidError({ reason: "unknown_pack" });
    }

    for (const action of COMPANION_PORTRAIT_ACTIONS) {
      const fileName = manifest.actions[action];
      if (!fileName || !FILE_NAME_PATTERN.test(fileName)) {
        return yield* new CompanionPackInvalidError({ reason: "missing_action" });
      }
      const mediaBytes = entries.get(fileName);
      if (!mediaBytes || !hasMp4Magic(mediaBytes)) {
        return yield* new CompanionPackInvalidError({ reason: "invalid_media" });
      }
    }

    const uniqueFiles = Array.from(new Set(Object.values(manifest.actions)));
    let totalSize = 0;
    for (const fileName of uniqueFiles) {
      totalSize += entries.get(fileName)!.length;
    }

    const companionRoot = path.join(rootDir, manifest.companionId);
    const targetDir = packDir(manifest.companionId, manifest.tier);
    const stagingDir = path.join(companionRoot, `.tmp-${manifest.tier}-${NodeCrypto.randomUUID()}`);

    yield* fs
      .makeDirectory(stagingDir, { recursive: true })
      .pipe(
        Effect.mapError(
          (cause) => new CompanionPackStorageError({ operation: "create_staging", cause }),
        ),
      );

    const record: InstalledPackRecord = {
      companionId: manifest.companionId,
      tier: manifest.tier,
      version: manifest.version,
      sha256: actualSha256,
      size: totalSize,
      actions: manifest.actions,
    };
    const encodedRecord = yield* encodeInstalledRecord(record).pipe(
      Effect.mapError(
        (cause) => new CompanionPackStorageError({ operation: "encode_metadata", cause }),
      ),
    );

    yield* Effect.gen(function* () {
      for (const fileName of uniqueFiles) {
        yield* fs.writeFile(path.join(stagingDir, fileName), entries.get(fileName)!);
      }
      yield* fs.writeFileString(path.join(stagingDir, "installed.json"), encodedRecord);
      yield* fs.remove(targetDir, { recursive: true, force: true }).pipe(Effect.ignore);
      yield* fs.rename(stagingDir, targetDir);
    }).pipe(
      Effect.onError(() =>
        fs.remove(stagingDir, { recursive: true, force: true }).pipe(Effect.ignore),
      ),
      Effect.mapError(
        (cause) => new CompanionPackStorageError({ operation: "commit_pack", cause }),
      ),
    );

    return { spec, record };
  }, writes.withPermits(1));

  const list = Effect.fn("companion.packs.list")(function* () {
    const { customBaseUrl, effectiveBaseUrl, envBaseUrlSet } = yield* resolveEffectiveBaseUrl();
    const packs: Array<CompanionPackEntry> = [];
    let totalInstalledBytes = 0;

    for (const bundled of BUNDLED_COMPANION_PACKS) {
      packs.push({
        companionId: bundled.companionId,
        tier: bundled.tier,
        version: bundled.version,
        fileName: "",
        size: 0,
        sha256: "",
        status: "bundled",
        installedVersion: bundled.version,
        actions: bundled.actions,
      });
    }

    for (const spec of COMPANION_PACK_MANIFEST) {
      const key = packKey(spec.companionId, spec.tier);
      const state = downloads.get(key);
      const installed = yield* readInstalledRecord(spec.companionId, spec.tier);
      if (installed) {
        totalInstalledBytes += installed.size;
      }

      if (state?.inFlight) {
        packs.push({
          companionId: spec.companionId,
          tier: spec.tier,
          version: spec.version,
          fileName: spec.fileName,
          size: spec.size,
          sha256: spec.sha256,
          status: "downloading",
          downloadedBytes: state.downloadedBytes,
          ...(installed
            ? { installedVersion: installed.version, installedSize: installed.size }
            : {}),
          actions: installed?.actions ?? spec.actions,
        });
      } else if (installed) {
        packs.push({
          companionId: spec.companionId,
          tier: spec.tier,
          version: spec.version,
          fileName: spec.fileName,
          size: spec.size,
          sha256: spec.sha256,
          status: "installed",
          installedVersion: installed.version,
          installedSize: installed.size,
          actions: installed.actions,
        });
      } else if (state?.error) {
        packs.push({
          companionId: spec.companionId,
          tier: spec.tier,
          version: spec.version,
          fileName: spec.fileName,
          size: spec.size,
          sha256: spec.sha256,
          status: "error",
          error: state.error,
          actions: spec.actions,
        });
      } else {
        packs.push({
          companionId: spec.companionId,
          tier: spec.tier,
          version: spec.version,
          fileName: spec.fileName,
          size: spec.size,
          sha256: spec.sha256,
          status: "not_installed",
          actions: spec.actions,
        });
      }
    }

    return {
      packs,
      totalInstalledBytes,
      defaultBaseUrl: COMPANION_PACK_DEFAULT_BASE_URL,
      customBaseUrl,
      effectiveBaseUrl,
      envBaseUrlSet,
    } satisfies CompanionPackCatalog;
  });

  const downloadAndInstall = Effect.fn("companion.packs.downloadAndInstall")(function* (
    companionId: string,
    tier: CompanionPackTierType,
  ) {
    const spec = findCompanionPackSpec(companionId, tier);
    if (!spec) return;
    const key = packKey(companionId, tier);
    const state = downloads.get(key);
    if (!state) return;

    const { effectiveBaseUrl } = yield* resolveEffectiveBaseUrl();
    const url = companionPackDownloadUrl(spec, effectiveBaseUrl);
    const client = httpClient.pipe(HttpClient.followRedirects(5));

    const result = yield* Effect.gen(function* () {
      const response = yield* client
        .execute(
          HttpClientRequest.get(url).pipe(
            HttpClientRequest.setHeader("Accept", "application/octet-stream"),
          ),
        )
        .pipe(Effect.timeout(DOWNLOAD_TIMEOUT));
      if (response.status < 200 || response.status >= 300) {
        return yield* new CompanionPackInvalidError({ reason: `http_${response.status}` });
      }
      const chunks: Array<Uint8Array> = [];
      let received = 0;
      yield* Stream.runForEach(response.stream, (chunk) =>
        Effect.suspend(() => {
          received += chunk.length;
          if (received > MAX_COMPANION_PACK_BYTES) {
            return Effect.fail(new CompanionPackInvalidError({ reason: "archive_size" }));
          }
          chunks.push(chunk);
          state.downloadedBytes = received;
          return Effect.void;
        }),
      ).pipe(Effect.timeout(DOWNLOAD_TIMEOUT));

      const archive = concatUint8Arrays(chunks, received);
      yield* extractAndStorePack(archive, {
        companionId: spec.companionId,
        tier: spec.tier,
        sha256: spec.sha256,
      });
    }).pipe(Effect.result);

    if (result._tag === "Failure") {
      const err = result.failure;
      const reason =
        err._tag === "CompanionPackInvalidError"
          ? err.reason
          : err._tag === "TimeoutError"
            ? "download_timeout"
            : "download_failed";
      downloads.set(key, {
        inFlight: false,
        downloadedBytes: state.downloadedBytes,
        error: reason,
      });
    } else {
      downloads.delete(key);
    }
  });

  const install = Effect.fn("companion.packs.install")(function* (
    companionId: string,
    tier: CompanionPackTierType,
  ) {
    const spec = findCompanionPackSpec(companionId, tier);
    if (!spec) {
      return yield* new CompanionPackNotFoundError({ companionId, tier });
    }
    const existing = yield* readInstalledRecord(companionId, tier);
    if (existing && existing.version === spec.version && existing.sha256 === spec.sha256) {
      downloads.delete(packKey(companionId, tier));
      return yield* list();
    }
    const key = packKey(companionId, tier);
    const current = downloads.get(key);
    if (!current?.inFlight) {
      downloads.set(key, { inFlight: true, downloadedBytes: 0 });
      const fiber = yield* Effect.forkIn(downloadAndInstall(companionId, tier), scope);
      activeFibers.add(fiber);
      yield* Effect.forkIn(
        Fiber.await(fiber).pipe(
          Effect.ensuring(Effect.sync(() => activeFibers.delete(fiber))),
          Effect.asVoid,
        ),
        scope,
      );
    }
    return yield* list();
  });

  const importZip = Effect.fn("companion.packs.importZip")(function* (bytes: Uint8Array) {
    const { spec, record } = yield* extractAndStorePack(bytes);
    downloads.delete(packKey(record.companionId, record.tier));
    return {
      companionId: spec.companionId,
      tier: spec.tier,
      version: spec.version,
      fileName: spec.fileName,
      size: spec.size,
      sha256: spec.sha256,
      status: "installed",
      installedVersion: record.version,
      installedSize: record.size,
      actions: record.actions,
    } satisfies CompanionPackEntry;
  });

  const remove = Effect.fn("companion.packs.remove")(function* (
    companionId: string,
    tier: CompanionPackTierType,
  ) {
    if (!findCompanionPackSpec(companionId, tier)) {
      return yield* new CompanionPackInvalidError({ reason: "unknown_pack" });
    }
    downloads.delete(packKey(companionId, tier));
    yield* writes.withPermits(1)(
      fs
        .remove(packDir(companionId, tier), { recursive: true, force: true })
        .pipe(
          Effect.mapError(
            (cause) => new CompanionPackStorageError({ operation: "remove_pack", cause }),
          ),
        ),
    );
    return yield* list();
  });

  const readFile = Effect.fn("companion.packs.readFile")(function* (
    companionId: string,
    tier: CompanionPackTierType,
    file: string,
  ) {
    if (!FILE_NAME_PATTERN.test(file)) {
      return yield* new CompanionPackNotFoundError({ companionId, tier, file });
    }
    const record = yield* readInstalledRecord(companionId, tier);
    if (!record || !Object.values(record.actions).includes(file)) {
      return yield* new CompanionPackNotFoundError({ companionId, tier, file });
    }
    const filePath = path.join(packDir(companionId, tier), file);
    if (!(yield* fs.exists(filePath).pipe(Effect.orElseSucceed(() => false)))) {
      return yield* new CompanionPackNotFoundError({ companionId, tier, file });
    }
    return yield* fs
      .readFile(filePath)
      .pipe(
        Effect.mapError(
          (cause) => new CompanionPackStorageError({ operation: "read_file", cause }),
        ),
      );
  });

  const updateSource = Effect.fn("companion.packs.updateSource")(function* (
    baseUrl: string | null,
  ) {
    let normalized: string | null = null;
    if (baseUrl !== null && baseUrl.trim().length > 0) {
      normalized = normalizeCompanionPackBaseUrl(baseUrl);
      if (normalized === null) {
        return yield* new CompanionPackInvalidError({ reason: "invalid_source_url" });
      }
    }
    const contents = yield* encodeSourceConfig({ customBaseUrl: normalized }).pipe(
      Effect.mapError(
        (cause) => new CompanionPackStorageError({ operation: "encode_config", cause }),
      ),
    );
    const tempPath = path.join(rootDir, `config.${NodeCrypto.randomUUID()}.tmp`);
    yield* writes.withPermits(1)(
      fs.makeDirectory(rootDir, { recursive: true }).pipe(
        Effect.andThen(fs.writeFileString(tempPath, contents)),
        Effect.andThen(fs.rename(tempPath, configPath)),
        Effect.ensuring(fs.remove(tempPath).pipe(Effect.ignore)),
        Effect.mapError(
          (cause) => new CompanionPackStorageError({ operation: "write_config", cause }),
        ),
      ),
    );
    return yield* list();
  });

  const drain = Effect.fn("companion.packs.drain")(function* () {
    const fibers = Array.from(activeFibers);
    yield* Effect.forEach(fibers, (fiber) => Fiber.await(fiber), { concurrency: "unbounded" });
  });

  return PackStore.of({
    list,
    install,
    importZip,
    remove,
    readFile,
    updateSource,
    drain,
  });
});

export const layer = Layer.effect(PackStore, make);
