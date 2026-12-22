import {
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  EnvironmentHttpApi,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import {
  annotateEnvironmentRequest,
  failEnvironmentInternal,
  failEnvironmentInvalidRequest,
  requireEnvironmentScope,
} from "../auth/http.ts";
import * as Memory from "./Memory.ts";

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
    return handlers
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
          const result = yield* memory
            .journal(payload)
            .pipe(Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)));
          if (!result) return yield* failEnvironmentInvalidRequest("invalid_command");
          return result;
        }),
      );
  }),
).pipe(Layer.provide(Memory.layer));
