import { companionApi } from "@t3tools/client-runtime/companion";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";

type PreparedConnection = Parameters<typeof companionApi>[0];
import type {
  CompanionPackCatalog,
  CompanionPackTier,
  CompanionPortraitAction,
  EnvironmentId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { useEffect, useSyncExternalStore } from "react";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";

const PACK_CACHE_DIR = "companion-packs";
const DOWNLOAD_POLL_MS = 1_000;

export interface MobilePackFileTarget {
  readonly companionId: string;
  readonly tier: CompanionPackTier;
  readonly version: string;
  readonly file: string;
}

interface MobilePackStoreState {
  readonly catalogs: Readonly<Record<string, CompanionPackCatalog>>;
  readonly localUris: Readonly<Record<string, string>>;
}

let storeState: MobilePackStoreState = {
  catalogs: {},
  localUris: {},
};

const listeners = new Set<() => void>();
const inFlightCatalogs = new Map<string, Promise<CompanionPackCatalog | null>>();
const inFlightFiles = new Map<string, Promise<string | null>>();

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

function setLocalUri(key: string, uri: string) {
  if (storeState.localUris[key] === uri) return;
  storeState = {
    ...storeState,
    localUris: { ...storeState.localUris, [key]: uri },
  };
  emit();
}

export function mobilePackFileKey(target: MobilePackFileTarget): string {
  return `${target.companionId}:${target.tier}:${target.version}:${target.file}`;
}

function runCompanionEffect<A, E>(effect: Effect.Effect<A, E, never>): Promise<A> {
  return Effect.runPromise(effect);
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

export async function installMobilePack(
  environmentId: EnvironmentId,
  prepared: PreparedConnection,
  companionId: string,
  tier: CompanionPackTier,
): Promise<CompanionPackCatalog> {
  const catalog = await runCompanionEffect(
    companionApi(prepared)
      .installPack(companionId, tier)
      .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
  );
  setCatalog(environmentId, catalog);
  return catalog;
}

export async function deleteMobileHostPack(
  environmentId: EnvironmentId,
  prepared: PreparedConnection,
  companionId: string,
  tier: CompanionPackTier,
): Promise<CompanionPackCatalog> {
  const catalog = await runCompanionEffect(
    companionApi(prepared)
      .deletePack(companionId, tier)
      .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
  );
  setCatalog(environmentId, catalog);
  await clearMobilePackCache(companionId, tier);
  return catalog;
}

export async function clearMobilePackCache(
  companionId?: string,
  tier?: CompanionPackTier,
): Promise<void> {
  const { Directory, Paths } = await import("expo-file-system");
  const root = new Directory(Paths.cache, PACK_CACHE_DIR);
  if (!companionId) {
    if (root.exists) root.delete();
    storeState = { ...storeState, localUris: {} };
    emit();
    return;
  }
  const companionDir = new Directory(root, companionId);
  if (companionDir.exists) {
    if (!tier) {
      companionDir.delete();
    } else {
      for (const child of companionDir.list()) {
        if (child.name.startsWith(`${tier}-v`)) {
          child.delete();
        }
      }
    }
  }
  const prefix = tier ? `${companionId}:${tier}:` : `${companionId}:`;
  const nextLocalUris: Record<string, string> = {};
  for (const [key, uri] of Object.entries(storeState.localUris)) {
    if (!key.startsWith(prefix)) nextLocalUris[key] = uri;
  }
  storeState = { ...storeState, localUris: nextLocalUris };
  emit();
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

export function ensureMobilePackFile(
  prepared: PreparedConnection,
  target: MobilePackFileTarget,
): Promise<string | null> {
  const key = mobilePackFileKey(target);
  const cached = storeState.localUris[key];
  if (cached) return Promise.resolve(cached);

  const existing = inFlightFiles.get(key);
  if (existing) return existing;

  const task = (async () => {
    const { Directory, File, Paths } = await import("expo-file-system");
    const dir = new Directory(
      Paths.cache,
      PACK_CACHE_DIR,
      target.companionId,
      `${target.tier}-v${target.version}`,
    );
    const localFile = new File(dir, target.file);
    if (localFile.exists && (localFile.size ?? 0) > 0) {
      setLocalUri(key, localFile.uri);
      return localFile.uri;
    }

    const bytes = await runCompanionEffect(
      companionApi(prepared)
        .packFile(target.companionId, target.tier, target.file)
        .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
    );
    const uri = await writeBytesAtomically(dir, target.file, bytes);
    setLocalUri(key, uri);
    return uri;
  })()
    .catch(() => null)
    .finally(() => {
      if (inFlightFiles.get(key) === task) {
        inFlightFiles.delete(key);
      }
    });

  inFlightFiles.set(key, task);
  return task;
}

export function resolveMobilePackTarget(
  catalog: CompanionPackCatalog | undefined,
  companionId: string,
  action: CompanionPortraitAction,
  preferHd: boolean,
): MobilePackFileTarget | null {
  if (!catalog) return null;
  const hd = catalog.packs.find(
    (entry) =>
      entry.companionId === companionId && entry.tier === "hd" && entry.status === "installed",
  );
  const standard = catalog.packs.find(
    (entry) =>
      entry.companionId === companionId &&
      entry.tier === "standard" &&
      entry.status === "installed",
  );
  const chosen = preferHd ? (hd ?? standard) : (standard ?? hd);
  if (!chosen) return null;
  const file = chosen.actions[action];
  if (!file) return null;
  return {
    companionId,
    tier: chosen.tier,
    version: chosen.installedVersion ?? chosen.version,
    file,
  };
}

export function useMobilePackCatalog(
  environmentId: EnvironmentId | null,
  prepared: PreparedConnection | null,
  enabled: boolean,
): CompanionPackCatalog | undefined {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const catalog = environmentId ? snapshot.catalogs[environmentId] : undefined;
  const downloading = catalog?.packs.some((entry) => entry.status === "downloading") ?? false;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fetch the connected host's animation pack catalog when a built-in companion or settings view mounts.
  useEffect(() => {
    if (!enabled || !environmentId || !prepared) return;
    if (!storeState.catalogs[environmentId]) {
      void refreshMobilePackCatalog(environmentId, prepared);
    }
  }, [environmentId, prepared, enabled]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Poll progress while the connected host is downloading an animation pack.
  useEffect(() => {
    if (!enabled || !environmentId || !prepared || !downloading) return;
    const timer = setInterval(() => {
      void refreshMobilePackCatalog(environmentId, prepared);
    }, DOWNLOAD_POLL_MS);
    return () => clearInterval(timer);
  }, [environmentId, prepared, enabled, downloading]);

  return catalog;
}

export function useMobilePackVideoUri(
  prepared: PreparedConnection | null,
  target: MobilePackFileTarget | null,
  enabled: boolean,
): string | undefined {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const key = target ? mobilePackFileKey(target) : null;
  const uri = key ? snapshot.localUris[key] : undefined;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cache the host's installed animation MP4 into local device storage for native hardware playback.
  useEffect(() => {
    if (!enabled || !prepared || !target || uri) return;
    void ensureMobilePackFile(prepared, target);
  }, [enabled, prepared, target, uri]);

  return uri;
}
