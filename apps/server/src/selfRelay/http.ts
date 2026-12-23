import {
  AuthAccessWriteScope,
  AuthSettingsWriteScope,
  EnvironmentHttpApi,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import {
  annotateEnvironmentRequest,
  failEnvironmentInternal,
  failEnvironmentInvalidRequest,
  requireEnvironmentScope,
} from "../auth/http.ts";
import * as SelfRelayService from "./SelfRelayService.ts";

const guardRead = Effect.fnUntraced(function* (name: string) {
  yield* annotateEnvironmentRequest(name);
  yield* requireEnvironmentScope(AuthSettingsWriteScope);
});

const guardWrite = Effect.fnUntraced(function* (name: string) {
  yield* annotateEnvironmentRequest(name);
  yield* requireEnvironmentScope(AuthSettingsWriteScope);
  yield* requireEnvironmentScope(AuthAccessWriteScope);
});

export const layer = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "selfRelay",
  Effect.fnUntraced(function* (handlers) {
    const relay = yield* SelfRelayService.SelfRelayService;
    return handlers
      .handle(
        "status",
        Effect.fn("environment.selfRelay.status")(function* ({ endpoint }) {
          yield* guardRead(endpoint.identifier);
          return yield* relay.getStatus;
        }),
      )
      .handle(
        "configure",
        Effect.fn("environment.selfRelay.configure")(function* ({ endpoint, payload }) {
          yield* guardWrite(endpoint.identifier);
          return yield* relay.configure(payload).pipe(
            Effect.catchTags({
              SelfRelayInvalidConfigError: () => failEnvironmentInvalidRequest("invalid_command"),
              SelfRelayOperationError: (cause) => failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "sync",
        Effect.fn("environment.selfRelay.sync")(function* ({ endpoint }) {
          yield* guardWrite(endpoint.identifier);
          return yield* relay.syncNow().pipe(
            Effect.catchTags({
              SelfRelayInvalidConfigError: () => failEnvironmentInvalidRequest("invalid_command"),
            }),
          );
        }),
      )
      .handle(
        "generateSyncKey",
        Effect.fn("environment.selfRelay.generateSyncKey")(function* ({ endpoint }) {
          yield* guardWrite(endpoint.identifier);
          return yield* relay.generateSyncKey().pipe(
            Effect.catchTags({
              SelfRelayOperationError: (cause) => failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      )
      .handle(
        "getSyncKey",
        Effect.fn("environment.selfRelay.getSyncKey")(function* ({ endpoint }) {
          yield* guardWrite(endpoint.identifier);
          return yield* relay.getSyncKey;
        }),
      )
      .handle(
        "rotateRoute",
        Effect.fn("environment.selfRelay.rotateRoute")(function* ({ endpoint }) {
          yield* guardWrite(endpoint.identifier);
          return yield* relay.rotateRoute().pipe(
            Effect.catchTags({
              SelfRelayOperationError: (cause) => failEnvironmentInternal("internal_error", cause),
            }),
          );
        }),
      );
  }),
);
