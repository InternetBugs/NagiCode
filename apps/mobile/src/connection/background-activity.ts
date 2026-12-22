import { BackgroundActivity } from "@t3tools/client-runtime/rpc";
import * as Effect from "effect/Effect";
import { AppState } from "react-native";

import { uuidv4 } from "../lib/uuid";
import { MobileSecureStorage } from "../persistence/mobile-secure-storage";

const DEVICE_ID_KEY = "t3code.agent-awareness.device-id";

const loadOrCreateDeviceId = Effect.gen(function* () {
  const storage = yield* MobileSecureStorage;
  const existing = yield* storage.getItem(DEVICE_ID_KEY);
  if (existing?.trim()) return existing;
  const created = yield* Effect.try({
    try: uuidv4,
    catch: (cause) => ({ _tag: "MobileDeviceIdGenerationError" as const, cause }),
  });
  yield* storage.setItem(DEVICE_ID_KEY, created);
  return created;
});

const activity = BackgroundActivity.makeBackgroundActivity({
  clientKind: "mobile",
  clientId: loadOrCreateDeviceId.pipe(
    Effect.map((deviceId) => `mobile-${deviceId}`),
    Effect.orElseSucceed(() => "ephemeral-mobile-client"),
  ),
  appState: {
    current: () => AppState.currentState,
    onChange: (listener) => {
      const subscription = AppState.addEventListener("change", listener);
      return () => subscription.remove();
    },
  },
});

export const layerObserver = activity.layerObserver;
export const layerReporter = activity.layerReporter;
