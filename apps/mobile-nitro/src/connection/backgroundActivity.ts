import { BackgroundActivity } from "@t3tools/client-runtime/rpc";
import * as Effect from "effect/Effect";

import { currentAppState, onAppStateChange } from "../platform/deviceSignals.ts";
import { randomUUID, t3Platform } from "../platform/native.ts";

const DEVICE_ID_KEY = "t3code.agent-awareness.device-id";

/** Stable identity for this install's background-work leases. */
function loadOrCreateDeviceId(): string {
  const existing = t3Platform().getSecureItem(DEVICE_ID_KEY);
  if (existing?.trim()) return existing;
  const created = randomUUID();
  t3Platform().setSecureItem(DEVICE_ID_KEY, created);
  return created;
}

const activity = BackgroundActivity.makeBackgroundActivity({
  clientKind: "mobile",
  clientId: Effect.sync(() => {
    try {
      return `mobile-${loadOrCreateDeviceId()}`;
    } catch {
      return "ephemeral-mobile-client";
    }
  }),
  appState: { current: currentAppState, onChange: onAppStateChange },
});

export const layerObserver = activity.layerObserver;
export const layerReporter = activity.layerReporter;
