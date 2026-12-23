// oxlint-disable-next-line effecttsgo/node-builtin-import -- Electron's synchronous window events need a fresh, unpredictable frame name.
import * as NodeCrypto from "node:crypto";
import {
  DESKTOP_COMPANION_HEIGHT,
  DESKTOP_COMPANION_HEIGHT_PRESETS,
  type DesktopCompanionResizeEdge,
  type DesktopCompanionResizeInput,
} from "@t3tools/contracts";
import * as Electron from "electron";
import { msg } from "gt-i18n";

import { m } from "../i18n/messages.ts";
import { COMPANION_WINDOW_CHANNEL, COMPANION_WINDOW_HEIGHT_CHANNEL } from "../ipc/channels.ts";
import type { DesktopCompanionPosition } from "../settings/DesktopAppSettings.ts";
import { holdBackgroundThrottlingOff } from "./backgroundThrottling.ts";

const INSET = 24;
const PORTRAIT_WIDTH_RATIO = 360;
const PORTRAIT_HEIGHT_RATIO = 544;
const STATUS_ALLOWANCE = 56;
const MIN_WIDTH = 180;
const HEIGHT_STEP = 40;

type HorizontalAlign = "left" | "center" | "right";
type VerticalAlign = "top" | "bottom";

type ResizeSession = {
  readonly edge: DesktopCompanionResizeEdge;
  readonly startBounds: Electron.Rectangle;
  readonly startCursor: Electron.Point;
  readonly workArea: Electron.Rectangle;
};

const RESIZE_ANCHORS: Readonly<
  Record<DesktopCompanionResizeEdge, { readonly x: HorizontalAlign; readonly y: VerticalAlign }>
> = {
  n: { x: "center", y: "bottom" },
  s: { x: "center", y: "top" },
  w: { x: "right", y: "bottom" },
  e: { x: "left", y: "bottom" },
  nw: { x: "right", y: "bottom" },
  ne: { x: "left", y: "bottom" },
  sw: { x: "right", y: "top" },
  se: { x: "left", y: "top" },
};

function clampHeight(requested: number, workArea: Electron.Rectangle): number {
  const limits = DESKTOP_COMPANION_HEIGHT;
  return Math.min(workArea.height, limits.max, Math.max(limits.min, Math.round(requested)));
}

// Reserve space for the task status even at the smallest portrait size.
function widthForHeight(height: number, workArea: Electron.Rectangle): number {
  return Math.min(
    workArea.width,
    Math.max(
      MIN_WIDTH,
      Math.ceil(((height - STATUS_ALLOWANCE) * PORTRAIT_WIDTH_RATIO) / PORTRAIT_HEIGHT_RATIO),
    ),
  );
}

function boundsEqual(a: Electron.Rectangle, b: Electron.Rectangle): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function anchoredBounds(
  anchor: Electron.Rectangle,
  requestedHeight: number,
  workArea: Electron.Rectangle,
  alignX: HorizontalAlign,
  alignY: VerticalAlign,
): Electron.Rectangle {
  const height = clampHeight(requestedHeight, workArea);
  const width = widthForHeight(height, workArea);
  const rawX =
    alignX === "left"
      ? anchor.x
      : alignX === "right"
        ? anchor.x + anchor.width - width
        : anchor.x + Math.round((anchor.width - width) / 2);
  const rawY = alignY === "top" ? anchor.y : anchor.y + anchor.height - height;
  const maxX = workArea.x + workArea.width - width;
  const maxY = workArea.y + workArea.height - height;
  return {
    x: Math.max(workArea.x, Math.min(rawX, maxX)),
    y: Math.max(workArea.y, Math.min(rawY, maxY)),
    width,
    height,
  };
}

function draggedHeight(session: ResizeSession, cursor: Electron.Point): number {
  const { edge, startBounds, startCursor } = session;
  const dx = cursor.x - startCursor.x;
  const dy = cursor.y - startCursor.y;
  const hasX = edge.includes("e") || edge.includes("w");
  const hasY = edge.includes("n") || edge.includes("s");
  // Derive delta from startBounds.height so dragging from below the min-width knee never jumps.
  const deltaX = edge.includes("e") ? dx : edge.includes("w") ? -dx : 0;
  const deltaY = edge.includes("s") ? dy : edge.includes("n") ? -dy : 0;
  const heightFromX = (deltaX * PORTRAIT_HEIGHT_RATIO) / PORTRAIT_WIDTH_RATIO;
  const delta =
    hasX && hasY
      ? Math.abs(deltaY) >= Math.abs(heightFromX)
        ? deltaY
        : heightFromX
      : hasY
        ? deltaY
        : heightFromX;
  return startBounds.height + delta;
}

function bounds(
  main: Electron.BrowserWindow,
  previous: DesktopCompanionPosition | null,
  features: string,
): Electron.Rectangle {
  // A minimized window on Windows reports a position of -32000, -32000.
  const { workArea } = previous
    ? Electron.screen.getDisplayNearestPoint(previous)
    : Electron.screen.getDisplayMatching(main.getNormalBounds());
  const requested = Number(
    /(?:^|,)height=(\d+)(?:,|$)/u.exec(features)?.[1] ?? DESKTOP_COMPANION_HEIGHT.default,
  );
  const height = clampHeight(requested, workArea);
  const width = widthForHeight(height, workArea);
  const right = workArea.x + workArea.width - width;
  const bottom = workArea.y + workArea.height - height;
  return {
    width,
    height,
    x: Math.max(workArea.x, Math.min(previous?.x ?? right - INSET, right)),
    y: Math.max(workArea.y, Math.min(previous?.y ?? bottom - INSET, bottom)),
  };
}

export interface CompanionWindowCallbacks {
  readonly onPositionChange: (position: DesktopCompanionPosition) => void;
  readonly onReveal: () => void;
  readonly onShowContextMenu: (
    window: Electron.BrowserWindow,
    template: readonly Electron.MenuItemConstructorOptions[],
  ) => void;
}

export function installCompanionWindow(
  main: Electron.BrowserWindow,
  initialPosition: DesktopCompanionPosition | null,
  callbacks: CompanionWindowCallbacks,
) {
  let previous = initialPosition;
  let current: Electron.BrowserWindow | undefined;
  let requested: string | null = null;
  let currentHeight: number = DESKTOP_COMPANION_HEIGHT.default;
  let resizeSession: ResizeSession | null = null;

  const commitPosition = (position: DesktopCompanionPosition) => {
    previous = position;
    callbacks.onPositionChange(position);
  };

  const applyBounds = (nextBounds: Electron.Rectangle, persistPosition: boolean) => {
    if (!current || current.isDestroyed()) return null;
    currentHeight = nextBounds.height;
    if (!boundsEqual(current.getBounds(), nextBounds)) {
      current.setBounds(nextBounds);
    }
    if (persistPosition) commitPosition({ x: nextBounds.x, y: nextBounds.y });
    return nextBounds.height;
  };

  const applyHeight = (requestedHeight: number) => {
    if (!current || current.isDestroyed()) return;
    const currentBounds = current.getBounds();
    const { workArea } = Electron.screen.getDisplayMatching(currentBounds);
    const nextBounds = anchoredBounds(currentBounds, requestedHeight, workArea, "center", "bottom");
    const nextHeight = applyBounds(nextBounds, true);
    if (nextHeight !== null && !main.isDestroyed() && !main.webContents.isDestroyed()) {
      main.webContents.send(COMPANION_WINDOW_HEIGHT_CHANNEL, nextHeight);
    }
  };

  const showContextMenu = (target: Electron.BrowserWindow) => {
    if (target.isDestroyed() || current !== target) return;
    const { workArea } = Electron.screen.getDisplayMatching(target.getBounds());
    const maxHeight = Math.min(workArea.height, DESKTOP_COMPANION_HEIGHT.max);
    const template: Electron.MenuItemConstructorOptions[] = [
      {
        label: m(msg("Return to main window")),
        click: () => callbacks.onReveal(),
      },
      { type: "separator" },
      {
        label: m(msg("Window size")),
        enabled: false,
      },
      ...DESKTOP_COMPANION_HEIGHT_PRESETS.map((preset) => ({
        label:
          preset === DESKTOP_COMPANION_HEIGHT.default
            ? m(msg`${{ height: String(preset) }} px (Default)`)
            : m(msg`${{ height: String(preset) }} px`),
        type: "checkbox" as const,
        checked: currentHeight === preset,
        enabled: preset <= maxHeight,
        click: () => applyHeight(preset),
      })),
      { type: "separator" },
      {
        label: m(msg("Smaller")),
        enabled: currentHeight > DESKTOP_COMPANION_HEIGHT.min,
        click: () => applyHeight(currentHeight - HEIGHT_STEP),
      },
      {
        label: m(msg("Larger")),
        enabled: currentHeight < maxHeight,
        click: () => applyHeight(currentHeight + HEIGHT_STEP),
      },
      { type: "separator" },
      {
        label: m(msg("Close")),
        click: () => {
          if (!target.isDestroyed()) target.close();
        },
      },
    ];
    callbacks.onShowContextMenu(target, template);
  };

  const request = () => {
    if (requested !== null || main.isDestroyed()) return;
    // Only the app's top frame receives the name. Subframes share its window-open handler.
    requested = `t3-companion:${NodeCrypto.randomUUID()}`;
    main.webContents.send(COMPANION_WINDOW_CHANNEL, requested);
  };
  const close = () => {
    requested = null;
    resizeSession = null;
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
    const initialBounds = bounds(main, previous, features);
    currentHeight = initialBounds.height;
    return {
      ...initialBounds,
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
    child.webContents.on("context-menu", (event) => {
      event.preventDefault();
      showContextMenu(child);
    });
    // Windows intercepts right-clicks over -webkit-app-region: drag before webContents sees them.
    child.on("system-context-menu", (event) => {
      event.preventDefault();
      showContextMenu(child);
    });
    child.on("move", () => {
      const { x, y } = child.getBounds();
      commitPosition({ x, y });
    });
    child.once("closed", () => {
      current = undefined;
      resizeSession = null;
      if (main.isDestroyed() || main.webContents.isDestroyed()) return;
      holdBackgroundThrottlingOff(main.webContents, "companion", false);
      dismiss();
    });
    child.showInactive();
    return true;
  };

  const resize = (input: DesktopCompanionResizeInput): number | null => {
    if (!current || current.isDestroyed()) return null;
    if (input.phase === "start") {
      const startBounds = current.getBounds();
      resizeSession = {
        edge: input.edge,
        startBounds,
        startCursor: Electron.screen.getCursorScreenPoint(),
        workArea: Electron.screen.getDisplayMatching(startBounds).workArea,
      };
      return startBounds.height;
    }
    if (!resizeSession) return null;
    const anchor = RESIZE_ANCHORS[resizeSession.edge];
    const nextBounds = anchoredBounds(
      resizeSession.startBounds,
      draggedHeight(resizeSession, Electron.screen.getCursorScreenPoint()),
      resizeSession.workArea,
      anchor.x,
      anchor.y,
    );
    const isEnd = input.phase === "end";
    const nextHeight = applyBounds(nextBounds, isEnd);
    if (isEnd) resizeSession = null;
    return nextHeight;
  };

  return {
    request,
    close,
    options,
    attach,
    resize,
    owns: (window: Electron.BrowserWindow) => current === window,
  };
}
