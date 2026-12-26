type VirtualKeyboard = EventTarget & {
  readonly boundingRect: Pick<DOMRectReadOnly, "height" | "top" | "bottom">;
  readonly overlaysContent: boolean;
};

type KeyboardWindow = Pick<Window, "innerHeight" | "visualViewport"> & {
  readonly navigator: Navigator & { readonly virtualKeyboard?: VirtualKeyboard };
};

const KEYBOARD_THRESHOLD = 150;

export function createSoftwareKeyboardStore(win: KeyboardWindow | undefined, disabled: boolean) {
  const listeners = new Set<() => void>();
  const viewport = disabled ? undefined : win?.visualViewport;
  const keyboard = disabled ? undefined : win?.navigator.virtualKeyboard;

  const getHeightLimit = () => {
    if (!win) return undefined;
    const rect = keyboard?.boundingRect;
    // A floating keyboard or one already below the resized window needs no extra inset.
    if (rect && rect.height > 0) {
      return rect.bottom >= win.innerHeight - 1 && rect.top > 0 && rect.top < win.innerHeight
        ? Math.round(rect.top)
        : undefined;
    }
    if (!viewport || keyboard?.overlaysContent) return undefined;
    const height = Math.round(viewport.height * viewport.scale);
    return win.innerHeight - height > KEYBOARD_THRESHOLD ? height : undefined;
  };

  const getSnapshot = () => {
    // Chromium can expose the API while withholding geometry outside overlay mode.
    // Keep the browser's automatic viewport resizing instead of enabling overlays.
    if (keyboard && (keyboard.overlaysContent || keyboard.boundingRect.height > 0)) {
      return keyboard.boundingRect.height > 0;
    }
    return getHeightLimit() !== undefined;
  };

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const subscribe = (listener: () => void) => {
    if (disabled || !win) return () => {};
    if (listeners.size === 0) {
      viewport?.addEventListener("resize", notify);
      keyboard?.addEventListener("geometrychange", notify);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        viewport?.removeEventListener("resize", notify);
        keyboard?.removeEventListener("geometrychange", notify);
      }
    };
  };

  return { getSnapshot, getHeightLimit, subscribe };
}
