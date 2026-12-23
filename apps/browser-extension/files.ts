import manifest from "./manifest.json" with { type: "json" };

// Desktop publishes the manifest last, once the files it refers to are in place.
export const browserExtensionFiles = [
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
  "manifest.json",
];
