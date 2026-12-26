import { CompanionPortraitContentType } from "@t3tools/contracts";
import { imageMimeTypeFromBytes } from "@t3tools/shared/image";
import { readImageDimensions } from "@t3tools/shared/imageDimensions";
import { isNetworkPath } from "@t3tools/shared/path";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { openMediaFile, readMediaFileHeader } from "../assets/MediaFile.ts";
import { CompanionPortraitInvalidError, MAX_PORTRAIT_BYTES } from "./Portraits.ts";

const invalid = (reason: string) => new CompanionPortraitInvalidError({ reason });
const isSupported = Schema.is(CompanionPortraitContentType);

export const MAX_PORTRAIT_POSTER_BYTES = 1_450_000;

function videoType(bytes: Uint8Array) {
  const header = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.length < 32) return null;
  if (header.readUInt32BE() === 0x1a45dfa3 && header.subarray(0, 256).includes("webm")) {
    return "video/webm";
  }
  if (
    header.toString("ascii", 4, 8) === "ftyp" &&
    header.includes("vide") &&
    header.includes("moov")
  ) {
    return "video/mp4";
  }
  return null;
}

export const validatePortraitBytes = Effect.fn("companion.portraits.validateBytes")(function* (
  bytes: Uint8Array,
  kind: "portrait" | "poster" | "sheet" | "preview",
) {
  const maxBytes =
    kind === "poster"
      ? 1024 * 1024
      : kind === "preview"
        ? MAX_PORTRAIT_POSTER_BYTES
        : MAX_PORTRAIT_BYTES;
  if (bytes.length === 0 || bytes.length > maxBytes) {
    return yield* invalid(
      kind === "poster" || kind === "preview"
        ? "use a poster up to 1 MiB"
        : "use a nonempty file up to 16 MiB",
    );
  }
  const contentType = imageMimeTypeFromBytes(bytes);
  if (!isSupported(contentType)) {
    const video = kind === "portrait" ? videoType(bytes) : null;
    if (video) return { bytes, contentType: video } as const;
    return yield* invalid("expected PNG, JPEG, GIF, WebP or a playable MP4/WebM video");
  }
  const dimensions = readImageDimensions(bytes);
  if (!dimensions || dimensions.width * dimensions.height > 16_777_216) {
    return yield* invalid("expected a valid image up to 16 megapixels");
  }
  if (kind === "sheet" && (dimensions.width % 2 || dimensions.height % 2)) {
    return yield* invalid("a 2×2 sheet needs even width and height");
  }
  if (kind === "poster" && contentType === "image/gif") return yield* invalid("use a still poster");
  return { bytes, contentType };
});

const readLocalFile = Effect.fn("companion.portraits.readLocalFile")(
  function* (filePath: string, poster: boolean) {
    const path = yield* Path.Path;
    if (!path.isAbsolute(filePath) || isNetworkPath(filePath)) {
      return yield* invalid("use an absolute local file path on the NagiCode host");
    }
    const fs = yield* FileSystem.FileSystem;
    const canonical = yield* fs.realPath(filePath);
    if (isNetworkPath(canonical)) return yield* invalid("network paths are unsupported");
    const file = yield* openMediaFile(canonical);
    if (!file) return yield* invalid("expected a regular file");
    if (file.info.size <= 0n || file.info.size > (poster ? 1024 * 1024 : MAX_PORTRAIT_BYTES)) {
      return yield* invalid(
        poster ? "use a poster up to 1 MiB" : "use a nonempty file up to 16 MiB",
      );
    }
    const bytes = yield* readMediaFileHeader(canonical, file, Number(file.info.size));
    if (BigInt(bytes.length) !== file.info.size)
      return yield* invalid("file changed during import");
    return bytes;
  },
  Effect.scoped,
  Effect.mapError((error) =>
    error._tag === "CompanionPortraitInvalidError"
      ? error
      : invalid("could not read the file on this host"),
  ),
);

const readArt = Effect.fn("companion.portraits.readArt")(function* (
  filePath: string,
  kind: "portrait" | "poster" | "sheet",
) {
  const bytes = yield* readLocalFile(filePath, kind === "poster");
  return yield* validatePortraitBytes(bytes, kind);
});

export const readGeneratedPortrait = Effect.fn("companion.portraits.readGeneratedPortrait")(
  function* (filePath: string, sheet: boolean, posterPath: string | undefined) {
    const art = yield* readArt(filePath, sheet ? "sheet" : "portrait");
    const poster = posterPath ? yield* readArt(posterPath, "poster") : null;
    const preview = poster
      ? `data:${poster.contentType};base64,${Buffer.from(poster.bytes).toString("base64")}`
      : "";
    return { ...art, preview, sheet };
  },
);
