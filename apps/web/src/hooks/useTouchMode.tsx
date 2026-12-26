import * as Schema from "effect/Schema";
import { createContext, use, useLayoutEffect, type ReactNode } from "react";

import { useLocalStorage } from "./useLocalStorage";
import { useMediaQuery } from "./useMediaQuery";

const TouchMode = Schema.Literals(["auto", "standard", "touch"]);
const TouchControlsContext = createContext(false);

export function useTouchMode() {
  return useLocalStorage("t3code.touchMode", "auto", TouchMode);
}

export function TouchControlsProvider({ children }: { children: ReactNode }) {
  const [mode] = useTouchMode();
  const coarse = useMediaQuery("(any-pointer: coarse)");
  const enabled = mode === "touch" || (mode === "auto" && (coarse || navigator.maxTouchPoints > 0));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- portals and pop-outs inherit the document's input density
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-touch-controls", enabled);
    return () => root.removeAttribute("data-touch-controls");
  }, [enabled]);

  return <TouchControlsContext value={enabled}>{children}</TouchControlsContext>;
}

export function useTouchControls() {
  return use(TouchControlsContext);
}
