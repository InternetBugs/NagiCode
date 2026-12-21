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
import * as Artwork from "./Artwork.ts";
import * as Channels from "./Channels.ts";

const guard = Effect.fnUntraced(function* (name: string) {
  yield* annotateEnvironmentRequest(name);
  yield* requireEnvironmentScope(AuthSettingsWriteScope);
  yield* requireEnvironmentScope(AuthProvidersManageScope);
});
const fail = (cause: Channels.ChannelError) => failEnvironmentInternal("internal_error", cause);
export const layer = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "companion",
  Effect.fnUntraced(function* (handlers) {
    const channels = yield* Channels.Channels;
    const artwork = yield* Artwork.Artwork;
    return handlers
      .handle(
        "channels",
        Effect.fn("environment.companion.channels")(function* ({ endpoint }) {
          yield* guard(endpoint.identifier);
          return yield* channels.list().pipe(Effect.catch(fail));
        }),
      )
      .handle(
        "configure",
        Effect.fn("environment.companion.configure")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          return yield* channels.configure(payload).pipe(
            Effect.catch(
              Effect.fnUntraced(function* (cause) {
                if (cause.reason === "configuration")
                  return yield* failEnvironmentInvalidRequest("invalid_command");
                return yield* fail(cause);
              }),
            ),
          );
        }),
      )
      .handle(
        "generate",
        Effect.fn("environment.companion.generate")(function* ({ endpoint, payload }) {
          yield* guard(endpoint.identifier);
          return yield* artwork.generate(payload).pipe(
            Effect.timeout("4 minutes"),
            Effect.orElseSucceed(() => ({ format: "failed" as const, data: "" })),
          );
        }),
      );
  }),
).pipe(Layer.provide(Artwork.layer), Layer.provide(Channels.layer));
