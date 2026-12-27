import {
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  EnvironmentCompanionBundleBodyLimit,
  EnvironmentCompanionPackBodyLimit,
  EnvironmentHttpApi,
  EnvironmentPortraitBodyLimit,
  MAX_COMPANION_BUNDLE_BYTES,
} from "@t3tools/contracts";
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import {
  annotateEnvironmentRequest,
  failEnvironmentInternal,
  failEnvironmentInvalidRequest,
  failEnvironmentNotFound,
  requireEnvironmentScope,
} from "../auth/http.ts";
import * as CharacterBundle from "./CharacterBundle.ts";
import * as Memory from "./Memory.ts";
import * as PackStore from "./PackStore.ts";
import * as Portraits from "./Portraits.ts";

const MAX_PORTRAIT_BODY_BYTES = 32 * 1024 * 1024;
const portraitBodyLimit = Layer.succeed(EnvironmentPortraitBodyLimit, (effect) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (Number(request.headers["content-length"]) > MAX_PORTRAIT_BODY_BYTES)
      return yield* failEnvironmentInvalidRequest("invalid_command");
    return yield* effect.pipe(
      Effect.provideService(HttpServerRequest.MaxBodySize, ByteSize.bytes(MAX_PORTRAIT_BODY_BYTES)),
    );
  }),
);

const packBodyLimit = Layer.succeed(EnvironmentCompanionPackBodyLimit, (effect) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (Number(request.headers["content-length"]) > PackStore.MAX_COMPANION_PACK_BYTES)
      return yield* failEnvironmentInvalidRequest("invalid_command");
    return yield* effect.pipe(
      Effect.provideService(
        HttpServerRequest.MaxBodySize,
        ByteSize.bytes(PackStore.MAX_COMPANION_PACK_BYTES),
      ),
    );
  }),
);

const bundleBodyLimit = Layer.succeed(EnvironmentCompanionBundleBodyLimit, (effect) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (Number(request.headers["content-length"]) > MAX_COMPANION_BUNDLE_BYTES)
      return yield* failEnvironmentInvalidRequest("invalid_command");
    return yield* effect.pipe(
      Effect.provideService(
        HttpServerRequest.MaxBodySize,
        ByteSize.bytes(MAX_COMPANION_BUNDLE_BYTES),
      ),
    );
  }),
);

const guard = Effect.fnUntraced(function* (name: string) {
  yield* annotateEnvironmentRequest(name);
  yield* requireEnvironmentScope(AuthSettingsWriteScope);
  yield* requireEnvironmentScope(AuthProvidersManageScope);
});

export const layer = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "companion",
  Effect.fnUntraced(function* (handlers) {
    const memory = yield* Memory.Memory;
    const portraits = yield* Portraits.Portraits;
    const packs = yield* PackStore.PackStore;
    const bundles = yield* CharacterBundle.CharacterBundle;
    return handlers
      .handle(
        "roster",
        Effect.fn("environment.companion.roster")(function* ({ endpoint, payload }) {
          yield* annotateEnvironmentRequest(endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          return yield* memory
            .roster(payload.threadId)
            .pipe(Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)));
        }),
      )
      .handle(
        "mention",
        Effect.fn("environment.companion.mention")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          return yield* memory
            .mention(payload)
            .pipe(Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)));
        }),
      )
      .handle(
        "team",
        Effect.fn("environment.companion.team")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          const result = yield* memory
            .team(payload)
            .pipe(Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)));
          if (!result) return yield* failEnvironmentInvalidRequest("invalid_command");
          return result;
        }),
      )
      .handle(
        "preferences",
        Effect.fn("environment.companion.preferences")(function* ({ endpoint }) {
          yield* guard(endpoint.identifier);
          return yield* memory.preferences.pipe(
            Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)),
          );
        }),
      )
      .handle(
        "journal",
        Effect.fn("environment.companion.journal")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          if (
            payload.type === "history" ||
            payload.type === "import" ||
            (payload.type === "diary" && payload.action === "generate")
          ) {
            yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          }
          const result = yield* memory
            .journal(payload)
            .pipe(Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)));
          if (!result) return yield* failEnvironmentInvalidRequest("invalid_command");
          return result;
        }),
      )
      .handle(
        "greetings",
        Effect.fn("environment.companion.greetings")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          return yield* memory.generateGreetings(payload).pipe(
            Effect.catchTags({
              CompanionGreetingsEmptyError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionGreetingsGenerationError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "reaction",
        Effect.fn("environment.companion.reaction")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          if (payload.threadId !== undefined)
            yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          return yield* memory.generateReaction(payload).pipe(
            Effect.catchTags({
              CompanionReactionEmptyError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionReactionGenerationError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "portraits",
        Effect.fn("environment.companion.portraits")(function* ({ endpoint }) {
          yield* guard(endpoint.identifier);
          return yield* portraits
            .list()
            .pipe(Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)));
        }),
      )
      .handle(
        "portrait",
        Effect.fn("environment.companion.portrait")(function* ({ endpoint, params }) {
          yield* guard(endpoint.identifier);
          const portrait = yield* portraits.read(params.companionId, params.action).pipe(
            Effect.catchTags({
              CompanionPortraitNotFoundError: () => failEnvironmentNotFound("portrait_not_found"),
              CompanionPortraitStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
          return portrait.bytes;
        }),
      )
      .handle(
        "uploadPortrait",
        Effect.fn("environment.companion.uploadPortrait")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          return yield* portraits.upload(payload).pipe(
            Effect.catchTags({
              CompanionPortraitInvalidError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionPortraitStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "deletePortrait",
        Effect.fn("environment.companion.deletePortrait")(function* ({ endpoint, params }) {
          yield* guard(endpoint.identifier);
          yield* portraits.remove(params.companionId, params.action).pipe(
            Effect.catchTags({
              CompanionPortraitInvalidError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionPortraitStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "deletePortraits",
        Effect.fn("environment.companion.deletePortraits")(function* ({ endpoint, params }) {
          yield* guard(endpoint.identifier);
          yield* portraits.removeCompanion(params.companionId).pipe(
            Effect.catchTags({
              CompanionPortraitInvalidError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionPortraitStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "packs",
        Effect.fn("environment.companion.packs")(function* ({ endpoint }) {
          yield* annotateEnvironmentRequest(endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          return yield* packs
            .list()
            .pipe(Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)));
        }),
      )
      .handle(
        "installPack",
        Effect.fn("environment.companion.installPack")(function* ({ endpoint, params }) {
          yield* guard(endpoint.identifier);
          return yield* packs.install(params.companionId, params.tier).pipe(
            Effect.catchTags({
              CompanionPackNotFoundError: () => failEnvironmentNotFound("pack_not_found"),
              CompanionPackInvalidError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionPackStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "importPack",
        Effect.fn("environment.companion.importPack")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          return yield* packs.importZip(payload).pipe(
            Effect.catchTags({
              CompanionPackInvalidError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionPackStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "updatePackSource",
        Effect.fn("environment.companion.updatePackSource")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          return yield* packs.updateSource(payload.baseUrl).pipe(
            Effect.catchTags({
              CompanionPackInvalidError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionPackStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "deletePack",
        Effect.fn("environment.companion.deletePack")(function* ({ endpoint, params }) {
          yield* guard(endpoint.identifier);
          return yield* packs.remove(params.companionId, params.tier).pipe(
            Effect.catchTags({
              CompanionPackInvalidError: () => failEnvironmentInvalidRequest("invalid_command"),
              CompanionPackStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "packFile",
        Effect.fn("environment.companion.packFile")(function* ({ endpoint, params }) {
          yield* annotateEnvironmentRequest(endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          return yield* packs.readFile(params.companionId, params.tier, params.file).pipe(
            Effect.catchTags({
              CompanionPackNotFoundError: () => failEnvironmentNotFound("pack_not_found"),
              CompanionPackStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "exportCharacter",
        Effect.fn("environment.companion.exportCharacter")(function* ({ endpoint, params }) {
          yield* guard(endpoint.identifier);
          return yield* bundles.exportCharacter(params.companionId).pipe(
            Effect.catchTags({
              CompanionCharacterNotFoundError: () => failEnvironmentNotFound("companion_not_found"),
              CompanionCharacterBundleInvalidError: () =>
                failEnvironmentInvalidRequest("invalid_command"),
              CompanionCharacterBundleStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "importCharacter",
        Effect.fn("environment.companion.importCharacter")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          return yield* bundles.importCharacter(payload).pipe(
            Effect.catchTags({
              CompanionCharacterBundleInvalidError: () =>
                failEnvironmentInvalidRequest("invalid_command"),
              CompanionCharacterBundleStorageError: (cause) =>
                failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      );
  }),
).pipe(
  Layer.provide(CharacterBundle.layer),
  Layer.provide(
    Layer.mergeAll(
      Memory.layer,
      Portraits.layer,
      PackStore.layer,
      portraitBodyLimit,
      packBodyLimit,
      bundleBodyLimit,
    ),
  ),
);
