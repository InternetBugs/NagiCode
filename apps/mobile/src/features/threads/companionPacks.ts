import { companionApi } from "@t3tools/client-runtime/companion";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import type {
  CompanionPackCatalog,
  CompanionPackTier,
  CompanionPortraitAction,
  EnvironmentId,
} from "@t3tools/contracts";
import { findCompanionPackSpec, isBundledCompanionPack } from "@t3tools/shared/companionPacks";
import * as Effect from "effect/Effect";
import { useEffect, useSyncExternalStore } from "react";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";

type PreparedConnection = Parameters<typeof companionApi>[0];

const PACK_STORAGE_DIR = "companion-packs";
const HOST_POLL_INTERVAL_MS = 800;
const HOST_POLL_TIMEOUT_MS = 5 * 60_000;

export interface MobileInstalledPack {
  readonly companionId: string;
  readonly tier: CompanionPackTier;
  readonly version: string;
  readonly size: number;
  readonly actions: Readonly<Record<string, string>>;
  readonly fileUris: Readonly<Record<string, string>>;
}

export interface MobilePackTransferState {
  readonly status: "downloading" | "error";
  readonly progress: number | null;
  readonly error?: string;
}

interface MobilePackStoreState {
  readonly hydrated: boolean;
  readonly catalogs: Readonly<Record<string, CompanionPackCatalog>>;
  readonly installed: Readonly<Record<string, MobileInstalledPack>>;
  readonly transfers: Readonly<Record<string, MobilePackTransferState>>;
}

let storeState: MobilePackStoreState = {
  hydrated: false,
  catalogs: {},
  installed: {},
  transfers: {},
};

const listeners = new Set<() => void>();
let hydrationPromise: Promise<void> | null = null;
const inFlightCatalogs = new Map<string, Promise<CompanionPackCatalog | null>>();
const inFlightDownloads = new Map<string, Promise<MobileInstalledPack>>();

export function mobilePackKey(companionId: string, tier: CompanionPackTier): string {
  return `${companionId}:${tier}`;
}

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return storeState;
}

function setCatalog(environmentId: EnvironmentId, catalog: CompanionPackCatalog) {
  storeState = {
    ...storeState,
    catalogs: { ...storeState.catalogs, [environmentId]: catalog },
  };
  emit();
}

function setTransfer(key: string, transfer: MobilePackTransferState | null) {
  const next = { ...storeState.transfers };
  if (transfer === null) {
    delete next[key];
  } else {
    next[key] = transfer;
  }
  storeState = { ...storeState, transfers: next };
  emit();
}

function setInstalled(key: string, pack: MobileInstalledPack | null) {
  const next = { ...storeState.installed };
  if (pack === null) {
    delete next[key];
  } else {
    next[key] = pack;
  }
  storeState = { ...storeState, installed: next };
  emit();
}

function runCompanionEffect<A, E>(effect: Effect.Effect<A, E, never>): Promise<A> {
  return Effect.runPromise(effect);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function hydrateMobileInstalledPacks(): Promise<void> {
  if (storeState.hydrated) return Promise.resolve();
  if (hydrationPromise) return hydrationPromise;

  hydrationPromise = (async () => {
    try {
      const { Directory, File, Paths } = await import("expo-file-system");
      const root = new Directory(Paths.document, PACK_STORAGE_DIR);
      const loaded: Record<string, MobileInstalledPack> = {};

      if (root.exists) {
        for (const companionEntry of root.list()) {
          if (!(companionEntry instanceof Directory)) continue;
          const companionId = companionEntry.name;
          for (const tier of ["standard", "hd"] as const) {
            const tierDir = new Directory(companionEntry, tier);
            if (!tierDir.exists) continue;
            const metaFile = new File(tierDir, "installed.json");
            if (!metaFile.exists) continue;
            try {
              const raw = await metaFile.text();
              const parsed = JSON.parse(raw) as Partial<MobileInstalledPack>;
              if (
                parsed.companionId !== companionId ||
                parsed.tier !== tier ||
                typeof parsed.version !== "string" ||
                !parsed.actions ||
                typeof parsed.actions !== "object"
              ) {
                continue;
              }
              const uniqueFiles = Array.from(new Set(Object.values(parsed.actions)));
              const fileUris: Record<string, string> = {};
              let totalSize = 0;
              let complete = true;
              for (const fileName of uniqueFiles) {
                if (typeof fileName !== "string") {
                  complete = false;
                  break;
                }
                const media = new File(tierDir, fileName);
                if (!media.exists || (media.size ?? 0) <= 0) {
                  complete = false;
                  break;
                }
                fileUris[fileName] = media.uri;
                totalSize += media.size ?? 0;
              }
              if (!complete) continue;
              loaded[mobilePackKey(companionId, tier)] = {
                companionId,
                tier,
                version: parsed.version,
                size: totalSize > 0 ? totalSize : (parsed.size ?? 0),
                actions: parsed.actions,
                fileUris,
              };
            } catch {
              // Skip unreadable or corrupted pack metadata.
            }
          }
        }
      }

      storeState = {
        ...storeState,
        hydrated: true,
        installed: { ...loaded, ...storeState.installed },
      };
      emit();
    } catch {
      storeState = { ...storeState, hydrated: true };
      emit();
    }
  })().finally(() => {
    hydrationPromise = null;
  });

  return hydrationPromise;
}

export function refreshMobilePackCatalog(
  environmentId: EnvironmentId,
  prepared: PreparedConnection,
): Promise<CompanionPackCatalog | null> {
  const existing = inFlightCatalogs.get(environmentId);
  if (existing) return existing;
  const task = runCompanionEffect(
    companionApi(prepared).packs().pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
  )
    .then((catalog) => {
      setCatalog(environmentId, catalog);
      return catalog;
    })
    .catch(() => null)
    .finally(() => {
      if (inFlightCatalogs.get(environmentId) === task) {
        inFlightCatalogs.delete(environmentId);
      }
    });
  inFlightCatalogs.set(environmentId, task);
  return task;
}

async function writeBytesAtomically(
  directory: import("expo-file-system").Directory,
  fileName: string,
  bytes: Uint8Array,
): Promise<string> {
  const { File } = await import("expo-file-system");
  directory.create({ idempotent: true, intermediates: true });
  const target = new File(directory, fileName);
  const temp = new File(directory, `${fileName}.${Date.now()}.tmp`);
  try {
    temp.create({ intermediates: true, overwrite: true });
    temp.write(bytes);
    temp.moveSync(target, { overwrite: true });
    return target.uri;
  } catch (error) {
    try {
      if (temp.exists) temp.delete();
    } catch {}
    throw error;
  }
}

async function writeTextAtomically(
  directory: import("expo-file-system").Directory,
  fileName: string,
  text: string,
): Promise<void> {
  const { File } = await import("expo-file-system");
  directory.create({ idempotent: true, intermediates: true });
  const target = new File(directory, fileName);
  const temp = new File(directory, `${fileName}.${Date.now()}.tmp`);
  try {
    temp.create({ intermediates: true, overwrite: true });
    temp.write(text);
    temp.moveSync(target, { overwrite: true });
  } catch (error) {
    try {
      if (temp.exists) temp.delete();
    } catch {}
    throw error;
  }
}

/**
 * Downloads an animation pack onto this mobile device on explicit user request:
 * ensures the connected host has the pack (triggering host download from GitHub Releases if needed),
 * then copies the verified MP4 files into persistent device storage.
 */
export function downloadMobilePack(
  environmentId: EnvironmentId,
  prepared: PreparedConnection,
  companionId: string,
  tier: CompanionPackTier,
): Promise<MobileInstalledPack> {
  const key = mobilePackKey(companionId, tier);
  const existing = inFlightDownloads.get(key);
  if (existing) return existing;

  const task = (async () => {
    setTransfer(key, { status: "downloading", progress: 0 });
    const api = companionApi(prepared);
    let catalog = await runCompanionEffect(
      api.packs().pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
    );
    setCatalog(environmentId, catalog);

    let hostEntry = catalog.packs.find(
      (entry) => entry.companionId === companionId && entry.tier === tier,
    );
    if (!hostEntry) {
      throw new Error("unknown_pack");
    }

    if (hostEntry.status !== "installed") {
      catalog = await runCompanionEffect(
        api
          .installPack(companionId, tier)
          .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
      );
      setCatalog(environmentId, catalog);
      hostEntry = catalog.packs.find(
        (entry) => entry.companionId === companionId && entry.tier === tier,
      );

      const deadline = Date.now() + HOST_POLL_TIMEOUT_MS;
      while (hostEntry?.status === "downloading" && Date.now() < deadline) {
        const hostRatio =
          hostEntry.size > 0 && hostEntry.downloadedBytes !== undefined
            ? Math.min(1, hostEntry.downloadedBytes / hostEntry.size)
            : null;
        setTransfer(key, {
          status: "downloading",
          progress: hostRatio !== null ? Math.round(hostRatio * 70) : null,
        });
        await sleep(HOST_POLL_INTERVAL_MS);
        catalog = await runCompanionEffect(
          api.packs().pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
        );
        setCatalog(environmentId, catalog);
        hostEntry = catalog.packs.find(
          (entry) => entry.companionId === companionId && entry.tier === tier,
        );
      }

      if (!hostEntry || hostEntry.status !== "installed") {
        throw new Error(hostEntry?.error ?? "host_download_failed");
      }
    }

    const { Directory, Paths } = await import("expo-file-system");
    const targetDir = new Directory(Paths.document, PACK_STORAGE_DIR, companionId, tier);
    const uniqueFiles = Array.from(new Set(Object.values(hostEntry.actions)));
    const fileUris: Record<string, string> = {};
    let totalBytes = 0;

    for (let index = 0; index < uniqueFiles.length; index += 1) {
      const fileName = uniqueFiles[index]!;
      const bytes = await runCompanionEffect(
        api
          .packFile(companionId, tier, fileName)
          .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
      );
      const uri = await writeBytesAtomically(targetDir, fileName, bytes);
      fileUris[fileName] = uri;
      totalBytes += bytes.length;
      const transferRatio = (index + 1) / Math.max(1, uniqueFiles.length);
      setTransfer(key, {
        status: "downloading",
        progress: Math.min(99, 70 + Math.round(transferRatio * 29)),
      });
    }

    const installedPack: MobileInstalledPack = {
      companionId,
      tier,
      version: hostEntry.installedVersion ?? hostEntry.version,
      size: totalBytes,
      actions: hostEntry.actions,
      fileUris,
    };
    await writeTextAtomically(
      targetDir,
      "installed.json",
      JSON.stringify({
        companionId: installedPack.companionId,
        tier: installedPack.tier,
        version: installedPack.version,
        size: installedPack.size,
        actions: installedPack.actions,
      }),
    );

    setInstalled(key, installedPack);
    setTransfer(key, null);
    return installedPack;
  })()
    .catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : "download_failed";
      setTransfer(key, { status: "error", progress: null, error: reason });
      throw error;
    })
    .finally(() => {
      if (inFlightDownloads.get(key) === task) {
        inFlightDownloads.delete(key);
      }
    });

  inFlightDownloads.set(key, task);
  return task;
}

export async function deleteMobileLocalPack(
  companionId: string,
  tier: CompanionPackTier,
): Promise<void> {
  const key = mobilePackKey(companionId, tier);
  const { Directory, Paths } = await import("expo-file-system");
  const docDir = new Directory(Paths.document, PACK_STORAGE_DIR, companionId, tier);
  if (docDir.exists) docDir.delete();
  // Clean up any legacy cache directory from earlier builds.
  const cacheCompanionDir = new Directory(Paths.cache, PACK_STORAGE_DIR, companionId);
  if (cacheCompanionDir.exists) {
    for (const child of cacheCompanionDir.list()) {
      if (child.name.startsWith(`${tier}-v`)) child.delete();
    }
  }
  setInstalled(key, null);
  setTransfer(key, null);
}

export async function deleteAllMobileLocalPacks(): Promise<void> {
  const { Directory, Paths } = await import("expo-file-system");
  const docRoot = new Directory(Paths.document, PACK_STORAGE_DIR);
  if (docRoot.exists) docRoot.delete();
  const cacheRoot = new Directory(Paths.cache, PACK_STORAGE_DIR);
  if (cacheRoot.exists) cacheRoot.delete();
  storeState = {
    ...storeState,
    installed: {},
    transfers: {},
  };
  emit();
}

export function resolveLocalMobilePackUri(
  installed: Readonly<Record<string, MobileInstalledPack>>,
  companionId: string,
  action: CompanionPortraitAction,
  preferHd: boolean,
): string | undefined {
  const hd = installed[mobilePackKey(companionId, "hd")];
  const standard = installed[mobilePackKey(companionId, "standard")];
  const chosen = preferHd ? (hd ?? standard) : (standard ?? hd);
  if (!chosen) return undefined;
  const fileName = chosen.actions[action];
  if (!fileName) return undefined;
  return chosen.fileUris[fileName];
}

export function totalMobileLocalPackBytes(
  installed: Readonly<Record<string, MobileInstalledPack>>,
): number {
  let total = 0;
  for (const pack of Object.values(installed)) {
    total += pack.size;
  }
  return total;
}

export function mobileStandardPackSize(
  catalog: CompanionPackCatalog | undefined,
  companionId: string,
): number | null {
  if (isBundledCompanionPack(companionId, "standard")) return 0;
  const entry = catalog?.packs.find(
    (item) => item.companionId === companionId && item.tier === "standard",
  );
  if (entry) return entry.size;
  return findCompanionPackSpec(companionId, "standard")?.size ?? null;
}

export function useMobilePacksState() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Hydrate locally downloaded animation packs from device storage once.
  useEffect(() => {
    if (!snapshot.hydrated) {
      void hydrateMobileInstalledPacks();
    }
  }, [snapshot.hydrated]);

  return snapshot;
}

export function useMobilePackCatalog(
  environmentId: EnvironmentId | null,
  prepared: PreparedConnection | null,
  enabled: boolean,
): CompanionPackCatalog | undefined {
  const snapshot = useMobilePacksState();
  const catalog = environmentId ? snapshot.catalogs[environmentId] : undefined;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fetch the host pack catalog on mount when viewing pack controls.
  useEffect(() => {
    if (!enabled || !environmentId || !prepared) return;
    if (!storeState.catalogs[environmentId]) {
      void refreshMobilePackCatalog(environmentId, prepared);
    }
  }, [environmentId, prepared, enabled]);

  return catalog;
}
