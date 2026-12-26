import { useSyncExternalStore } from "react";

import { isElectron } from "../env";
import { useOwnerWindow } from "../lib/ownerWindow";
import { createSoftwareKeyboardStore } from "../lib/softwareKeyboard";
import { useTouchControls } from "./useTouchMode";

const disabledStore = createSoftwareKeyboardStore(undefined, true);
const stores = new WeakMap<Window, typeof disabledStore>();

function keyboardStore(view: Window) {
  let store = stores.get(view);
  if (!store) {
    store = createSoftwareKeyboardStore(view, false);
    stores.set(view, store);
  }
  return store;
}

function getServerSnapshot() {
  return false;
}

export function useSoftwareKeyboardOpen() {
  const view = useOwnerWindow();
  const touch = useTouchControls();
  const store = isElectron && !touch ? disabledStore : keyboardStore(view);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);
}

export function useKeyboardHeightLimit(view: Window) {
  const store = useTouchControls() ? keyboardStore(view) : disabledStore;
  const height = useSyncExternalStore(
    store.subscribe,
    store.getHeightLimit,
    disabledStore.getHeightLimit,
  );
  return height === undefined ? undefined : `${height}px`;
}
