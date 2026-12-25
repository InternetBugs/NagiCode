import { companionApi } from "@t3tools/client-runtime/companion";
import {
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  type CompanionPackCatalog,
  type CompanionPackEntry,
  type CompanionPackTier,
  type EnvironmentId,
} from "@t3tools/contracts";
import { useEffect } from "react";
import { create } from "zustand";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { readEnvironmentScope, readPreparedConnection } from "~/state/session";
import type { Action } from "./portraits";

const CACHE_NAME = "t3-companion-packs-v1";
const DOWNLOAD_POLL_MS = 800;

export interface PackFileTarget {
  readonly companionId: string;
  readonly tier: CompanionPackTier;
  readonly version: string;
  readonly file: string;
}

type CompanionPackStore = {
  catalogs: Record<string, CompanionPackCatalog>;
  blobUrls: Record<string, string>;
};

export const useCompanionPacks = create<CompanionPackStore>(() => ({
  catalogs: {},
  blobUrls: {},
}));

const catalogReaders = new Map<string, number>();
const inFlightCatalogs = new Map<string, Promise<CompanionPackCatalog | null>>();
const inFlightFiles = new Map<string, Promise<string | null>>();

export function packFileCacheKey(target: PackFileTarget): string {
  return `${target.companionId}:${target.tier}:${target.version}:${target.file}`;
}

function packCacheUrl(target: PackFileTarget): string {
  return `https://companion-packs.local/${encodeURIComponent(target.companionId)}/${encodeURIComponent(target.tier)}/v${encodeURIComponent(target.version)}/${encodeURIComponent(target.file)}`;
}

function packConnection(environmentId: EnvironmentId, requireWrite: boolean) {
  if (!readEnvironmentScope(environmentId, AuthOrchestrationReadScope)) return null;
  if (
    requireWrite &&
    (!readEnvironmentScope(environmentId, AuthSettingsWriteScope) ||
      !readEnvironmentScope(environmentId, AuthProvidersManageScope))
  ) {
    return null;
  }
  const prepared = readPreparedConnection(environmentId);
  if (!prepared) return null;
  return companionApi(prepared);
}

function setCatalog(environmentId: EnvironmentId, catalog: CompanionPackCatalog) {
  useCompanionPacks.setState((state) => ({
    catalogs: { ...state.catalogs, [environmentId]: catalog },
  }));
}

export function refreshCompanionPacks(
  environmentId: EnvironmentId,
): Promise<CompanionPackCatalog | null> {
  const existing = inFlightCatalogs.get(environmentId);
  if (existing) return existing;
  const api = packConnection(environmentId, false);
  if (!api) return Promise.resolve(null);
  const task = runEnvironmentRequest(api.packs())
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

export async function installCompanionPack(
  environmentId: EnvironmentId,
  companionId: string,
  tier: CompanionPackTier,
): Promise<CompanionPackCatalog> {
  const api = packConnection(environmentId, true);
  if (!api) throw new Error("Companion pack downloads are unavailable.");
  const catalog = await runEnvironmentRequest(api.installPack(companionId, tier));
  setCatalog(environmentId, catalog);
  return catalog;
}

export async function importCompanionPack(
  environmentId: EnvironmentId,
  file: File,
): Promise<CompanionPackEntry> {
  const api = packConnection(environmentId, true);
  if (!api) throw new Error("Companion pack import is unavailable.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entry = await runEnvironmentRequest(api.importPack(bytes));
  await evictBrowserPackCache(entry.companionId, entry.tier);
  await refreshCompanionPacks(environmentId);
  return entry;
}

export async function deleteCompanionPack(
  environmentId: EnvironmentId,
  companionId: string,
  tier: CompanionPackTier,
): Promise<CompanionPackCatalog> {
  const api = packConnection(environmentId, true);
  if (!api) throw new Error("Companion pack removal is unavailable.");
  const catalog = await runEnvironmentRequest(api.deletePack(companionId, tier));
  setCatalog(environmentId, catalog);
  await evictBrowserPackCache(companionId, tier);
  return catalog;
}

export async function updateCompanionPackSource(
  environmentId: EnvironmentId,
  baseUrl: string | null,
): Promise<CompanionPackCatalog> {
  const api = packConnection(environmentId, true);
  if (!api) throw new Error("Companion pack source update is unavailable.");
  const catalog = await runEnvironmentRequest(api.updatePackSource({ baseUrl }));
  setCatalog(environmentId, catalog);
  return catalog;
}

async function evictBrowserPackCache(companionId: string, tier: CompanionPackTier) {
  const prefix = `${companionId}:${tier}:`;
  const current = useCompanionPacks.getState().blobUrls;
  let changed = false;
  const next: Record<string, string> = {};
  for (const [key, url] of Object.entries(current)) {
    if (key.startsWith(prefix)) {
      URL.revokeObjectURL(url);
      changed = true;
    } else {
      next[key] = url;
    }
  }
  if (changed) {
    useCompanionPacks.setState({ blobUrls: next });
  }
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const urlPrefix = `https://companion-packs.local/${encodeURIComponent(companionId)}/${encodeURIComponent(tier)}/`;
    const keys = await cache.keys();
    await Promise.all(
      keys.filter((req) => req.url.startsWith(urlPrefix)).map((req) => cache.delete(req)),
    );
  } catch {
    // Cache API can be unavailable in restricted contexts.
  }
}

export function ensurePackFileLoaded(
  environmentId: EnvironmentId,
  target: PackFileTarget,
): Promise<string | null> {
  const key = packFileCacheKey(target);
  const cached = useCompanionPacks.getState().blobUrls[key];
  if (cached) return Promise.resolve(cached);

  const pending = inFlightFiles.get(key);
  if (pending) return pending;

  const task = (async () => {
    const cacheUrl = packCacheUrl(target);
    if (typeof caches !== "undefined") {
      try {
        const cache = await caches.open(CACHE_NAME);
        const hit = await cache.match(cacheUrl);
        if (hit) {
          const blob = await hit.blob();
          if (blob.size > 0) {
            const objectUrl = URL.createObjectURL(blob);
            useCompanionPacks.setState((state) => ({
              blobUrls: { ...state.blobUrls, [key]: objectUrl },
            }));
            return objectUrl;
          }
        }
      } catch {
        // Fall through to network fetch.
      }
    }

    const api = packConnection(environmentId, false);
    if (!api) return null;
    try {
      const bytes = await runEnvironmentRequest(
        api.packFile(target.companionId, target.tier, target.file),
      );
      const blob = new Blob([bytes as BlobPart], { type: "video/mp4" });
      if (typeof caches !== "undefined") {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(
            cacheUrl,
            new Response(blob, { headers: { "content-type": "video/mp4" } }),
          );
        } catch {
          // Ignore quota or private-browsing cache write failures.
        }
      }
      const objectUrl = URL.createObjectURL(blob);
      useCompanionPacks.setState((state) => ({
        blobUrls: { ...state.blobUrls, [key]: objectUrl },
      }));
      return objectUrl;
    } catch {
      return null;
    }
  })().finally(() => {
    if (inFlightFiles.get(key) === task) {
      inFlightFiles.delete(key);
    }
  });

  inFlightFiles.set(key, task);
  return task;
}

export function resolveBuiltInPackTarget(
  catalog: CompanionPackCatalog | undefined,
  companionId: string,
  action: Action,
  preferHd: boolean,
): PackFileTarget | null {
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

export function useCompanionPacksCatalog(
  environmentId: EnvironmentId | undefined,
  enabled = true,
): CompanionPackCatalog | undefined {
  const catalog = useCompanionPacks((state) =>
    environmentId ? state.catalogs[environmentId] : undefined,
  );
  const downloading = catalog?.packs.some((entry) => entry.status === "downloading") ?? false;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fetch the environment's installed animation pack catalog on mount.
  useEffect(() => {
    if (!enabled || !environmentId) return;
    const count = catalogReaders.get(environmentId) ?? 0;
    catalogReaders.set(environmentId, count + 1);
    if (count === 0 || !useCompanionPacks.getState().catalogs[environmentId]) {
      void refreshCompanionPacks(environmentId);
    }
    return () => {
      const next = (catalogReaders.get(environmentId) ?? 1) - 1;
      if (next <= 0) catalogReaders.delete(environmentId);
      else catalogReaders.set(environmentId, next);
    };
  }, [environmentId, enabled]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Poll download byte progress only while a server pack download is actively in flight.
  useEffect(() => {
    if (!enabled || !environmentId || !downloading) return;
    const timer = window.setInterval(() => {
      void refreshCompanionPacks(environmentId);
    }, DOWNLOAD_POLL_MS);
    return () => window.clearInterval(timer);
  }, [environmentId, enabled, downloading]);

  return catalog;
}
