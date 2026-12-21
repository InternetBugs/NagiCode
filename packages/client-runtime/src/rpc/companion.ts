import type { CompanionArtwork, CompanionConfigure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as RemoteEnvironmentAuthorization from "../authorization/service.ts";
import type { PreparedConnection } from "../connection/model.ts";
import * as ManagedRelay from "../relay/managedRelay.ts";
import { executeAuthenticatedEnvironmentHttpRequest } from "../state/environmentHttpAuth.ts";
import type { makeEnvironmentHttpApiGroupClient } from "./http.ts";

type Client = Effect.Success<ReturnType<typeof makeEnvironmentHttpApiGroupClient<"companion">>>;
type Headers = { readonly authorization?: string; readonly dpop?: string };

export function companionApi(prepared: PreparedConnection) {
  const request = Effect.fn("companion.request")(function* <A, E>(
    name: keyof Client,
    run: (client: Client, headers: Headers) => Effect.Effect<A, E>,
  ) {
    return yield* executeAuthenticatedEnvironmentHttpRequest({
      group: "companion",
      prepared,
      method: name === "channels" ? "GET" : "POST",
      signer: yield* Effect.serviceOption(ManagedRelay.ManagedRelayDpopSigner),
      remoteAuthorization: yield* Effect.serviceOption(
        RemoteEnvironmentAuthorization.RemoteEnvironmentAuthorization,
      ),
      url: (urls) => urls[name](),
      requestInit: { redirect: "error" },
      timeoutMs: name === "generate" ? 300_000 : 60_000,
      request: ({ client, headers }) => run(client, headers),
    });
  });
  return {
    channels: () => request("channels", (client, headers) => client.channels({ headers })),
    configure: (payload: CompanionConfigure) =>
      request("configure", (client, headers) => client.configure({ headers, payload })),
    generate: (payload: CompanionArtwork) =>
      request("generate", (client, headers) => client.generate({ headers, payload })),
  };
}
