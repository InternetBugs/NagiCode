import * as Schema from "effect/Schema";

export const CompanionFeature = Schema.Literals(["portrait", "memory", "embedding"]);
export type CompanionFeature = typeof CompanionFeature.Type;
export const CompanionAction = Schema.Literals([
  "idle",
  "thinking",
  "reading",
  "coding",
  "searching",
  "running",
  "waiting",
  "success",
  "failed",
  "happy",
  "sleepy",
  "sleeping",
]);
export type CompanionAction = typeof CompanionAction.Type;
export const CompanionChannel = Schema.Struct({
  feature: CompanionFeature,
  baseUrl: Schema.String.check(Schema.isMaxLength(512)),
  model: Schema.String.check(Schema.isMaxLength(150)),
});
export type CompanionChannel = typeof CompanionChannel.Type;
export const CompanionConfigure = Schema.Struct({
  ...CompanionChannel.fields,
  key: Schema.optionalKey(Schema.RedactedFromValue(Schema.String.check(Schema.isMaxLength(4096)))),
  remove: Schema.optionalKey(Schema.Boolean),
});
export type CompanionConfigure = typeof CompanionConfigure.Type;
export const CompanionArtwork = Schema.Struct({
  action: Schema.Union([CompanionAction, Schema.Literal("reference")]),
  description: Schema.String.check(Schema.isMaxLength(1500)),
  references: Schema.Array(
    Schema.String.check(
      Schema.isMaxLength(350000),
      Schema.isPattern(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/),
    ),
  ).check(Schema.isMaxLength(3)),
  mode: Schema.Literals(["auto", "frames", "static"]),
});
export type CompanionArtwork = typeof CompanionArtwork.Type;
export const CompanionArtworkResult = Schema.Struct({
  format: Schema.Literals([
    "gif",
    "frames",
    "static",
    "unauthorized",
    "missing",
    "limited",
    "failed",
  ]),
  data: Schema.String,
});
export type CompanionArtworkResult = typeof CompanionArtworkResult.Type;
