import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as PlatformError from "effect/PlatformError";
import * as Semaphore from "effect/Semaphore";

import { browserExtensionFiles } from "../../../browser-extension/files.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";

export class DesktopBrowserExtension extends Context.Service<
  DesktopBrowserExtension,
  { readonly ensure: Effect.Effect<string, PlatformError.PlatformError> }
>()("@t3tools/desktop/app/DesktopBrowserExtension") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const { path, dirname, browserExtensionDir } = yield* DesktopEnvironment.DesktopEnvironment;
  const source = path.join(dirname, "browser-extension");
  const gate = yield* Semaphore.make(1);

  const ensure = Effect.gen(function* () {
    const changes = [];
    for (const name of browserExtensionFiles) {
      const contents = yield* fs.readFile(path.join(source, name));
      const target = path.join(browserExtensionDir, name);
      const current = yield* fs.readFile(target).pipe(
        Effect.catchIf(
          (error) => error.reason._tag === "NotFound",
          () => Effect.undefined,
        ),
      );
      if (!current || Buffer.compare(current, contents) !== 0) {
        changes.push({ name, contents, target });
      }
    }
    if (changes.length === 0) return browserExtensionDir;

    yield* fs.makeDirectory(browserExtensionDir, { recursive: true });
    // Chrome reads these files in place. Stage complete files before replacing any of them.
    const staging = yield* fs.makeTempDirectoryScoped({
      directory: path.dirname(browserExtensionDir),
    });
    for (const { name, contents } of changes) {
      yield* fs.writeFile(path.join(staging, name), contents);
    }
    for (const { name, target } of changes) {
      yield* fs.rename(path.join(staging, name), target);
    }
    return browserExtensionDir;
  }).pipe(Effect.scoped, gate.withPermits(1), Effect.withSpan("desktop.browserExtension.ensure"));

  return DesktopBrowserExtension.of({ ensure });
});

export const layer = Layer.effect(DesktopBrowserExtension, make);
