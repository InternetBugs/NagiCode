import type {
  CompanionTeamCommand,
  CompanionReactionRequest,
  CompanionGreetingsRequest,
  CompanionJournalCommand,
  CompanionPortraitAction,
  CompanionPortraitUpload,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as RemoteEnvironmentAuthorization from "../authorization/service.ts";
import type { PreparedConnection } from "../connection/model.ts";
import { DpopSigner } from "../authorization/dpopProof.ts";
import { executeAuthenticatedEnvironmentHttpRequest } from "../state/environmentHttpAuth.ts";
import type {
  makeEnvironmentHttpApiGroupClient,
  makeEnvironmentHttpApiUrlBuilder,
} from "./http.ts";

type Client = Effect.Success<ReturnType<typeof makeEnvironmentHttpApiGroupClient<"companion">>>;
type Urls = ReturnType<typeof makeEnvironmentHttpApiUrlBuilder>["companion"];
type Headers = { readonly authorization?: string; readonly dpop?: string };

export function companionApi(prepared: PreparedConnection) {
  const request = Effect.fn("companion.request")(function* <A, E>(
    name: keyof Client,
    run: (client: Client, headers: Headers) => Effect.Effect<A, E>,
    url: (urls: Urls) => string,
  ) {
    const method =
      name === "preferences" || name === "portraits" || name === "portrait"
        ? "GET"
        : name === "deletePortrait" || name === "deletePortraits"
          ? "DELETE"
          : "POST";
    return yield* executeAuthenticatedEnvironmentHttpRequest({
      group: "companion",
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
    team: (payload: CompanionTeamCommand) =>
      request(
        "team",
        (client, headers) => client.team({ headers, payload }),
        (urls) => urls.team(),
      ),
    preferences: () =>
      request(
        "preferences",
        (client, headers) => client.preferences({ headers }),
        (urls) => urls.preferences(),
      ),
    journal: (payload: CompanionJournalCommand) =>
      request(
        "journal",
        (client, headers) => client.journal({ headers, payload }),
        (urls) => urls.journal(),
      ),
    greetings: (payload: CompanionGreetingsRequest) =>
      request(
        "greetings",
        (client, headers) => client.greetings({ headers, payload }),
        (urls) => urls.greetings(),
      ),
    reaction: (payload: CompanionReactionRequest) =>
      request(
        "reaction",
        (client, headers) => client.reaction({ headers, payload }),
        (urls) => urls.reaction(),
      ),
    portraits: () =>
      request(
        "portraits",
        (client, headers) => client.portraits({ headers }),
        (urls) => urls.portraits(),
      ),
    portrait: (companionId: string, action: CompanionPortraitAction) =>
      request(
        "portrait",
        (client, headers) => client.portrait({ headers, params: { companionId, action } }),
        (urls) => urls.portrait({ params: { companionId, action } }),
      ),
    uploadPortrait: (payload: CompanionPortraitUpload) =>
      request(
        "uploadPortrait",
        (client, headers) => client.uploadPortrait({ headers, payload }),
        (urls) => urls.uploadPortrait(),
      ),
    deletePortrait: (companionId: string, action: CompanionPortraitAction) =>
      request(
        "deletePortrait",
        (client, headers) => client.deletePortrait({ headers, params: { companionId, action } }),
        (urls) => urls.deletePortrait({ params: { companionId, action } }),
      ),
    deletePortraits: (companionId: string) =>
      request(
        "deletePortraits",
        (client, headers) => client.deletePortraits({ headers, params: { companionId } }),
        (urls) => urls.deletePortraits({ params: { companionId } }),
      ),
  };
}
