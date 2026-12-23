// oxlint-disable-next-line effecttsgo/node-builtin-import -- Electron's synchronous window events need a fresh, unpredictable frame name.
import * as NodeCrypto from "node:crypto";
import { DESKTOP_COMPANION_HEIGHT } from "@t3tools/contracts";
import * as Electron from "electron";

import { COMPANION_WINDOW_CHANNEL } from "../ipc/channels.ts";
import type { DesktopCompanionPosition } from "../settings/DesktopAppSettings.ts";
import { holdBackgroundThrottlingOff } from "./backgroundThrottling.ts";

const INSET = 24;

function bounds(
  main: Electron.BrowserWindow,
  previous: DesktopCompanionPosition | null,
  features: string,
) {
  // A minimized window on Windows reports a position of -32000, -32000.
  const { workArea } = previous
    ? Electron.screen.getDisplayNearestPoint(previous)
    : Electron.screen.getDisplayMatching(main.getNormalBounds());
  const limits = DESKTOP_COMPANION_HEIGHT;
  const requested = Number(/(?:^|,)height=(\d+)(?:,|$)/u.exec(features)?.[1] ?? limits.default);
  const height = Math.min(workArea.height, limits.max, Math.max(limits.min, requested));
  // Reserve space for the task status even at the smallest portrait size.
  const width = Math.min(workArea.width, Math.max(180, Math.ceil(((height - 56) * 360) / 544)));
  const right = workArea.x + workArea.width - width;
  const bottom = workArea.y + workArea.height - height;
  return {
    width,
    height,
    x: Math.max(workArea.x, Math.min(previous?.x ?? right - INSET, right)),
    y: Math.max(workArea.y, Math.min(previous?.y ?? bottom - INSET, bottom)),
  };
}

export function installCompanionWindow(
  main: Electron.BrowserWindow,
  initialPosition: DesktopCompanionPosition | null,
  onPositionChange: (position: DesktopCompanionPosition) => void,
) {
  let previous = initialPosition;
  let current: Electron.BrowserWindow | undefined;
  let requested: string | null = null;

  const request = () => {
    if (requested !== null || main.isDestroyed()) return;
    // Only the app's top frame receives the name. Subframes share its window-open handler.
    requested = `t3-companion:${NodeCrypto.randomUUID()}`;
    main.webContents.send(COMPANION_WINDOW_CHANNEL, requested);
  };
  const close = () => {
    requested = null;
    current?.destroy();
  };
  const dismiss = () => {
    if (requested === null) return;
    close();
    main.webContents.send(COMPANION_WINDOW_CHANNEL, null);
  };
  main.on("minimize", request);
  main.on("hide", request);
  main.on("restore", dismiss);
  main.on("show", () => {
    if (!main.isMinimized()) dismiss();
  });

  const options = ({
    frameName,
    features,
  }: Electron.HandlerDetails): Electron.BrowserWindowConstructorOptions | undefined => {
    if (frameName !== requested || current) return;
    return {
      ...bounds(main, previous, features),
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
    };
  };

  const attach = (child: Electron.BrowserWindow, name: string) => {
    if (name !== requested) return false;
    current = child;
    holdBackgroundThrottlingOff(main.webContents, "companion", true);
    child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    child.webContents.on("will-navigate", (event) => event.preventDefault());
    child.on("move", () => {
      const { x, y } = child.getBounds();
      previous = { x, y };
      onPositionChange(previous);
    });
    child.once("closed", () => {
      current = undefined;
      if (main.isDestroyed() || main.webContents.isDestroyed()) return;
      holdBackgroundThrottlingOff(main.webContents, "companion", false);
      dismiss();
    });
    child.showInactive();
    return true;
  };

  return {
    request,
    close,
    options,
    attach,
    owns: (window: Electron.BrowserWindow) => current === window,
  };
}
