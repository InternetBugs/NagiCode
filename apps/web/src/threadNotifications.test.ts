import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import classicCompletionUrl from "./assets/notification-completion.mp3";
import kuiinCompletionUrl from "./assets/notification-completion-kuiin.mp3";

const SOUND_SECONDS = 0.6;

const audio = { currentTime: 0, started: 0 };

class FakeAudioContext {
  state = "running";
  destination = {};
  get currentTime() {
    return audio.currentTime;
  }
  resume() {
    return Promise.resolve();
  }
  decodeAudioData() {
    return Promise.resolve({ duration: SOUND_SECONDS });
  }
  createBufferSource() {
    return {
      buffer: null,
      connect() {},
      start() {
        audio.started += 1;
      },
    };
  }
}

async function loadUnlocked() {
  const notifications = await import("./threadNotifications");
  notifications.unlockNotificationAudio("classic");
  return notifications;
}

beforeEach(() => {
  vi.resetModules();
  audio.currentTime = 0;
  audio.started = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(0) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("playNotificationSound", () => {
  it("preloads both sounds on unlock and reuses them for playback", async () => {
    const { unlockNotificationAudio, playNotificationSound } = await loadUnlocked();
    expect(fetch).toHaveBeenCalledTimes(2);
    unlockNotificationAudio("classic");
    await playNotificationSound("completion", "classic", () => true);
    await playNotificationSound("input", "classic", () => true);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(audio.started).toBe(2);
  });

  it("plays the selected sound's own files", async () => {
    const { unlockNotificationAudio, playNotificationSound } = await loadUnlocked();
    unlockNotificationAudio("kuiin");
    await playNotificationSound("completion", "kuiin", () => true);
    expect(fetch).toHaveBeenCalledWith(classicCompletionUrl);
    expect(fetch).toHaveBeenCalledWith(kuiinCompletionUrl);
    expect(audio.started).toBe(1);
  });
});
