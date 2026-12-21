import type { CompanionAction, CompanionArtwork, CompanionArtworkResult } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Channels from "./Channels.ts";

const poses: Record<CompanionAction, string> = {
  idle: "Relaxed, breathing and blinking slowly.",
  thinking: "Head tilted and one finger at the chin, pondering a problem.",
  reading: "Reading a small open book, turning the page.",
  coding: "Concentrating and typing on a compact keyboard.",
  searching: "Peering through a magnifying glass, looking around.",
  running: "Watching a tiny terminal screen attentively.",
  waiting: "Raising one hand to ask a question, expectant.",
  success: "Smiling with relief and giving a thumbs up.",
  failed: "Frowning slightly, taking a steadying breath.",
  happy: "Smiling brightly with a delighted little wave.",
  sleepy: "Covering a gentle yawn with one hand.",
  sleeping: "Head resting on folded arms, eyes closed, breathing softly.",
};
const decodeImage = Schema.decodeUnknownOption(
  Schema.Struct({
    data: Schema.Array(
      Schema.Struct({ b64_json: Schema.String.check(Schema.isMaxLength(22369624)) }),
    ),
  }),
);
const unsupported = Schema.decodeUnknownOption(
  Schema.Struct({ error: Schema.Struct({ message: Schema.String }) }),
);

export function artworkRequest(
  input: CompanionArtwork,
  model: string,
  mode: CompanionArtwork["mode"],
) {
  const reference = input.action === "reference";
  const prompt = [
    "Create a polished waist-up character portrait for a coding assistant. Center the face in the upper third, fit all hair and hands, simple clean background, no text, no UI.",
    input.description,
    reference
      ? "Produce one neutral standard model portrait."
      : "Keep the reference character's exact facial features, hair, clothing, palette and art style. " +
        poses[input.action],
    mode === "frames"
      ? "Make a 2 by 2 sprite sheet, four equally sized square frames of the motion in reading order. No gutters or borders. Identical framing and scale."
      : mode === "auto"
        ? "A subtle seamless loop. Camera locked. Return to the starting pose."
        : "One still illustration.",
  ].join("\n");
  const fields = {
    model,
    prompt,
    ...(mode === "auto" ? { output_format: "gif", frame_count: 9, frame_duration_ms: 200 } : {}),
  };
  if (!input.references.length) return { path: "/images/generations", body: fields };
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
  for (const [index, data] of input.references.entries()) {
    const mime = data.slice(5, data.indexOf(";"));
    const bytes = Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
    body.append(
      "image[]",
      new Blob([bytes], { type: mime }),
      "reference-" + index + "." + mime.slice(6),
    );
  }
  return { path: "/images/edits", body };
}

const make = Effect.gen(function* () {
  const channels = yield* Channels.Channels;
  const permits = yield* Semaphore.make(1);
  const generate = Effect.fn("CompanionArtwork.generate")(function* (
    input: CompanionArtwork,
  ): Effect.fn.Return<CompanionArtworkResult, Channels.ChannelError> {
    const channel = yield* channels.get("portrait");
    if (!channel) return { format: "missing", data: "" };
    const modes: CompanionArtwork["mode"][] =
      input.action === "reference" || input.mode === "static"
        ? ["static"]
        : input.mode === "frames"
          ? ["frames", "static"]
          : ["auto", "frames", "static"];
    for (const mode of modes) {
      const { path, body } = artworkRequest(input, channel.model, mode);
      const { status, json } = yield* channels.post(channel, path, body);
      if (status === 401 || status === 403) return { format: "unauthorized", data: "" };
      if (status === 429) return { format: "limited", data: "" };
      if (status === 400 || status === 422) {
        const message = Option.getOrNull(unsupported(json))?.error.message ?? "";
        if (
          mode === "auto" &&
          /gif|animat|output_format|frame_count|frame_duration|unsupported parameter/i.test(message)
        )
          continue;
        if (mode === "frames" && /sprite|frames|grid/i.test(message)) continue;
      }
      if (status < 200 || status >= 300) break;
      const raw = Option.getOrNull(decodeImage(json))?.data[0]?.b64_json;
      if (!raw) break;
      const mime = raw.startsWith("R0lGOD")
        ? "gif"
        : raw.startsWith("iVBOR")
          ? "png"
          : raw.startsWith("/9j/")
            ? "jpeg"
            : raw.startsWith("UklGR")
              ? "webp"
              : null;
      if (!mime) break;
      return {
        format: mime === "gif" ? "gif" : mode === "frames" ? "frames" : "static",
        data: "data:image/" + mime + ";base64," + raw,
      };
    }
    return { format: "failed", data: "" };
  }, permits.withPermits(1));
  return { generate };
});
export class Artwork extends Context.Service<Artwork, Effect.Success<typeof make>>()(
  "t3/companion/Artwork",
) {}
export const layer = Layer.effect(Artwork, make);
