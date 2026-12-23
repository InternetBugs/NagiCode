import type { SelfRelayConfigureRequest } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as RemoteEnvironmentAuthorization from "../authorization/service.ts";
import type { PreparedConnection } from "../connection/model.ts";
import { DpopSigner } from "../authorization/dpopProof.ts";
import { executeAuthenticatedEnvironmentHttpRequest } from "../state/environmentHttpAuth.ts";
import type {
  makeEnvironmentHttpApiGroupClient,
  makeEnvironmentHttpApiUrlBuilder,
} from "./http.ts";

type Client = Effect.Success<ReturnType<typeof makeEnvironmentHttpApiGroupClient<"selfRelay">>>;
type Urls = ReturnType<typeof makeEnvironmentHttpApiUrlBuilder>["selfRelay"];
type Headers = { readonly authorization?: string; readonly dpop?: string };

export function selfRelayApi(prepared: PreparedConnection) {
  const request = Effect.fn("selfRelay.request")(function* <A, E>(
    name: keyof Client,
    run: (client: Client, headers: Headers) => Effect.Effect<A, E>,
    url: (urls: Urls) => string,
  ) {
    const method = name === "status" || name === "getSyncKey" ? "GET" : "POST";
    return yield* executeAuthenticatedEnvironmentHttpRequest({
      group: "selfRelay",
      prepared,
      method,
      signer: yield* Effect.serviceOption(DpopSigner),
      remoteAuthorization: yield* Effect.serviceOption(
        RemoteEnvironmentAuthorization.RemoteEnvironmentAuthorization,
      ),
      url,
      requestInit: { redirect: "error" },
      timeoutMs: 60_000,
      request: ({ client, headers }) => run(client, headers),
    });
  });

  return {
    status: () =>
      request(
        "status",
        (client, headers) => client.status({ headers }),
        (urls) => urls.status(),
      ),
    configure: (payload: SelfRelayConfigureRequest) =>
      request(
        "configure",
        (client, headers) => client.configure({ headers, payload }),
        (urls) => urls.configure(),
      ),
    sync: () =>
      request(
        "sync",
        (client, headers) => client.sync({ headers }),
        (urls) => urls.sync(),
      ),
    generateSyncKey: () =>
      request(
        "generateSyncKey",
        (client, headers) => client.generateSyncKey({ headers }),
        (urls) => urls.generateSyncKey(),
      ),
    getSyncKey: () =>
      request(
        "getSyncKey",
        (client, headers) => client.getSyncKey({ headers }),
        (urls) => urls.getSyncKey(),
      ),
    rotateRoute: () =>
      request(
        "rotateRoute",
        (client, headers) => client.rotateRoute({ headers }),
        (urls) => urls.rotateRoute(),
      ),
  };
}
