// oxlint-disable effecttsgo/node-builtin-import -- streaming SHA-256 verification and unique temp filenames for downloaded WSL runtimes.
import * as NodeCrypto from "node:crypto";

import {
  CLI_RELEASE_BASE_URL_ENV,
  CLI_RELEASE_CHECKSUMS_FILE,
  cliArchiveFileName,
  cliArchivePlatformKey,
  cliReleaseAssetUrl,
  parseChecksums,
} from "@t3tools/shared/cliRelease";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import type {
  PrepareDownloadedWslRuntimeResult,
  PrepareWslRuntimeResult,
  WslRuntimeArchive,
} from "./DesktopWslEnvironment.ts";

export type WslRuntimeFetch = (url: string, init?: RequestInit) => Promise<Response>;

const CHECKSUMS_TIMEOUT = Duration.seconds(30);
const ARCHIVE_DOWNLOAD_TIMEOUT = Duration.minutes(10);
const MAX_WSL_RUNTIME_ARCHIVE_BYTES = 512 * 1024 * 1024;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;

const parseSha256Receipt = (value: string): string | null => {
  const trimmed = value.trim();
  return SHA256_HEX_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
};

const formatCauseMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

const resolveDefaultFetch = async (): Promise<WslRuntimeFetch> => {
  // Electron's net.fetch honors Windows system proxy settings and root certificates, unlike Node's fetch.
  if (typeof process.versions.electron === "string") {
    const electron = await import("electron");
    if (typeof electron.net?.fetch === "function") {
      return (url, init) => electron.net.fetch(url, init);
    }
  }
  // oxlint-disable-next-line effecttsgo/global-fetch -- fallback outside Electron when net.fetch is unavailable
  return (url, init) => globalThis.fetch(url, init);
};

const fetchWithTimeout = (
  fetchImpl: WslRuntimeFetch,
  url: string,
  timeout: Duration.Duration,
): Effect.Effect<Response, string> =>
  Effect.tryPromise({
    try: (signal) => fetchImpl(url, { redirect: "follow", signal }),
    catch: (cause) => formatCauseMessage(cause),
  }).pipe(
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () => Effect.fail(`request timed out after ${String(Duration.toSeconds(timeout))}s`),
    }),
  );

const fetchReleaseChecksums = Effect.fn("desktop.wsl.fetchReleaseChecksums")(function* (
  fetchImpl: WslRuntimeFetch,
  checksumsUrl: string,
  archiveFileName: string,
): Effect.fn.Return<string, string> {
  const response = yield* fetchWithTimeout(fetchImpl, checksumsUrl, CHECKSUMS_TIMEOUT).pipe(
    Effect.mapError(
      (reason) =>
        `Could not download WSL runtime checksums from ${checksumsUrl}: ${reason}. Set ${CLI_RELEASE_BASE_URL_ENV} to use a mirror.`,
    ),
  );
  if (!response.ok) {
    return yield* Effect.fail(
      `Could not download WSL runtime checksums from ${checksumsUrl} (HTTP ${String(response.status)}). Set ${CLI_RELEASE_BASE_URL_ENV} to use a mirror.`,
    );
  }
  const text = yield* Effect.tryPromise({
    try: () => response.text(),
    catch: (cause) =>
      `Could not read WSL runtime checksums from ${checksumsUrl}: ${formatCauseMessage(cause)}`,
  });
  const sha256 = parseChecksums(text).get(archiveFileName);
  if (sha256 === undefined) {
    return yield* Effect.fail(
      `Release checksums at ${checksumsUrl} do not list ${archiveFileName}.`,
    );
  }
  return sha256;
});

const streamArchiveToFile = Effect.fn("desktop.wsl.streamArchiveToFile")(function* (input: {
  readonly fetchImpl: WslRuntimeFetch;
  readonly archiveUrl: string;
  readonly archiveFileName: string;
  readonly destinationPath: string;
}): Effect.fn.Return<string, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  const response = yield* fetchWithTimeout(
    input.fetchImpl,
    input.archiveUrl,
    ARCHIVE_DOWNLOAD_TIMEOUT,
  ).pipe(
    Effect.mapError(
      (reason) =>
        `Could not download WSL runtime ${input.archiveFileName} from ${input.archiveUrl}: ${reason}. Set ${CLI_RELEASE_BASE_URL_ENV} to use a mirror.`,
    ),
  );
  if (!response.ok) {
    return yield* Effect.fail(
      `Could not download WSL runtime ${input.archiveFileName} from ${input.archiveUrl} (HTTP ${String(response.status)}). Set ${CLI_RELEASE_BASE_URL_ENV} to use a mirror.`,
    );
  }
  if (response.body === null) {
    return yield* Effect.fail(
      `WSL runtime download from ${input.archiveUrl} returned an empty response body.`,
    );
  }

  const hash = NodeCrypto.createHash("sha256");
  const reader = response.body.getReader();

  yield* Effect.scoped(
    Effect.gen(function* () {
      const file = yield* fs
        .open(input.destinationPath, { flag: "w" })
        .pipe(
          Effect.mapError((error) => `Could not create WSL runtime temp file: ${error.message}`),
        );
      let totalBytes = 0;
      for (;;) {
        const chunk = yield* Effect.tryPromise({
          try: (signal) => {
            const onAbort = () => {
              void reader.cancel().catch(() => {});
            };
            signal.addEventListener("abort", onAbort, { once: true });
            return reader.read().finally(() => signal.removeEventListener("abort", onAbort));
          },
          catch: (cause) =>
            `WSL runtime download interrupted while reading ${input.archiveFileName}: ${formatCauseMessage(cause)}`,
        });
        if (chunk.done) break;
        totalBytes += chunk.value.byteLength;
        if (totalBytes > MAX_WSL_RUNTIME_ARCHIVE_BYTES) {
          yield* Effect.promise(() => reader.cancel().catch(() => {}));
          return yield* Effect.fail(
            `WSL runtime archive ${input.archiveFileName} exceeded the ${String(MAX_WSL_RUNTIME_ARCHIVE_BYTES)} byte limit.`,
          );
        }
        hash.update(chunk.value);
        yield* file
          .writeAll(chunk.value)
          .pipe(
            Effect.mapError((error) => `Could not write WSL runtime temp file: ${error.message}`),
          );
      }
    }),
  ).pipe(
    Effect.timeoutOrElse({
      duration: ARCHIVE_DOWNLOAD_TIMEOUT,
      orElse: () =>
        Effect.promise(() => reader.cancel().catch(() => {})).pipe(
          Effect.andThen(
            Effect.fail(
              `WSL runtime download of ${input.archiveFileName} timed out after ${String(Duration.toSeconds(ARCHIVE_DOWNLOAD_TIMEOUT))}s.`,
            ),
          ),
        ),
    }),
  );

  return hash.digest("hex");
});

const persistReceiptAndPruneCache = Effect.fn("desktop.wsl.persistReceiptAndPruneCache")(function* (
  cacheDir: string,
  receiptFileName: string,
  sha256: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(cacheDir, { recursive: true });
  yield* fs.writeFileString(path.join(cacheDir, receiptFileName), `${sha256}\n`);
  const entries = yield* fs.readDirectory(cacheDir).pipe(Effect.orElseSucceed(() => []));
  for (const entry of entries) {
    if (entry === receiptFileName) continue;
    if (entry.endsWith(".sha256") || entry.endsWith(".tmp")) {
      yield* fs.remove(path.join(cacheDir, entry), { force: true }).pipe(Effect.ignore);
    }
  }
});

export interface PrepareDownloadedWslRuntimeInput {
  readonly distro: string | null;
  readonly appVersion: string;
  readonly processArch: string;
  readonly stateDir: string;
  readonly releaseBaseUrl: string | undefined;
  readonly checkReady: (runtimeId: string) => Effect.Effect<Option.Option<string>>;
  readonly installArchive: (archive: WslRuntimeArchive) => Effect.Effect<PrepareWslRuntimeResult>;
  readonly fetchImpl?: WslRuntimeFetch;
}

export const prepareDownloadedWslRuntime = Effect.fn("desktop.wsl.prepareDownloadedRuntime")(
  function* (
    input: PrepareDownloadedWslRuntimeInput,
  ): Effect.fn.Return<PrepareDownloadedWslRuntimeResult, never, FileSystem.FileSystem | Path.Path> {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const platformKey = cliArchivePlatformKey("linux", input.processArch);
    if (platformKey === undefined) {
      return {
        ok: false,
        reason: `No WSL runtime release archive is available for architecture ${input.processArch}.`,
      } as const;
    }

    const archiveFileName = cliArchiveFileName(input.appVersion, platformKey);
    const cacheDir = path.join(input.stateDir, "wsl-runtime-cache");
    const receiptFileName = `${archiveFileName}.sha256`;
    const receiptPath = path.join(cacheDir, receiptFileName);

    // Offline fast path: reuse the previously installed runtime in WSL without touching the network.
    const cachedSha256 = yield* fs.readFileString(receiptPath).pipe(
      Effect.map(parseSha256Receipt),
      Effect.orElseSucceed(() => null),
    );
    if (cachedSha256 !== null) {
      const cachedRuntimeId = `sha256-${cachedSha256}`;
      const existingRoot = yield* input.checkReady(cachedRuntimeId);
      if (Option.isSome(existingRoot)) {
        return {
          ok: true,
          linuxAppRoot: existingRoot.value,
          runtimeId: cachedRuntimeId,
        } as const;
      }
    }

    const fetchImplResult =
      input.fetchImpl !== undefined
        ? { ok: true as const, fetchImpl: input.fetchImpl }
        : yield* Effect.tryPromise({
            try: resolveDefaultFetch,
            catch: (cause) =>
              `Could not initialize HTTP client for WSL runtime download: ${formatCauseMessage(cause)}`,
          }).pipe(
            Effect.map((fetchImpl) => ({ ok: true as const, fetchImpl })),
            Effect.catch((reason) => Effect.succeed({ ok: false as const, reason })),
          );
    if (!fetchImplResult.ok) {
      return fetchImplResult;
    }
    const fetchImpl = fetchImplResult.fetchImpl;

    const checksumsUrl = cliReleaseAssetUrl(
      input.appVersion,
      CLI_RELEASE_CHECKSUMS_FILE,
      input.releaseBaseUrl,
    );
    const checksumResult = yield* fetchReleaseChecksums(
      fetchImpl,
      checksumsUrl,
      archiveFileName,
    ).pipe(
      Effect.map((sha256) => ({ ok: true as const, sha256 })),
      Effect.catch((reason) => Effect.succeed({ ok: false as const, reason })),
    );
    if (!checksumResult.ok) {
      return checksumResult;
    }

    const expectedSha256 = checksumResult.sha256;
    const runtimeId = `sha256-${expectedSha256}`;

    // Skip downloading the archive if this exact runtime is already installed in the distro.
    if (expectedSha256 !== cachedSha256) {
      const existingRoot = yield* input.checkReady(runtimeId);
      if (Option.isSome(existingRoot)) {
        yield* persistReceiptAndPruneCache(cacheDir, receiptFileName, expectedSha256).pipe(
          Effect.ignore,
        );
        return { ok: true, linuxAppRoot: existingRoot.value, runtimeId } as const;
      }
    }

    const archiveUrl = cliReleaseAssetUrl(input.appVersion, archiveFileName, input.releaseBaseUrl);
    yield* Effect.logInfo("Downloading WSL runtime archive on demand.", {
      distro: input.distro,
      archiveFileName,
      archiveUrl,
    });

    const mkCacheDir = yield* fs.makeDirectory(cacheDir, { recursive: true }).pipe(
      Effect.as({ ok: true as const }),
      Effect.catch((error) =>
        Effect.succeed({
          ok: false as const,
          reason: `Could not create WSL runtime cache directory ${cacheDir}: ${error.message}`,
        }),
      ),
    );
    if (!mkCacheDir.ok) return mkCacheDir;

    const tempArchivePath = path.join(
      cacheDir,
      `.${archiveFileName}.${NodeCrypto.randomBytes(6).toString("hex")}.tmp`,
    );

    const downloaded = yield* streamArchiveToFile({
      fetchImpl,
      archiveUrl,
      archiveFileName,
      destinationPath: tempArchivePath,
    }).pipe(
      Effect.map((actualSha256) => ({ ok: true as const, actualSha256 })),
      Effect.catch((reason) => Effect.succeed({ ok: false as const, reason })),
      Effect.flatMap((result) => {
        if (!result.ok) return Effect.succeed(result);
        if (result.actualSha256 !== expectedSha256) {
          return Effect.succeed({
            ok: false as const,
            reason: `Downloaded WSL runtime ${archiveFileName} failed SHA-256 verification (expected ${expectedSha256}, got ${result.actualSha256}).`,
          });
        }
        return input
          .installArchive({
            windowsPath: tempArchivePath,
            runtimeId,
            sha256: expectedSha256,
          })
          .pipe(
            Effect.map((installed) =>
              installed.ok
                ? { ok: true as const, linuxAppRoot: installed.linuxAppRoot, runtimeId }
                : installed,
            ),
          );
      }),
      Effect.ensuring(fs.remove(tempArchivePath, { force: true }).pipe(Effect.ignore)),
    );

    if (downloaded.ok) {
      yield* persistReceiptAndPruneCache(cacheDir, receiptFileName, expectedSha256).pipe(
        Effect.ignore,
      );
      yield* Effect.logInfo("Installed downloaded WSL runtime into distro.", {
        distro: input.distro,
        runtimeId,
      });
    }

    return downloaded;
  },
);
