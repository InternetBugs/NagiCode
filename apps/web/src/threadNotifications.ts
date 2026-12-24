import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { ClientSettings, NotificationSound } from "@t3tools/contracts/settings";
import { msg, type Msg } from "gt-react";

import classicCompletionUrl from "./assets/notification-completion.mp3";
import classicInputUrl from "./assets/notification-input.mp3";
import chiptuneCompletionUrl from "./assets/notification-completion-chiptune.mp3";
import chiptuneInputUrl from "./assets/notification-input-chiptune.mp3";
import kuiinCompletionUrl from "./assets/notification-completion-kuiin.mp3";
import kuiinInputUrl from "./assets/notification-input-kuiin.mp3";
import magicCompletionUrl from "./assets/notification-completion-magic.mp3";
import magicInputUrl from "./assets/notification-input-magic.mp3";
import sparkleCompletionUrl from "./assets/notification-completion-sparkle.mp3";
import sparkleInputUrl from "./assets/notification-input-sparkle.mp3";

type NotificationMode = ClientSettings["notificationMode"];
export const NOTIFICATION_MODE_LABELS = {
  off: msg({ context: "notification setting, no notifications or sound" })`Off`,
  notifications: msg("Notifications only"),
  sound: msg("Sound only"),
  "notifications-and-sound": msg("Notifications with sound"),
} satisfies Record<NotificationMode, string | Msg>;

export type NotificationKind = "completion" | "input";

export const NOTIFICATION_SOUND_LABELS = {
  classic: msg({ context: "name of the default notification sound" })`Classic`,
  chiptune: msg({ context: "name of an 8-bit chiptune notification sound" })`Chiptune`,
  sparkle: msg({ context: "name of a sparkly chime notification sound" })`Sparkle`,
  kuiin: msg({ context: "name of a rising anime sweep notification sound" })`Kuiin`,
  magic: msg({ context: "name of a spell-chanting notification sound" })`Magic`,
} satisfies Record<NotificationSound, string | Msg>;

const NOTIFICATION_SOUND_URLS = {
  classic: { completion: classicCompletionUrl, input: classicInputUrl },
  chiptune: { completion: chiptuneCompletionUrl, input: chiptuneInputUrl },
  sparkle: { completion: sparkleCompletionUrl, input: sparkleInputUrl },
  kuiin: { completion: kuiinCompletionUrl, input: kuiinInputUrl },
  magic: { completion: magicCompletionUrl, input: magicInputUrl },
} satisfies Record<NotificationSound, Record<NotificationKind, string>>;

export function hasNotificationSound(mode: NotificationMode) {
  return mode === "sound" || mode === "notifications-and-sound";
}

export function hasDesktopNotifications(mode: NotificationMode) {
  return mode === "notifications" || mode === "notifications-and-sound";
}

const TAG_HASH_OFFSET_BASIS = 0xcbf29ce484222325n;
const TAG_HASH_PRIME = 0x100000001b3n;
const TAG_HASH_MASK = 0xffffffffffffffffn;

/** Windows drops toast notifications with the 73-character environment/thread tag. */
export function threadNotificationTag(environmentId: EnvironmentId, threadId: ThreadId): string {
  const key = `${environmentId}:${threadId}`;
  let hash = TAG_HASH_OFFSET_BASIS;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= BigInt(key.charCodeAt(index));
    hash = (hash * TAG_HASH_PRIME) & TAG_HASH_MASK;
  }
  return hash.toString(16).padStart(16, "0");
}

let originalFavicon: HTMLLinkElement | undefined;
let badgeFavicon: HTMLLinkElement | undefined;

export function setNotificationBadge(count: number) {
  const bridge = window.desktopBridge;
  let image: string | null = null;
  if (count > 0 && (!bridge || bridge.getClientPlatform() === "win32")) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#e5484d";
      context.beginPath();
      context.arc(32, 32, 28, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "white";
      context.font = `600 ${count > 9 ? 30 : 40}px "Segoe UI", sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(count > 9 ? "9+" : String(count), 32, 34);
      image = canvas.toDataURL("image/png");
    }
  }
  if (!bridge) {
    if (image) {
      if (!badgeFavicon) {
        originalFavicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? undefined;
        badgeFavicon = document.createElement("link");
        badgeFavicon.rel = "icon";
        badgeFavicon.type = "image/png";
        badgeFavicon.sizes.value = "64x64";
        originalFavicon?.remove();
        document.head.append(badgeFavicon);
      }
      badgeFavicon.href = image;
    } else if (badgeFavicon) {
      badgeFavicon.remove();
      badgeFavicon = undefined;
      if (originalFavicon) document.head.append(originalFavicon);
      originalFavicon = undefined;
    }
  }
  void bridge?.setNotificationBadge({ count, image }).catch(() => undefined);
}

let audioContext: AudioContext | undefined;
const buffers = new Map<string, Promise<AudioBuffer>>();
/** When each sound's current playback ends, on the audio context's clock. */
const playingUntil = new Map<string, number>();

function loadNotificationBuffer(context: AudioContext, url: string): Promise<AudioBuffer> {
  let buffer = buffers.get(url);
  if (!buffer) {
    buffer = fetch(url)
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .catch((error: unknown) => {
        buffers.delete(url);
        throw error;
      });
    buffers.set(url, buffer);
  }
  return buffer;
}

/** Called from a gesture so browsers allow later background playback. */
export function unlockNotificationAudio(sound: NotificationSound) {
  // Firefox's dom.webaudio.enabled=false removes AudioContext.
  if (typeof AudioContext === "undefined") return;
  audioContext ??= new AudioContext();
  void audioContext.resume().catch(() => undefined);
  // Fetch and decode during interaction so the first alert is ready when the thread finishes.
  for (const url of Object.values(NOTIFICATION_SOUND_URLS[sound])) {
    void loadNotificationBuffer(audioContext, url).catch(() => undefined);
  }
}

/** Auditions a sound from the settings row; plays even while notifications are off. */
export async function previewNotificationSound(sound: NotificationSound) {
  unlockNotificationAudio(sound);
  const context = audioContext;
  if (!context) return;
  if (context.state !== "running") await context.resume().catch(() => undefined);
  await playNotificationSound("completion", sound, () => true);
}

export async function playNotificationSound(
  kind: NotificationKind,
  sound: NotificationSound,
  shouldPlay: () => boolean,
) {
  if (!audioContext || audioContext.state !== "running") return;
  const context = audioContext;
  const url = NOTIFICATION_SOUND_URLS[sound][kind];
  try {
    const decoded = await loadNotificationBuffer(context, url);
    if (!shouldPlay() || context.state !== "running") return;
    // Coalesce same-sound bursts after decode to avoid clipping; input and completion alerts keep separate slots.
    if (context.currentTime < (playingUntil.get(url) ?? 0)) return;
    const source = context.createBufferSource();
    source.buffer = decoded;
    source.connect(context.destination);
    source.start();
    playingUntil.set(url, context.currentTime + decoded.duration);
  } catch {
    // A failed load is retried on the next alert.
  }
}
