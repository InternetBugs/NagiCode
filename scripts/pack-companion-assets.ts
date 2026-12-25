#!/usr/bin/env node
// oxlint-disable effecttsgo/node-builtin-import -- synchronous SHA-256 and CRC-32 hashing for deterministic ZIP packaging

import * as NodeCrypto from "node:crypto";
import * as NodeZlib from "node:zlib";

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { fromJsonStringPretty } from "@t3tools/shared/schemaJson";

const encodePrettyJson = Schema.encodeEffect(fromJsonStringPretty(Schema.Unknown));

type BuiltInId = "iroha" | "hare" | "ibuki" | "mari";
type PackTier = "standard" | "hd";

interface CharacterSpec {
  readonly id: BuiltInId;
  readonly version: string;
  readonly tiers: ReadonlyArray<PackTier>;
  readonly actions: Readonly<Record<string, string>>;
}

const CHARACTER_SPECS: ReadonlyArray<CharacterSpec> = [
  {
    id: "iroha",
    version: "1",
    tiers: ["hd"],
    actions: {
      idle: "idle.mp4",
      thinking: "thinking.mp4",
      reading: "laptop.mp4",
      coding: "laptop.mp4",
      searching: "laptop.mp4",
      running: "laptop.mp4",
      waiting: "waiting.mp4",
      success: "success.mp4",
      failed: "failed.mp4",
      happy: "happy.mp4",
      sleepy: "sleepy.mp4",
      sleeping: "sleeping.mp4",
    },
  },
  {
    id: "hare",
    version: "1",
    tiers: ["standard", "hd"],
    actions: {
      idle: "idle.mp4",
      thinking: "thinking.mp4",
      reading: "tablet.mp4",
      coding: "tablet.mp4",
      searching: "tablet.mp4",
      running: "tablet.mp4",
      waiting: "waiting.mp4",
      success: "success.mp4",
      failed: "failed.mp4",
      happy: "happy.mp4",
      sleepy: "sleepy.mp4",
      sleeping: "sleeping.mp4",
    },
  },
  {
    id: "ibuki",
    version: "1",
    tiers: ["standard", "hd"],
    actions: {
      idle: "idle.mp4",
      thinking: "thinking.mp4",
      reading: "board.mp4",
      coding: "board.mp4",
      searching: "board.mp4",
      running: "board.mp4",
      waiting: "waiting.mp4",
      success: "success.mp4",
      failed: "failed.mp4",
      happy: "happy.mp4",
      sleepy: "sleepy.mp4",
      sleeping: "sleeping.mp4",
    },
  },
  {
    id: "mari",
    version: "1",
    tiers: ["standard", "hd"],
    actions: {
      idle: "idle.mp4",
      thinking: "thinking.mp4",
      reading: "book.mp4",
      coding: "board.mp4",
      searching: "book.mp4",
      running: "board.mp4",
      waiting: "waiting.mp4",
      success: "success.mp4",
      failed: "failed.mp4",
      happy: "happy.mp4",
      sleepy: "sleepy.mp4",
      sleeping: "sleeping.mp4",
    },
  },
];

const BITRATE_LIMIT_BPS: Record<PackTier, number> = {
  standard: 550_000,
  hd: 1_150_000,
};

export class CompanionPackBuildError extends Schema.TaggedError<CompanionPackBuildError>()(
  "CompanionPackBuildError",
  {
    stage: Schema.String,
    detail: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Companion pack build failed during ${this.stage}: ${this.detail}`;
  }
}

interface ZipEntry {
  readonly name: string;
  readonly data: Uint8Array;
}

// Store-only ZIP writer: H.264 MP4s are already compressed, and deterministic headers keep SHA-256 stable.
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

const probeBitrate = Effect.fn("packCompanionAssets.probeBitrate")(function* (filePath: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* spawner
    .string(
      ChildProcess.make("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=bit_rate",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ]),
    )
    .pipe(
      Effect.mapError(
        (cause) =>
          new CompanionPackBuildError({
            stage: "probe",
            detail: `ffprobe failed for ${filePath}`,
            cause,
          }),
      ),
    );
  const parsed = Number.parseInt(output.trim(), 10);
  return Number.isFinite(parsed) ? parsed : 0;
});

const optimizeVideo = Effect.fn("packCompanionAssets.optimizeVideo")(function* (
  inputPath: string,
  outputPath: string,
  tier: PackTier,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const crf = tier === "hd" ? "25" : "25";
  const maxrate = tier === "hd" ? "1100k" : "480k";
  const bufsize = tier === "hd" ? "2200k" : "960k";
  const exitCode = yield* spawner
    .exitCode(
      ChildProcess.make("ffmpeg", [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        inputPath,
        "-vf",
        "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv",
        "-c:v",
        "libx264",
        "-profile:v",
        "high",
        "-level",
        "4.0",
        "-pix_fmt",
        "yuv420p",
        "-tune",
        "animation",
        "-crf",
        crf,
        "-maxrate",
        maxrate,
        "-bufsize",
        bufsize,
        "-preset",
        "slow",
        "-g",
        "120",
        "-movflags",
        "+faststart",
        outputPath,
      ]),
    )
    .pipe(
      Effect.mapError(
        (cause) =>
          new CompanionPackBuildError({
            stage: "encode",
            detail: `ffmpeg failed for ${inputPath}`,
            cause,
          }),
      ),
    );
  if (exitCode !== 0) {
    return yield* new CompanionPackBuildError({
      stage: "encode",
      detail: `ffmpeg exited with code ${exitCode} for ${inputPath}`,
    });
  }
});

interface ManifestEntry {
  readonly companionId: BuiltInId;
  readonly tier: PackTier;
  readonly version: string;
  readonly tag: string;
  readonly fileName: string;
  readonly size: number;
  readonly sha256: string;
  readonly actions: Readonly<Record<string, string>>;
}

const packCompanionAssets = Effect.fn("packCompanionAssets")(function* (options: {
  readonly sourceRoot: string;
  readonly outputDir: string;
  readonly tag: string;
  readonly optimize: boolean;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const workDir = path.join(options.outputDir, "_optimized");
  yield* fs.makeDirectory(options.outputDir, { recursive: true });
  if (options.optimize) {
    yield* fs.makeDirectory(workDir, { recursive: true });
  }

  const manifest: Array<ManifestEntry> = [];

  for (const spec of CHARACTER_SPECS) {
    const uniqueFiles = Array.from(new Set(Object.values(spec.actions))).sort();

    for (const tier of spec.tiers) {
      const sourceDir =
        tier === "hd"
          ? path.join(options.sourceRoot, spec.id, "large")
          : path.join(options.sourceRoot, spec.id);

      const entries: Array<ZipEntry> = [];
      const packJson = yield* encodePrettyJson({
        schemaVersion: 1,
        companionId: spec.id,
        tier,
        version: spec.version,
        actions: spec.actions,
      });
      entries.push({ name: "pack.json", data: Buffer.from(`${packJson}\n`, "utf8") });

      for (const fileName of uniqueFiles) {
        const inputPath = path.join(sourceDir, fileName);
        let finalPath = inputPath;
        if (options.optimize) {
          const bitrate = yield* probeBitrate(inputPath);
          if (bitrate > BITRATE_LIMIT_BPS[tier]) {
            const optimizedPath = path.join(workDir, `${spec.id}-${tier}-${fileName}`);
            yield* Console.log(
              `[pack] Optimizing ${spec.id}/${tier}/${fileName} (${Math.round(bitrate / 1000)} kbps)...`,
            );
            yield* optimizeVideo(inputPath, optimizedPath, tier);
            const [origStat, nextStat] = yield* Effect.all([
              fs.stat(inputPath),
              fs.stat(optimizedPath),
            ]);
            if (nextStat.size < origStat.size) {
              finalPath = optimizedPath;
              yield* Console.log(
                `[pack]   ${Math.round(Number(origStat.size) / 1024)} KB -> ${Math.round(Number(nextStat.size) / 1024)} KB`,
              );
            }
          }
        }
        const data = yield* fs.readFile(finalPath);
        entries.push({ name: fileName, data });
      }

      const zipBytes = buildStoredZip(entries);
      const fileName = `${spec.id}-${tier}-v${spec.version}.zip`;
      const outPath = path.join(options.outputDir, fileName);
      yield* fs.writeFile(outPath, zipBytes);
      const sha256 = NodeCrypto.createHash("sha256").update(zipBytes).digest("hex");

      manifest.push({
        companionId: spec.id,
        tier,
        version: spec.version,
        tag: options.tag,
        fileName,
        size: zipBytes.length,
        sha256,
        actions: spec.actions,
      });

      yield* Console.log(
        `[pack] Wrote ${fileName} (${(zipBytes.length / (1024 * 1024)).toFixed(2)} MB, sha256=${sha256.slice(0, 12)}...)`,
      );
    }
  }

  if (options.optimize) {
    yield* fs.remove(workDir, { recursive: true, force: true }).pipe(Effect.ignore);
  }

  const manifestPath = path.join(options.outputDir, "manifest.json");
  const manifestJson = yield* encodePrettyJson({
    schemaVersion: 1,
    tag: options.tag,
    packs: manifest,
  });
  yield* fs.writeFileString(manifestPath, `${manifestJson}\n`);
  yield* Console.log(`[pack] Wrote ${manifestPath} (${manifest.length} packs)`);
});

const command = Command.make(
  "pack-companion-assets",
  {
    source: Flag.String("source").pipe(
      Flag.withDescription("Root directory holding companion artwork folders."),
      Flag.optional,
    ),
    out: Flag.String("out").pipe(
      Flag.withDescription("Output directory for generated ZIP packs and manifest.json."),
    ),
    tag: Flag.String("tag").pipe(
      Flag.withDescription("Release tag recorded in manifest.json."),
      Flag.withDefault("packs-v1"),
    ),
    optimize: Flag.Boolean("optimize").pipe(
      Flag.withDescription("Re-encode oversized MP4 clips above target bitrate before packing."),
      Flag.withDefault(true),
    ),
  },
  Effect.fnUntraced(function* ({ source, out, tag, optimize }) {
    const path = yield* Path.Path;
    const repoRoot = yield* path.fromFileUrl(new URL("..", import.meta.url));
    const sourceRoot = Option.isSome(source)
      ? path.resolve(source.value)
      : path.join(repoRoot, "apps/web/src/components/companion");
    yield* packCompanionAssets({
      sourceRoot,
      outputDir: path.resolve(out),
      tag,
      optimize,
    });
  }),
);

if (import.meta.main) {
  Command.run(command, { version: "1.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
