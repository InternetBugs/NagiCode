# Brand icons

The web and desktop clients use the `nagicode.svg` artwork in `dev/`, `nightly/` and `prod/`. Run `vp run icons:export` to render the PNG, ICO and SVG assets with Sharp and copy the development icons to `apps/web/public`. Run `vp run icons:check` to compare them with the tracked files.

The macOS export insets an 824 × 824 tile by 100 pixels on the 1024 × 1024 canvas. The web Apple touch image uses the full square so the OS can apply its mask.

## Mobile

Mobile uses its own `app-icon.icon` projects. On macOS, `vp run icons:export --native` also exports the iOS PNGs with Icon Composer 2 or newer. Set `ICON_COMPOSER_TOOL` to select an installed exporter.

## Android launcher artwork

Android masks the central 72dp of a 108dp adaptive canvas, so the Icon Composer exports cannot be
used directly: their rounded-square silhouette gets framed again and the wordmark is cropped. The
Android artwork is instead rendered from the same Icon Composer SVG sources by
`vp run icons:export:android`:

- `apps/mobile/assets/android-icon-foreground.png` and `android-icon-mark.png`: the shared
  transparent wordmark, sized to stay inside the safe zone for both the adaptive foreground and
  Android's monochrome themed icon
- `apps/mobile/assets/android-icon-background-dev.png` and `-nightly.png`: full-bleed variant
  artwork (blueprint grid and annotations; night sky and clouds). Production uses a solid color.

Rerun the export after changing a layer SVG.
