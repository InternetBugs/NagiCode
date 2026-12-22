import { create } from "zustand";
import { msg } from "gt-react";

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
  activity?: string | undefined;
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
  switch (input.activity) {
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

export const portraitSizes = [180, 240, 300] as const;

export const defaultDisplay = {
  avatar: true,
  floating: true,
  panel: true,
  docked: true,
  size: 240,
};

export type Display = typeof defaultDisplay;
export type Portrait =
  | { url: string; preview: string; frames?: string[]; video?: never }
  | { video: Blob; preview: string; frames?: never };
type Library = {
  display: Display;
  images: Partial<Record<Action, Portrait>>;
  ready: boolean;
};

export const usePortraits = create<Library>(() => ({
  display: defaultDisplay,
  images: {},
  ready: false,
}));

const storeName = "portraits";
let connection: Promise<IDBDatabase> | undefined;
function openLibrary() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("t3-companion", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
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

let loading: Promise<void> | undefined;
export function loadPortraits() {
  if (usePortraits.getState().ready) return Promise.resolve();
  return (loading ??= readPortraits().finally(() => {
    loading = undefined;
  }));
}

async function readPortraits() {
  const database = await openLibrary();
  const transaction = database.transaction(storeName);
  const store = transaction.objectStore(storeName);
  const images: Library["images"] = {};
  const display = store.get("display");
  for (const action of Object.keys(actions) as Action[]) {
    const read = store.get(action);
    read.onsuccess = () => {
      if (read.result) images[action] = read.result;
    };
  }
  await new Promise<void>((resolve, reject) => {
    transaction.onabort = () => reject(transaction.error);
    transaction.oncomplete = () => {
      const saved: (Partial<Display> & { composer?: boolean }) | undefined = display.result;
      usePortraits.setState({
        images,
        display: {
          avatar: saved?.avatar ?? defaultDisplay.avatar,
          floating: saved?.floating ?? saved?.composer ?? defaultDisplay.floating,
          panel: saved?.panel ?? defaultDisplay.panel,
          docked: saved?.docked ?? defaultDisplay.docked,
          size:
            saved?.size === 180 || saved?.size === 240 || saved?.size === 300
              ? saved.size
              : saved?.size === 48 || saved?.size === 160
                ? 180
                : defaultDisplay.size,
        },
        ready: true,
      });
      resolve();
    };
  });
}

async function writeEntry(key: Action | "display", value: Portrait | Display | null) {
  await loadPortraits();
  const database = await openLibrary();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    if (value === null) store.delete(key);
    else store.put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function saveDisplay(display: Display) {
  await writeEntry("display", display);
  usePortraits.setState({ display });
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

export async function savePortrait(action: Action, file: File | null) {
  const portrait = file ? await importPortrait(file) : null;
  await writeEntry(action, portrait);
  const images = { ...usePortraits.getState().images };
  if (portrait) images[action] = portrait;
  else delete images[action];
  usePortraits.setState({ images });
}
