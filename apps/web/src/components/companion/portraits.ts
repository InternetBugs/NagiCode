import {
  activeCompanionId,
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  DESKTOP_COMPANION_HEIGHT,
  IROHA_COMPANION_ID,
  type CompanionPortraitContentType,
  type CompanionPortraitMetadata,
  type EnvironmentId,
  type RunId,
} from "@t3tools/contracts";
import { companionApi } from "@t3tools/client-runtime/companion";
import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/shell";
import { msg, useGT } from "gt-react";
import { createContext, useEffect } from "react";
import { create } from "zustand";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { readEnvironmentScope, readPreparedConnection } from "~/state/session";
import { toastManager } from "../ui/toast";

export const actions = {
  idle: msg("Idle"),
  thinking: msg("Thinking"),
  reading: msg("Reading"),
  coding: msg("Editing files"),
  searching: msg("Searching"),
  running: msg("Running a command"),
  waiting: msg("Waiting for you"),
  success: msg("Completed"),
  failed: msg("Failed"),
  happy: msg("Happy"),
  sleepy: msg("Sleepy"),
  sleeping: msg("Sleeping"),
};

export type Action = keyof typeof actions;

export function currentAction(input: {
  waiting: boolean;
  working: boolean;
  status?: string | undefined;
  runId: RunId | undefined;
  items: readonly ThreadStructureVisibleTurnItem[];
  latestMessage?: string | undefined;
}): Action {
  if (input.waiting || input.status === "waiting") return "waiting";
  if (!input.working) {
    if (input.status === "failed") return "failed";
    if (
      input.status === "completed" &&
      /^(?:谢谢|辛苦了|好耶|太棒了|太好了|thank you|thanks|great job)/iu.test(
        input.latestMessage?.trimStart() ?? "",
      )
    )
      return "happy";
    return input.status === "completed" ? "success" : "idle";
  }
  // Progress updates between tools don't signal a new reasoning step.
  const activity = input.items.findLast(
    ({ item }) =>
      item.type !== "todo_list" &&
      item.type !== "checkpoint" &&
      item.type !== "notification" &&
      item.type !== "system_notice",
  )?.item;
  if (!activity || activity.runId !== input.runId) return "thinking";
  switch (activity.type) {
    case "command_execution":
      return "running";
    case "web_search":
      return "searching";
    case "file_search":
      return "reading";
    case "file_change":
      return "coding";
    default:
      return "thinking";
  }
}

export const portraitSizes = [280, 380, 480] as const;

const defaultDisplay = {
  avatar: true,
  floating: true,
  desktop: true,
  desktopHeight: Number(DESKTOP_COMPANION_HEIGHT.default),
  size: 380,
};

export type Display = typeof defaultDisplay;
type PortraitSync = {
  version?: string;
  contentType?: CompanionPortraitContentType;
  pending?: boolean;
};
export type Portrait =
  | ({ url: string; preview: string; frames?: string[]; video?: never } & PortraitSync)
  | ({ video: Blob; preview: string; frames?: never } & PortraitSync);
type Images = Partial<Record<Action, Portrait>>;
type Library = {
  display: Display;
  desktopOpen: boolean;
  images: Record<string, Images>;
};

export const usePortraits = create<Library>(() => ({
  display: defaultDisplay,
  desktopOpen: false,
  images: {},
}));

export const PortraitContext = createContext({ key: "", id: IROHA_COMPANION_ID });
const storeName = "portraits";
let connection: Promise<IDBDatabase> | undefined;

function openLibrary(originalKey: string) {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("t3-companion", 2);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) {
        request.result.createObjectStore(storeName);
        return;
      }
      // Version 1 stored the single character's artwork directly under each action.
      const store = request.transaction!.objectStore(storeName);
      for (const action of Object.keys(actions)) {
        const read = store.get(action);
        read.onsuccess = () => {
          if (read.result === undefined) return;
          store.put(read.result, [originalKey, action]);
          store.delete(action);
        };
      }
    };
    request.onerror = () => {
      connection = undefined;
      reject(request.error);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
  }));
}

const PASSIVE_SYNC_COOLDOWN_MS = 5_000;
const readers = new Map<string, { count: number; stop: () => void }>();
const syncQueues = new Map<string, Promise<void>>();
const lastSyncedAt = new Map<string, number>();

function parseKey(key: string): { environmentId: EnvironmentId; companionId: string } | null {
  try {
    const value: unknown = JSON.parse(key);
    if (Array.isArray(value) && typeof value[0] === "string" && typeof value[1] === "string") {
      return { environmentId: value[0] as EnvironmentId, companionId: value[1] };
    }
  } catch {
    return null;
  }
  return null;
}

function connectionFor(key: string) {
  const parsed = parseKey(key);
  if (!parsed) return null;
  if (
    !readEnvironmentScope(parsed.environmentId, AuthSettingsWriteScope) ||
    !readEnvironmentScope(parsed.environmentId, AuthProvidersManageScope)
  )
    return null;
  const prepared = readPreparedConnection(parsed.environmentId);
  if (!prepared) return null;
  return { ...parsed, api: companionApi(prepared) };
}

function updatePortraitState(key: string, action: Action, portrait: Portrait | null) {
  const { images } = usePortraits.getState();
  if (!images[key]) return;
  const next = { ...images[key] };
  if (portrait) next[action] = portrait;
  else delete next[action];
  usePortraits.setState({ images: { ...images, [key]: next } });
}

function enqueueSync(key: string, task: () => Promise<void>) {
  const previous = syncQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  syncQueues.set(key, next);
  void next
    .finally(() => {
      if (syncQueues.get(key) === next) syncQueues.delete(key);
    })
    .catch(() => undefined);
  return next;
}

export function usePortraitLibrary(
  environmentId: EnvironmentId,
  enabled = true,
  characterId?: string,
) {
  const gt = useGT();
  const settings = useEnvironmentSettings(environmentId);
  const id = characterId ?? activeCompanionId(settings);
  const key = JSON.stringify([environmentId, id]);
  // A different device may already have selected a new character before this device upgrades.
  const hasLegacy =
    id === "legacy" || settings.companionLibrary?.inactive.some((entry) => entry.id === "legacy");
  const originalKey = JSON.stringify([environmentId, hasLegacy ? "legacy" : IROHA_COMPANION_ID]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Share IndexedDB images between visible chats, release videos after the last view closes, and reconcile the server library while visible.
  useEffect(() => {
    if (!enabled) return;
    const active = readers.get(key);
    if (active) {
      active.count++;
    } else {
      void readPortraits(key, originalKey)
        .then(() => {
          void enqueueSync(key, () => syncPortraits(key, originalKey)).catch(() => undefined);
        })
        .catch(() => toastManager.add({ type: "error", title: gt`Could not load portraits` }));
      const sync = () => {
        if (!readers.has(key) || syncQueues.has(key)) return;
        const last = lastSyncedAt.get(key) ?? 0;
        if (Date.now() - last < PASSIVE_SYNC_COOLDOWN_MS) return;
        void enqueueSync(key, () => syncPortraits(key, originalKey)).catch(() => undefined);
      };
      const onVisibility = () => {
        if (document.visibilityState === "visible") sync();
      };
      const timer = window.setInterval(onVisibility, 30_000);
      window.addEventListener("focus", sync);
      document.addEventListener("visibilitychange", onVisibility);
      readers.set(key, {
        count: 1,
        stop: () => {
          window.clearInterval(timer);
          window.removeEventListener("focus", sync);
          document.removeEventListener("visibilitychange", onVisibility);
        },
      });
    }
    return () => {
      const reader = readers.get(key);
      if (!reader) return;
      reader.count--;
      if (reader.count > 0) return;
      reader.stop();
      readers.delete(key);
      lastSyncedAt.delete(key);
      const images = { ...usePortraits.getState().images };
      delete images[key];
      usePortraits.setState({ images });
    };
  }, [key, originalKey, enabled, gt]);
  return { key, id };
}

async function loadPortraits(key: string, originalKey: string) {
  const database = await openLibrary(originalKey);
  const transaction = database.transaction(storeName);
  const store = transaction.objectStore(storeName);
  const images: Images = {};
  const display = store.get("display");
  for (const action of Object.keys(actions) as Action[]) {
    const read = store.get([key, action]);
    read.onsuccess = () => {
      if (read.result) images[action] = read.result;
    };
  }
  let nextDisplay = defaultDisplay;
  await new Promise<void>((resolve, reject) => {
    transaction.onabort = () => reject(transaction.error);
    transaction.oncomplete = () => {
      const saved: (Partial<Display> & { composer?: boolean }) | undefined = display.result;
      nextDisplay = {
        avatar: saved?.avatar ?? defaultDisplay.avatar,
        floating: saved?.floating ?? saved?.composer ?? defaultDisplay.floating,
        desktop: saved?.desktop ?? defaultDisplay.desktop,
        desktopHeight:
          saved?.desktopHeight !== undefined &&
          Number.isInteger(saved.desktopHeight) &&
          saved.desktopHeight >= DESKTOP_COMPANION_HEIGHT.min &&
          saved.desktopHeight <= DESKTOP_COMPANION_HEIGHT.max
            ? saved.desktopHeight
            : defaultDisplay.desktopHeight,
        size:
          saved?.size === 280 || saved?.size === 380 || saved?.size === 480
            ? saved.size
            : saved?.size === 48 || saved?.size === 160 || saved?.size === 180
              ? 280
              : saved?.size === 240
                ? 380
                : saved?.size === 300
                  ? 480
                  : defaultDisplay.size,
      };
      resolve();
    };
  });
  return { images, display: nextDisplay };
}

async function readPortraits(key: string, originalKey: string) {
  const { images, display } = await loadPortraits(key, originalKey);
  if (readers.has(key))
    usePortraits.setState((state) => ({
      images: { ...state.images, [key]: images },
      display,
    }));
}

async function writeEntries(update: (store: IDBObjectStore) => void) {
  const database = await connection;
  if (!database) throw new Error("Portrait library unavailable");
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    update(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

function portraitContentType(portrait: Portrait): CompanionPortraitContentType | undefined {
  if (portrait.contentType) return portrait.contentType;
  if ("video" in portrait) {
    if (portrait.video.type === "video/mp4" || portrait.video.type === "video/webm") {
      return portrait.video.type;
    }
    return undefined;
  }
  const match = /^data:(image\/(?:gif|jpeg|png|webp));base64,/.exec(portrait.url);
  return match?.[1] as CompanionPortraitContentType | undefined;
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function portraitBase64(portrait: Portrait): Promise<string> {
  if ("video" in portrait) return blobBase64(portrait.video);
  const comma = portrait.url.indexOf(",");
  if (comma < 0) throw new Error("Invalid portrait");
  return portrait.url.slice(comma + 1);
}

async function downloadPortrait(key: string, metadata: CompanionPortraitMetadata) {
  const connection = connectionFor(key);
  if (!connection) throw new Error("Portrait sync unavailable");
  const bytes = await runEnvironmentRequest(
    connection.api.portrait(connection.companionId, metadata.action),
  );
  const blob = new File([bytes as BlobPart], metadata.action, { type: metadata.contentType });
  const sync: PortraitSync = {
    version: metadata.version,
    contentType: metadata.contentType,
    pending: false,
  };
  if (metadata.sheet) return { ...(await splitPortraitSheet(blob, metadata.preview)), ...sync };
  if (!metadata.preview) return { ...(await importPortrait(blob)), ...sync };
  if (metadata.contentType.startsWith("video/")) {
    return { video: blob, preview: metadata.preview, ...sync } satisfies Portrait;
  }
  return { url: await readImage(blob), preview: metadata.preview, ...sync } satisfies Portrait;
}

async function uploadPortraitToServer(key: string, action: Action, portrait: Portrait) {
  const connection = connectionFor(key);
  if (!connection) return portrait;
  const contentType = portraitContentType(portrait);
  if (!contentType) throw new Error("Unsupported portrait type");
  const metadata = await runEnvironmentRequest(
    connection.api.uploadPortrait({
      companionId: connection.companionId,
      action,
      contentType,
      preview: portrait.preview,
      data: await portraitBase64(portrait),
    }),
  );
  return {
    ...portrait,
    version: metadata.version,
    contentType: metadata.contentType,
    pending: false,
  } satisfies Portrait;
}

async function readPortraitEntry(
  key: string,
  originalKey: string,
  action: Action,
): Promise<Portrait | undefined> {
  const database = await openLibrary(originalKey);
  return new Promise<Portrait | undefined>((resolve, reject) => {
    const transaction = database.transaction(storeName);
    const read = transaction.objectStore(storeName).get([key, action]);
    read.onsuccess = () => resolve(read.result as Portrait | undefined);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function syncPortraits(key: string, originalKey: string) {
  if (!readers.has(key)) return;
  const connection = connectionFor(key);
  if (!connection) return;
  const library = await runEnvironmentRequest(connection.api.portraits());
  lastSyncedAt.set(key, Date.now());
  if (!readers.has(key)) return;
  const remote = new Map(
    library.portraits
      .filter((portrait) => portrait.companionId === connection.companionId)
      .map((portrait) => [portrait.action, portrait]),
  );
  const local =
    usePortraits.getState().images[key] ?? (await loadPortraits(key, originalKey)).images;
  for (const action of Object.keys(actions) as Action[]) {
    const localPortrait = local[action];
    const serverPortrait = remote.get(action);
    try {
      if (localPortrait?.pending) {
        const uploaded = await uploadPortraitToServer(key, action, localPortrait);
        if (uploaded !== localPortrait) {
          await writeEntries((store) => store.put(uploaded, [key, action]));
          updatePortraitState(key, action, uploaded);
        }
        continue;
      }
      if (serverPortrait) {
        if (localPortrait?.version === serverPortrait.version) continue;
        // Another tab on this origin may have already written the updated entry to IndexedDB.
        const stored = await readPortraitEntry(key, originalKey, action);
        if (stored?.version === serverPortrait.version) {
          updatePortraitState(key, action, stored);
          continue;
        }
        const downloaded = await downloadPortrait(key, serverPortrait);
        await writeEntries((store) => store.put(downloaded, [key, action]));
        updatePortraitState(key, action, downloaded);
      } else if (localPortrait) {
        if (localPortrait.version) {
          await writeEntries((store) => store.delete([key, action]));
          updatePortraitState(key, action, null);
        } else {
          const uploaded = await uploadPortraitToServer(key, action, localPortrait);
          await writeEntries((store) => store.put(uploaded, [key, action]));
          updatePortraitState(key, action, uploaded);
        }
      }
    } catch {
      // Keep the local portrait and retry on the next sync.
    }
  }
}

export async function saveDisplay(display: Display) {
  await writeEntries((store) => store.put(display, "display"));
  usePortraits.setState({ display });
}

export function deletePortraits(key: string) {
  return enqueueSync(key, async () => {
    const connection = connectionFor(key);
    if (!connection) throw new Error("Portrait sync unavailable");
    await runEnvironmentRequest(connection.api.deletePortraits(connection.companionId));
    await writeEntries((store) => {
      for (const action of Object.keys(actions)) store.delete([key, action]);
    });
    const { images } = usePortraits.getState();
    if (images[key]) usePortraits.setState({ images: { ...images, [key]: {} } });
  });
}

async function readImage(blob: Blob): Promise<string> {
  if (
    !["image/gif", "image/jpeg", "image/png", "image/webp"].includes(blob.type) ||
    blob.size > 16 * 1024 * 1024
  ) {
    throw new Error("Invalid portrait");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function splitPortraitSheet(blob: Blob, poster: string) {
  const sheet = await createImageBitmap(blob);
  try {
    const width = sheet.width / 2;
    const height = sheet.height / 2;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 768 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    const frames = Array.from({ length: 4 }, (_, index) => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      const x = (index % 2) * width;
      const y = Math.floor(index / 2) * height;
      context.drawImage(sheet, x, y, width, height, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", 0.92);
    });
    return { url: frames[0]!, preview: poster || frames[0]!, frames };
  } finally {
    sheet.close();
  }
}

function thumbnail(source: HTMLVideoElement | ImageBitmap) {
  const width = "videoWidth" in source ? source.videoWidth : source.width;
  const height = "videoHeight" in source ? source.videoHeight : source.height;
  if (!width || !height) throw new Error("Missing portrait frame");
  const scale = Math.min(1, 384 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp");
}

async function videoPortrait(file: Blob): Promise<Portrait> {
  const src = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Video load timed out")), 15000);
      video.onloadeddata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Cannot play video"));
      };
      video.src = src;
    });
    return { video: file, preview: thumbnail(video) };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(src);
  }
}

async function importPortrait(file: File): Promise<Portrait> {
  if (
    file.type === "video/mp4" ||
    file.type === "video/webm" ||
    (!file.type && /\.(?:mp4|webm)$/i.test(file.name))
  ) {
    const mime = file.type || (/\.webm$/i.test(file.name) ? "video/webm" : "video/mp4");
    return videoPortrait(file.slice(0, file.size, mime));
  }
  const url = await readImage(file);
  const bitmap = await createImageBitmap(file);
  try {
    return { url, preview: thumbnail(bitmap) };
  } finally {
    bitmap.close();
  }
}

export function savePortrait(key: string, action: Action, file: File | null) {
  return enqueueSync(key, async () => {
    const portrait = file ? { ...(await importPortrait(file)), pending: true } : null;
    if (portrait) {
      await writeEntries((store) => store.put(portrait, [key, action]));
      updatePortraitState(key, action, portrait);
      const uploaded = await uploadPortraitToServer(key, action, portrait);
      if (uploaded !== portrait) {
        await writeEntries((store) => store.put(uploaded, [key, action]));
        updatePortraitState(key, action, uploaded);
      }
      return;
    }
    const connection = connectionFor(key);
    if (!connection) throw new Error("Portrait sync unavailable");
    await runEnvironmentRequest(connection.api.deletePortrait(connection.companionId, action));
    await writeEntries((store) => store.delete([key, action]));
    updatePortraitState(key, action, null);
  });
}
