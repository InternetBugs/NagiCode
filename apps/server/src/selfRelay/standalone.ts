import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { PortSchema } from "@t3tools/contracts";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import { Command, Flag } from "effect/cli";

import { makeSelfRelayServer } from "./RelayServer.ts";

const hostFlag = Flag.String("host").pipe(
  Flag.withDescription("Interface to bind (default: NAGIC_RELAY_HOST or 0.0.0.0)."),
  Flag.optional,
);

const portFlag = Flag.Int("port").pipe(
  Flag.withSchema(PortSchema),
  Flag.withDescription("Port to listen on (default: NAGIC_RELAY_PORT / PORT or 8787)."),
  Flag.optional,
);

const dataDirFlag = Flag.String("data-dir").pipe(
  Flag.withDescription(
    "Directory for encrypted companion sync vaults (default: NAGIC_RELAY_DATA_DIR or ./relay-data).",
  ),
  Flag.optional,
);

const tokenFlag = Flag.String("token").pipe(
  Flag.withDescription(
    "Optional access token required from hosts (default: NAGIC_RELAY_TOKEN / NAGICODE_RELAY_TOKEN).",
  ),
  Flag.optional,
);

const subdomainBaseFlag = Flag.String("subdomain-base").pipe(
  Flag.withDescription("Optional base domain for <routeId>.<domain> subdomain routing."),
  Flag.optional,
);

const staticDirFlag = Flag.String("static-dir").pipe(
  Flag.withDescription("Optional directory serving the built NagiCode web app at /."),
  Flag.optional,
);

const noWebFlag = Flag.Boolean("no-web").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Disable serving static web assets at /."),
);

const readEnvString = (name: string) =>
  Config.String(name).pipe(
    Config.option,
    Effect.orElseSucceed(() => Option.none<string>()),
    Effect.map((opt) => (Option.isSome(opt) ? opt.value.trim() || undefined : undefined)),
  );

const readEnvRedacted = (name: string) =>
  Config.Redacted(name).pipe(
    Config.option,
    Effect.orElseSucceed(() => Option.none<Redacted.Redacted<string>>()),
    Effect.map((opt) =>
      Option.isSome(opt) ? Redacted.value(opt.value).trim() || undefined : undefined,
    ),
  );

const resolveAdjacentClientDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const candidate = path.resolve(import.meta.dirname, "client");
  const exists = yield* fs
    .exists(path.join(candidate, "index.html"))
    .pipe(Effect.orElseSucceed(() => false));
  return exists ? candidate : undefined;
});

const standaloneRelayCommand = Command.make("nagic-relay", {
  host: hostFlag,
  port: portFlag,
  dataDir: dataDirFlag,
  token: tokenFlag,
  subdomainBase: subdomainBaseFlag,
  staticDir: staticDirFlag,
  noWeb: noWebFlag,
}).pipe(
  Command.withDescription(
    "Lightweight standalone NagiCode relay server (HTTP/WS reverse tunnels + E2EE companion sync).",
  ),
  Command.withHandler((flags) =>
    Effect.scoped(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const host =
          Option.getOrUndefined(flags.host) ??
          (yield* readEnvString("NAGIC_RELAY_HOST")) ??
          (yield* readEnvString("NAGICODE_RELAY_HOST")) ??
          "0.0.0.0";

        const envPortRaw =
          (yield* readEnvString("NAGIC_RELAY_PORT")) ??
          (yield* readEnvString("NAGICODE_RELAY_PORT")) ??
          (yield* readEnvString("PORT"));
        const envPort = envPortRaw ? Number.parseInt(envPortRaw, 10) : undefined;
        const port =
          Option.getOrUndefined(flags.port) ??
          (envPort !== undefined && Number.isInteger(envPort) && envPort > 0 && envPort <= 65535
            ? envPort
            : 8787);

        const dataDirRaw =
          Option.getOrUndefined(flags.dataDir) ??
          (yield* readEnvString("NAGIC_RELAY_DATA_DIR")) ??
          (yield* readEnvString("NAGICODE_RELAY_DATA_DIR")) ??
          "./relay-data";
        const dataDir = path.resolve(dataDirRaw);

        const accessToken =
          Option.getOrUndefined(flags.token) ??
          (yield* readEnvRedacted("NAGIC_RELAY_TOKEN")) ??
          (yield* readEnvRedacted("NAGICODE_RELAY_TOKEN"));

        const subdomainBase =
          Option.getOrUndefined(flags.subdomainBase) ??
          (yield* readEnvString("NAGIC_RELAY_SUBDOMAIN_BASE")) ??
          (yield* readEnvString("NAGICODE_RELAY_SUBDOMAIN_BASE"));

        const envNoWeb = (yield* readEnvString("NAGIC_RELAY_NO_WEB")) === "1";
        const explicitStaticDir =
          Option.getOrUndefined(flags.staticDir) ??
          (yield* readEnvString("NAGIC_RELAY_STATIC_DIR")) ??
          (yield* readEnvString("NAGICODE_RELAY_STATIC_DIR"));
        const staticDir =
          flags.noWeb || envNoWeb
            ? undefined
            : explicitStaticDir
              ? path.resolve(explicitStaticDir)
              : yield* resolveAdjacentClientDir;

        const running = yield* makeSelfRelayServer({
          host,
          port,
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

Command.run(standaloneRelayCommand, { version: "0.1.16" }).pipe(
  Effect.scoped,
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
