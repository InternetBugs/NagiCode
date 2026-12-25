import {
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  BUILT_IN_COMPANION_IDS,
  BUILT_IN_COMPANION_PROFILES,
  type CompanionPackEntry,
  type CompanionPackTier,
  type EnvironmentId,
} from "@t3tools/contracts";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { T, useGT } from "gt-react";
import {
  CheckCircle2Icon,
  DownloadIcon,
  FolderArchiveIcon,
  GlobeIcon,
  Trash2Icon,
} from "lucide-react";
import { useRef, useState } from "react";
import { useEnvironmentScope } from "~/state/session";
import { SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { Face } from "./Face";
import {
  deleteCompanionPack,
  importCompanionPack,
  installCompanionPack,
  updateCompanionPackSource,
  useCompanionPacksCatalog,
} from "./packs";
import { PortraitContext } from "./portraits";

function PackTierControl({
  entry,
  tierLabel,
  canManage,
  busy,
  onInstall,
  onDelete,
}: {
  entry: CompanionPackEntry;
  tierLabel: string;
  canManage: boolean;
  busy: boolean;
  onInstall: (companionId: string, tier: CompanionPackTier) => void;
  onDelete: (companionId: string, tier: CompanionPackTier) => void;
}) {
  const gt = useGT();
  const sizeLabel = formatBytes(entry.installedSize ?? entry.size);

  if (entry.status === "bundled") {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/70 px-2.5 py-1.5 text-xs text-muted-foreground">
        <CheckCircle2Icon className="size-3.5 shrink-0 text-success" />
        <span>{tierLabel}</span>
        <span>·</span>
        <span>
          <T>Built-in</T>
        </span>
      </div>
    );
  }

  if (entry.status === "downloading") {
    const percent =
      entry.size > 0 && entry.downloadedBytes !== undefined
        ? Math.min(99, Math.round((entry.downloadedBytes / entry.size) * 100))
        : null;
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-background/70 px-2.5 py-1.5 text-xs text-muted-foreground">
        <Spinner className="size-3.5" />
        <span>
          {percent !== null
            ? gt`${{ tier: tierLabel }} · ${{ percent }}%`
            : gt`Downloading ${{ tier: tierLabel }}…`}
        </span>
      </div>
    );
  }

  if (entry.status === "installed") {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/70 ps-2.5 pe-1 py-1 text-xs">
        <CheckCircle2Icon className="size-3.5 shrink-0 text-success" />
        <span className="font-medium text-foreground">{tierLabel}</span>
        <span className="text-muted-foreground">{sizeLabel}</span>
        {canManage && (
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Delete ${{ tier: tierLabel }} animation pack`}
            disabled={busy}
            onClick={() => onDelete(entry.companionId, entry.tier)}
          >
            <Trash2Icon className="size-3.5" />
          </Button>
        )}
      </div>
    );
  }

  return (
    <Button
      size="xs"
      variant={entry.status === "error" ? "destructive-outline" : "outline"}
      disabled={!canManage || busy}
      onClick={() => onInstall(entry.companionId, entry.tier)}
    >
      <DownloadIcon className="size-3.5" />
      <span>
        {entry.status === "error"
          ? gt`Retry ${{ tier: tierLabel }} (${{ size: sizeLabel }})`
          : gt`${{ tier: tierLabel }} (${{ size: sizeLabel }})`}
      </span>
    </Button>
  );
}

export function AnimationPacksSection({
  environmentId,
}: {
  environmentId: EnvironmentId | undefined;
}) {
  const gt = useGT();
  const catalog = useCompanionPacksCatalog(environmentId, environmentId !== undefined);
  const canWrite = useEnvironmentScope(environmentId ?? null, AuthSettingsWriteScope);
  const canManageProviders = useEnvironmentScope(environmentId ?? null, AuthProvidersManageScope);
  const canManage = Boolean(environmentId && canWrite && canManageProviders);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [showMirror, setShowMirror] = useState(false);
  const [mirrorDraft, setMirrorDraft] = useState<string | null>(null);
  const [savingMirror, setSavingMirror] = useState(false);
  const zipInputRef = useRef<HTMLInputElement>(null);

  if (!environmentId) return null;

  const standardLabel = gt`Standard`;
  const hdLabel = gt`HD`;
  const mirrorValue = mirrorDraft ?? catalog?.customBaseUrl ?? "";

  const handleInstall = (companionId: string, tier: CompanionPackTier) => {
    const key = `${companionId}:${tier}`;
    setBusyKey(key);
    void installCompanionPack(environmentId, companionId, tier).then(
      () => setBusyKey(null),
      () => {
        setBusyKey(null);
        toastManager.add({
          type: "error",
          title: gt`Could not start animation pack download`,
        });
      },
    );
  };

  const handleDelete = (companionId: string, tier: CompanionPackTier) => {
    const key = `${companionId}:${tier}`;
    setBusyKey(key);
    void deleteCompanionPack(environmentId, companionId, tier).then(
      () => {
        setBusyKey(null);
        toastManager.add({
          type: "success",
          title: gt`Animation pack removed`,
        });
      },
      () => {
        setBusyKey(null);
        toastManager.add({
          type: "error",
          title: gt`Could not remove animation pack`,
        });
      },
    );
  };

  const handleImport = (file: File) => {
    setImporting(true);
    void importCompanionPack(environmentId, file).then(
      () => {
        setImporting(false);
        toastManager.add({
          type: "success",
          title: gt`Animation pack imported`,
        });
      },
      () => {
        setImporting(false);
        toastManager.add({
          type: "error",
          title: gt`Could not import animation pack`,
          description: gt`Choose a valid companion animation .zip archive.`,
        });
      },
    );
  };

  const handleSaveMirror = (nextUrl: string | null) => {
    setSavingMirror(true);
    void updateCompanionPackSource(environmentId, nextUrl).then(
      () => {
        setSavingMirror(false);
        setMirrorDraft(null);
        toastManager.add({
          type: "success",
          title: nextUrl ? gt`Download mirror saved` : gt`Reset to GitHub Releases`,
        });
      },
      () => {
        setSavingMirror(false);
        toastManager.add({
          type: "error",
          title: gt`Invalid mirror URL`,
          description: gt`Enter a valid http:// or https:// base URL.`,
        });
      },
    );
  };

  const totalText = catalog ? formatBytes(catalog.totalInstalledBytes) : null;

  return (
    <SettingsSection
      id="companion-animation-packs"
      title={gt`Animation packs`}
      description={
        totalText && catalog && catalog.totalInstalledBytes > 0
          ? gt`Download animations for built-in characters on demand from GitHub Releases. Installed packs use ${{ size: totalText }} on this host.`
          : gt`Download animations for built-in characters on demand from GitHub Releases. Static portraits stay available offline.`
      }
      headerAction={
        canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="ghost-muted" onClick={() => setShowMirror((open) => !open)}>
              <GlobeIcon className="size-3.5" />
              <T>Download mirror</T>
            </Button>
            <Button
              size="xs"
              variant="outline"
              disabled={importing}
              onClick={() => zipInputRef.current?.click()}
            >
              <FolderArchiveIcon className="size-3.5" />
              {importing ? <T>Importing…</T> : <T>Import .zip</T>}
            </Button>
          </div>
        ) : undefined
      }
    >
      <input
        ref={zipInputRef}
        type="file"
        hidden
        accept=".zip,application/zip"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) handleImport(file);
        }}
      />

      <div className="space-y-3 p-3 sm:p-4">
        {showMirror && canManage && (
          <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3">
            <div className="text-xs font-medium text-foreground">
              <T>Custom download mirror</T>
            </div>
            <p className="text-xs text-muted-foreground">
              {gt`Leave empty to use GitHub Releases (${{ url: catalog?.defaultBaseUrl ?? "" }}). SHA-256 verification still applies.`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-52 flex-1">
                <Input
                  size="sm"
                  placeholder={catalog?.defaultBaseUrl ?? "https://github.com/..."}
                  value={mirrorValue}
                  disabled={savingMirror}
                  onChange={(event) => setMirrorDraft(event.target.value)}
                />
              </div>
              <Button
                size="sm"
                disabled={savingMirror}
                onClick={() => handleSaveMirror(mirrorValue.trim() || null)}
              >
                <T>Save</T>
              </Button>
              {catalog?.customBaseUrl && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={savingMirror}
                  onClick={() => handleSaveMirror(null)}
                >
                  <T>Reset</T>
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-2.5">
          {BUILT_IN_COMPANION_IDS.map((companionId) => {
            const profile = BUILT_IN_COMPANION_PROFILES[companionId];
            const standard = catalog?.packs.find(
              (entry) => entry.companionId === companionId && entry.tier === "standard",
            );
            const hd = catalog?.packs.find(
              (entry) => entry.companionId === companionId && entry.tier === "hd",
            );
            const errorEntry =
              standard?.status === "error" ? standard : hd?.status === "error" ? hd : undefined;

            return (
              <div
                key={companionId}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5"
              >
                <div className="shrink-0 rounded-full bg-background/80 ring-1 ring-border/70">
                  <PortraitContext value={{ key: "", id: companionId }}>
                    <Face name={profile.name} action="idle" size={44} />
                  </PortraitContext>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-foreground">{profile.name}</div>
                  {errorEntry?.error && (
                    <div className="truncate text-xs text-destructive">
                      {gt`Download failed (${{ reason: errorEntry.error }}). Try again or import a .zip archive.`}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {standard && (
                    <PackTierControl
                      entry={standard}
                      tierLabel={standardLabel}
                      canManage={canManage}
                      busy={busyKey === `${companionId}:standard`}
                      onInstall={handleInstall}
                      onDelete={handleDelete}
                    />
                  )}
                  {hd && (
                    <PackTierControl
                      entry={hd}
                      tierLabel={hdLabel}
                      canManage={canManage}
                      busy={busyKey === `${companionId}:hd`}
                      onInstall={handleInstall}
                      onDelete={handleDelete}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </SettingsSection>
  );
}
