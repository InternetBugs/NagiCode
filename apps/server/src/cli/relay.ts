import { PortSchema } from "@t3tools/contracts";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import { Command, Flag } from "effect/cli";

import { resolveStaticDir } from "../config.ts";
import { expandHomePath, resolveBaseDir } from "../os-jank.ts";
import { makeSelfRelayServer } from "../selfRelay/RelayServer.ts";

const relayPortFlag = Flag.Int("port").pipe(
  Flag.withSchema(PortSchema),
  Flag.withDefault(8787),
  Flag.withDescription("Port to listen on (default: 8787)."),
);

const relayHostFlag = Flag.String("host").pipe(
  Flag.withDefault("0.0.0.0"),
  Flag.withDescription("Interface to bind (default: 0.0.0.0)."),
);

const relayDataDirFlag = Flag.String("data-dir").pipe(
  Flag.withDescription("Directory for encrypted companion sync vaults."),
  Flag.optional,
);

const relayTokenFlag = Flag.String("token").pipe(
  Flag.withDescription("Optional access token required from hosts connecting to this relay."),
  Flag.optional,
);

const relaySubdomainBaseFlag = Flag.String("subdomain-base").pipe(
  Flag.withDescription("Optional base domain for <routeId>.<domain> subdomain routing."),
  Flag.optional,
);

const relayStaticDirFlag = Flag.String("static-dir").pipe(
  Flag.withDescription("Optional directory serving the built NagiCode web app."),
  Flag.optional,
);

const relayNoWebFlag = Flag.Boolean("no-web").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Disable serving the bundled web client at /."),
);

export const relayCommand = Command.make("relay", {
  port: relayPortFlag,
  host: relayHostFlag,
  dataDir: relayDataDirFlag,
  token: relayTokenFlag,
  subdomainBase: relaySubdomainBaseFlag,
  staticDir: relayStaticDirFlag,
  noWeb: relayNoWebFlag,
}).pipe(
  Command.withDescription(
    "Run a self-hosted NagiCode relay server (reverse HTTP/WS tunnels + E2EE companion sync).",
  ),
  Command.withHandler((flags) =>
    Effect.scoped(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const baseDir = yield* resolveBaseDir(undefined);
        const dataDir = Option.isSome(flags.dataDir)
          ? yield* expandHomePath(flags.dataDir.value)
          : path.join(baseDir, "relay-data");
        const envNagicToken = yield* Config.Redacted("NAGIC_RELAY_TOKEN").pipe(
          Config.option,
          Effect.orElseSucceed(() => Option.none<Redacted.Redacted<string>>()),
        );
        const envToken = yield* Config.Redacted("NAGICODE_RELAY_TOKEN").pipe(
          Config.option,
          Effect.orElseSucceed(() => Option.none<Redacted.Redacted<string>>()),
        );
        const envNagicSubdomainBase = yield* Config.String("NAGIC_RELAY_SUBDOMAIN_BASE").pipe(
          Config.option,
          Effect.orElseSucceed(() => Option.none<string>()),
        );
        const envSubdomainBase = yield* Config.String("NAGICODE_RELAY_SUBDOMAIN_BASE").pipe(
          Config.option,
          Effect.orElseSucceed(() => Option.none<string>()),
        );
        const accessToken =
          Option.getOrUndefined(flags.token) ??
          (Option.isSome(envNagicToken)
            ? Redacted.value(envNagicToken.value).trim() || undefined
            : undefined) ??
          (Option.isSome(envToken)
            ? Redacted.value(envToken.value).trim() || undefined
            : undefined);
        const subdomainBase =
          Option.getOrUndefined(flags.subdomainBase) ??
          (Option.isSome(envNagicSubdomainBase)
            ? envNagicSubdomainBase.value.trim() || undefined
            : undefined) ??
          (Option.isSome(envSubdomainBase)
            ? envSubdomainBase.value.trim() || undefined
            : undefined);
        const explicitStaticDir = Option.isSome(flags.staticDir)
          ? yield* expandHomePath(flags.staticDir.value)
          : undefined;
        const staticDir = flags.noWeb
          ? undefined
          : (explicitStaticDir ?? (yield* resolveStaticDir()));

        const running = yield* makeSelfRelayServer({
          host: flags.host,
          port: flags.port,
          dataDir,
          ...(accessToken ? { accessToken } : {}),
          ...(subdomainBase ? { subdomainBase } : {}),
          ...(staticDir ? { staticDir } : {}),
        });

        yield* Console.log(`NagiCode Relay listening on http://${running.host}:${running.port}`);
        yield* Console.log(`  Data directory: ${dataDir}`);
        yield* Console.log(
          `  Access token:   ${accessToken ? "required" : "open (preimage-only)"}`,
        );
        yield* Console.log(`  Web app:        ${staticDir ?? "disabled"}`);
        if (subdomainBase) {
          yield* Console.log(`  Subdomains:     *.${subdomainBase}`);
        }

        return yield* Effect.never;
      }),
    ),
  ),
);
