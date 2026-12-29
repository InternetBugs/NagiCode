import { expect, it } from "@effect/vitest";
import { ServerNpmReleaseError } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as TestClock from "effect/testing/TestClock";
import * as Fiber from "effect/Fiber";
import * as Result from "effect/Result";
import * as NpmRelease from "./npmRelease.ts";

const release = {
  tag_name: "v1.0.0",
  draft: false,
  prerelease: true,
  body: "Based on T3 Code.\nDatabase migration: 42",
};
function serviceFor(respond: (url: string) => Response) {
  return NpmRelease.make().pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, respond(request.url))),
      ),
    ),
  );
}

it.effect(
  "includes GitHub pre-releases in latest and exact lookups and refreshes cached versions",
  () =>
    Effect.gen(function* () {
      const urls: string[] = [];
      const service = yield* serviceFor((url) => {
        urls.push(url);
        return Response.json(
          url.includes("/tags/")
            ? release
            : [
                { ...release, tag_name: "v1.1.0", draft: true },
                { ...release, tag_name: "v0.9.9", prerelease: false },
                release,
              ],
        );
      });
      const result = { version: "1.0.0", databaseMigration: 42 };
      expect(yield* service.get({ spec: "latest" })).toEqual(result);
      expect(yield* service.get({ spec: "latest" })).toEqual(result);
      expect(yield* service.get({ spec: "nightly" })).toBeNull();
      expect(yield* service.get({ spec: "1.0.0" })).toEqual(result);
      expect(urls).toEqual([
        "https://api.github.com/repos/InternetBugs/NagiCode/releases?per_page=10&page=1",
        "https://api.github.com/repos/InternetBugs/NagiCode/releases/tags/v1.0.0",
      ]);
      yield* TestClock.adjust("1 minute");
      expect(yield* service.get({ spec: "latest" })).toEqual(result);
      expect(urls).toHaveLength(3);
    }),
);

it.effect.each([
  { ...release, draft: true },
  { ...release, tag_name: "v2.0.0" },
  { ...release, tag_name: "v1.0.0-nightly.20261213.6158" },
])("ignores unpublished or mismatched releases: %j", (candidate) =>
  Effect.gen(function* () {
    const service = yield* serviceFor(() => Response.json(candidate));
    expect(yield* service.get({ spec: "1.0.0" })).toBeNull();
  }),
);

it.effect("separates missing releases from service outages and invalid requests", () =>
  Effect.gen(function* () {
    const service = yield* serviceFor((url) =>
      url.includes("/releases?")
        ? new Response("private", { status: 500 })
        : new Response("missing", { status: 404 }),
    );
    expect(yield* service.get({ spec: "9.9.9" })).toBeNull();
    for (const spec of ["latest", "--registry=https://example.com"]) {
      const result = yield* service.get({ spec }).pipe(Effect.result);
      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure).toBeInstanceOf(ServerNpmReleaseError);
        expect(result.failure.message).not.toContain("private");
      }
    }
  }),
);
it.effect("bounds a stalled lookup", () =>
  Effect.gen(function* () {
    const service = yield* serviceFor(() => new Response(new ReadableStream()));
    const stalled = yield* service.get({ spec: "latest" }).pipe(Effect.result, Effect.forkChild);
    yield* TestClock.adjust("15 seconds");
    expect(Result.isFailure(yield* Fiber.join(stalled))).toBe(true);
  }),
);
