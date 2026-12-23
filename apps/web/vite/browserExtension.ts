// oxlint-disable-next-line effecttsgo/node-builtin-import -- Vite bundles the extension outside the Effect runtime.
import * as NodeFSP from "node:fs/promises";
import JSZip from "jszip";
import type { Plugin } from "vite-plus";
import manifest from "../../browser-extension/manifest.json" with { type: "json" };

const fileName = "Nagi-Browser.zip";
const extensionDir = new URL("../../browser-extension/", import.meta.url);
const files = [
  "manifest.json",
  "background.js",
  "copy.js",
  "guard.js",
  "tabs.js",
  "panel.html",
  "panel.css",
  "panel.js",
  ...Object.values(manifest.icons),
  "idle.webp",
  "NOTICE.md",
];

async function bundleExtension() {
  const archive = new JSZip();
  for (const name of files) {
    archive.file(name, await NodeFSP.readFile(new URL(name, extensionDir)), {
      date: new Date(Date.UTC(1980, 0, 1)),
    });
  }
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export function browserExtensionPlugin(): Plugin {
  return {
    name: "t3code:browser-extension",
    async generateBundle() {
      this.emitFile({ type: "asset", fileName, source: await bundleExtension() });
    },
    configureServer(server) {
      server.middlewares.use(`/${fileName}`, (_request, response, next) => {
        void bundleExtension().then((archive) => {
          response.setHeader("Content-Type", "application/zip");
          response.end(archive);
        }, next);
      });
    },
  };
}
