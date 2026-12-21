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
}): Action {
  if (input.waiting || input.status === "waiting") return "waiting";
  if (!input.working) {
    if (input.status === "failed") return "failed";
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

export const defaultDisplay = {
  avatar: true,
  composer: true,
  sidebar: false,
  panel: true,
  size: 94,
  left: false,
};

export type Display = typeof defaultDisplay;
type Portrait = { url: string; preview: string };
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
      usePortraits.setState({ images, display: display.result ?? defaultDisplay, ready: true });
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

export async function readImage(blob: Blob): Promise<string> {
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

export async function savePortrait(action: Action, file: Blob | null) {
  let portrait: Portrait | null = null;
  if (file) {
    const url = await readImage(file);
    const bitmap = await createImageBitmap(file, { resizeWidth: 192 });
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = Math.min(384, bitmap.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(bitmap, 0, 0);
      portrait = { url, preview: canvas.toDataURL("image/webp") };
    } finally {
      bitmap.close();
    }
  }
  await writeEntry(action, portrait);
  const images = { ...usePortraits.getState().images };
  if (portrait) images[action] = portrait;
  else delete images[action];
  usePortraits.setState({ images });
}
