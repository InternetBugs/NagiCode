import {
  CompanionChannel,
  type CompanionConfigure,
  type CompanionFeature,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import * as Secrets from "../auth/ServerSecretStore.ts";

const StoredChannel = Schema.Struct({
  ...CompanionChannel.fields,
  key: Schema.RedactedFromValue(Schema.String),
});
type StoredChannel = typeof StoredChannel.Type;
const codec = Schema.fromJsonString(StoredChannel);
const decode = Schema.decodeUnknownEffect(codec);
const encode = Schema.encodeEffect(codec);

export function validEndpoint(value: string) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    (url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
  );
}

export class ChannelError extends Schema.TaggedError<ChannelError>()("CompanionChannelError", {
  reason: Schema.Literals(["configuration", "connection", "storage"]),
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

const storageError = (cause: unknown) => new ChannelError({ reason: "storage", cause });
const connectionError = () => new ChannelError({ reason: "connection" });
const secretName = (feature: CompanionFeature) => "companion-" + feature;

const make = Effect.gen(function* () {
  const secrets = yield* Secrets.ServerSecretStore;
  const http = yield* HttpClient.HttpClient;
  const writer = yield* Semaphore.make(1);
  const get = Effect.fn("CompanionChannels.get")(function* (feature: CompanionFeature) {
    const stored = yield* secrets.get(secretName(feature));
    if (Option.isNone(stored)) return null;
    return yield* decode(new TextDecoder().decode(stored.value));
  }, Effect.mapError(storageError));
  const list = Effect.fn("CompanionChannels.list")(function* () {
    const channels: CompanionChannel[] = [];
    for (const feature of ["portrait", "memory", "embedding"] as const) {
      const channel = yield* get(feature);
      if (channel) channels.push({ feature, baseUrl: channel.baseUrl, model: channel.model });
    }
    return channels;
  });
  const configure = Effect.fn("CompanionChannels.configure")(function* (input: CompanionConfigure) {
    const { feature } = input;
    if (input.remove) {
      yield* secrets.remove(secretName(feature)).pipe(Effect.mapError(storageError));
    } else {
      const baseUrl = input.baseUrl.trim().replace(/\/+$/u, "");
      const model = input.model.trim();
      const existing = yield* get(feature);
      const key = input.key ?? (existing?.baseUrl === baseUrl ? existing.key : undefined);
      if (!validEndpoint(baseUrl) || !model || !key || !Redacted.value(key).trim()) {
        return yield* new ChannelError({ reason: "configuration" });
      }
      const data = yield* encode({ feature, baseUrl, model, key }).pipe(
        Effect.mapError(storageError),
      );
      yield* secrets
        .set(secretName(feature), new TextEncoder().encode(data))
        .pipe(Effect.mapError(storageError));
    }
    return yield* list();
  }, writer.withPermits(1));

  const post = Effect.fn("CompanionChannels.post")(function* (
    channel: StoredChannel,
    path: string,
    body: FormData | Record<string, unknown>,
  ) {
    const request = HttpClientRequest.post(channel.baseUrl + path).pipe(
      HttpClientRequest.bearerToken(channel.key),
      body instanceof FormData
        ? HttpClientRequest.bodyFormData(body)
        : HttpClientRequest.bodyJsonUnsafe(body),
    );
    const response = yield* http
      .execute(request)
      .pipe(
        Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
        Effect.mapError(connectionError),
      );
    const json = yield* response.json.pipe(Effect.orElseSucceed(() => null));
    return { status: response.status, json };
  });
  return { get, list, configure, post };
});

export class Channels extends Context.Service<Channels, Effect.Success<typeof make>>()(
  "t3/companion/Channels",
) {}
export const layer = Layer.effect(Channels, make).pipe(Layer.provide(Secrets.layer));
