import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: {
      "nagic-relay": "../../apps/server/src/selfRelay/standalone.ts",
    },
    outDir: "./dist",
    format: ["esm"],
    platform: "node",
    target: "node22",
    minify: true,
    clean: true,
    sourcemap: false,
    outputOptions: {
      codeSplitting: false,
    },
    deps: {
      alwaysBundle: () => true,
      onlyBundle: false,
    },
    banner: {
      js: "#!/usr/bin/env node\n",
    },
  },
});
