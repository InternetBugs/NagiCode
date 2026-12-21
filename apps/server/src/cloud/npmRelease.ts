import {
  ServerNpmReleaseError,
  ServerNpmReleaseInput,
  type ServerNpmRelease,
} from "@t3tools/contracts";
import { CLI_RELEASE_REPOSITORY } from "@t3tools/shared/cliRelease";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { HttpClient } from "effect/http";

const decodeInput = Schema.decodeUnknownEffect(ServerNpmReleaseInput);
const decodeRelease = Schema.decodeUnknownOption(
  Schema.Struct({
    tag_name: Schema.String,
    draft: Schema.Boolean,
    prerelease: Schema.Boolean,
    body: Schema.NullOr(Schema.String),
  }),
);

export class NpmRelease extends Context.Service<
  NpmRelease,
  {
    readonly get: (
      input: ServerNpmReleaseInput,
    ) => Effect.Effect<ServerNpmRelease | null, ServerNpmReleaseError>;
  }
>()("t3/cloud/npmRelease") {}

// Preserve the existing lookup RPC so every client sees the same build as the desktop updater.
export const make = Effect.fn("NpmRelease.make")(function* () {
  const http = yield* HttpClient.HttpClient;
  const cache = yield* Cache.make({
    capacity: 32,
    timeToLive: Duration.minutes(1),
    lookup: Effect.fn("NpmRelease.lookup")(
      function* (spec: string) {
        if (spec !== "latest" && !/^\d+\.\d+\.\d+$/.test(spec)) return null;
        const suffix = spec === "latest" ? "latest" : "tags/v" + spec;
        const response = yield* http.get(
          "https://api.github.com/repos/" + CLI_RELEASE_REPOSITORY + "/releases/" + suffix,
        );
        if (response.status === 404) return null;
        if (response.status !== 200)
          return yield* new ServerNpmReleaseError({ reason: "Companion release lookup failed." });
        const release = Option.getOrNull(decodeRelease(yield* response.json));
        if (!release || release.draft || release.prerelease) return null;
        const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
        if (!version || (spec !== "latest" && version !== spec)) return null;
        const migration = /^Database migration: (\d+)\s*$/m.exec(release.body ?? "")?.[1];
        return { version, ...(migration ? { databaseMigration: Number(migration) } : {}) };
      },
      Effect.timeout("15 seconds"),
      Effect.mapError((cause) =>
        cause._tag === "ServerNpmReleaseError"
          ? cause
          : new ServerNpmReleaseError({
              reason: `Could not check Companion releases (${cause._tag}).`,
            }),
      ),
    ),
  });
  return NpmRelease.of({
    get: Effect.fn("NpmRelease.get")(function* (input) {
      const { spec } = yield* decodeInput(input).pipe(
        Effect.mapError(
          // oxlint-disable-next-line t3code/require-error-cause -- The existing wire error has no cause field and input may contain private data.
          () => new ServerNpmReleaseError({ reason: "Invalid release version or track." }),
        ),
      );
      return yield* Cache.get(cache, spec);
    }),
  });
});
export const layer = Layer.effect(NpmRelease, make());
