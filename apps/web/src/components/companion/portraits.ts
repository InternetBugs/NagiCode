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

export const defaultDisplay = {
  avatar: true,
  floating: true,
  sidebar: false,
  panel: true,
  docked: true,
  size: 64,
};

export type Display = typeof defaultDisplay;
export type Portrait = { url: string; preview: string; frames?: string[] };
type Library = {
  display: Display;
  images: Partial<Record<Action, Portrait>>;
  reference?: string;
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
  const reference = store.get("reference");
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
        reference: reference.result,
        display: {
          avatar: saved?.avatar ?? defaultDisplay.avatar,
          floating: saved?.floating ?? saved?.composer ?? defaultDisplay.floating,
          panel: saved?.panel ?? defaultDisplay.panel,
          sidebar: saved?.sidebar ?? defaultDisplay.sidebar,
          docked: saved?.docked ?? defaultDisplay.docked,
          size: saved?.size === 48 || saved?.size === 80 ? saved.size : defaultDisplay.size,
        },
        ready: true,
      });
      resolve();
    };
  });
}

async function writeEntry(
  key: Action | "display" | "reference",
  value: Portrait | Display | string | null,
) {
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

export async function referenceImage(file: Blob) {
  if (!file.type.startsWith("image/") || file.size > 16 * 1024 * 1024)
    throw new Error("Invalid reference");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.5, 0.25]) {
      const url = canvas.toDataURL("image/webp", quality);
      if (url.length < 320000) return url;
    }
    throw new Error("Reference too large");
  } finally {
    bitmap.close();
  }
}

export async function saveReference(reference: string) {
  await writeEntry("reference", reference || null);
  usePortraits.setState({ reference });
}

export function imageBlob(data: string) {
  const [meta, encoded] = data.split(",", 2);
  if (!meta || !encoded) throw new Error("Invalid artwork");
  return new Blob([Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))], {
    type: meta.slice(5, meta.indexOf(";")),
  });
}

export async function savePortrait(action: Action, file: Blob | null, sheet = false) {
  let portrait: Portrait | null = null;
  if (file) {
    const url = await readImage(file);
    const bitmap = await createImageBitmap(file, { resizeWidth: sheet ? 512 : 192 });
    try {
      const canvas = document.createElement("canvas");
      canvas.width = sheet ? bitmap.width / 2 : bitmap.width;
      canvas.height = Math.min(384, sheet ? bitmap.height / 2 : bitmap.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      if (sheet) {
        const frames = [0, 1, 2, 3].map((index) => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(
            bitmap,
            -(index % 2) * canvas.width,
            -Math.floor(index / 2) * canvas.height,
          );
          return canvas.toDataURL("image/webp");
        });
        portrait = { url: frames[0]!, preview: frames[0]!, frames };
      } else {
        ctx.drawImage(bitmap, 0, 0);
        portrait = { url, preview: canvas.toDataURL("image/webp") };
      }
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
