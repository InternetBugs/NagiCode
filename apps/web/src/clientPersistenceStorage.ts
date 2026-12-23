import {
  ClientSettingsSchema,
  DEFAULT_CLIENT_SETTINGS,
  ScopedThreadRef,
  type ClientSettings,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import {
  getLocalStorageItem,
  readLocalStorageValue,
  setLocalStorageItem,
  writeLocalStorageValue,
} from "./hooks/useLocalStorage";
import { isBrowserExtensionPanel } from "./hostedPairing";

const CLIENT_SETTINGS_STORAGE_KEY = "t3code:client-settings:v1";
const PANEL_THREAD_KEY = "t3code:browser-panel-thread";
const PanelThread = Schema.NullOr(ScopedThreadRef);

export function readPanelThread() {
  return isBrowserExtensionPanel()
    ? readLocalStorageValue(PANEL_THREAD_KEY, null, PanelThread)
    : null;
}

export function rememberPanelThread(ref: ScopedThreadRef | null) {
  writeLocalStorageValue(PANEL_THREAD_KEY, ref, null, PanelThread);
}

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

export function readBrowserClientSettings(): ClientSettings | null {
  if (!hasWindow()) {
    return null;
  }

  const saved = getLocalStorageItem(CLIENT_SETTINGS_STORAGE_KEY, ClientSettingsSchema);
  if (!saved && isBrowserExtensionPanel())
    return { ...DEFAULT_CLIENT_SETTINGS, language: "system" };
  return saved;
}

export function writeBrowserClientSettings(settings: ClientSettings): void {
  if (!hasWindow()) {
    return;
  }

  setLocalStorageItem(CLIENT_SETTINGS_STORAGE_KEY, settings, ClientSettingsSchema);
}

/** Storage events fire only for other tabs' writes; a null key means storage was cleared. */
export function subscribeBrowserClientSettingsWrites(onChange: () => void): () => void {
  if (!hasWindow()) {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === CLIENT_SETTINGS_STORAGE_KEY || event.key === null) {
      onChange();
    }
  };
  const target = window;
  target.addEventListener("storage", handleStorage);
  return () => target.removeEventListener("storage", handleStorage);
}
