import { useAtomValue } from "@effect/atom-react";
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
import * as Option from "effect/Option";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { environmentSession, useEnvironmentScope } from "../../state/session";
import {
  clearMobilePackCache,
  deleteMobileHostPack,
  installMobilePack,
  useMobilePackCatalog,
} from "../threads/companionPacks";
import { SettingsSection } from "./components/SettingsSection";

function PackActionButton({
  entry,
  tierLabel,
  canManage,
  busy,
  onInstall,
  onDelete,
}: {
  readonly entry: CompanionPackEntry;
  readonly tierLabel: string;
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly onInstall: (companionId: string, tier: CompanionPackTier) => void;
  readonly onDelete: (companionId: string, tier: CompanionPackTier) => void;
}) {
  const gt = useGT();
  const size = formatBytes(entry.installedSize ?? entry.size);

  if (entry.status === "bundled") {
    return (
      <AppText className="text-xs text-foreground-muted">
        {gt`${{ tier: tierLabel }} · Built-in`}
      </AppText>
    );
  }

  if (entry.status === "downloading") {
    const percent =
      entry.size > 0 && entry.downloadedBytes !== undefined
        ? Math.min(99, Math.round((entry.downloadedBytes / entry.size) * 100))
        : null;
    return (
      <Button
        size="compact"
        loading
        disabled
        label={
          percent !== null
            ? gt`${{ tier: tierLabel }} · ${{ percent }}%`
            : gt`Downloading ${{ tier: tierLabel }}…`
        }
        onPress={() => undefined}
      />
    );
  }

  if (entry.status === "installed") {
    return (
      <Button
        size="compact"
        disabled={!canManage || busy}
        loading={busy}
        label={gt`Remove ${{ tier: tierLabel }} (${{ size }})`}
        onPress={() => onDelete(entry.companionId, entry.tier)}
      />
    );
  }

  return (
    <Button
      size="compact"
      tone={entry.status === "error" ? "danger" : "secondary"}
      disabled={!canManage || busy}
      loading={busy}
      label={
        entry.status === "error"
          ? gt`Retry ${{ tier: tierLabel }} (${{ size }})`
          : gt`Download ${{ tier: tierLabel }} (${{ size }})`
      }
      onPress={() => onInstall(entry.companionId, entry.tier)}
    />
  );
}

export function CompanionPacksSection({
  environmentId,
}: {
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const prepared = Option.getOrNull(
    useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId)),
  );
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const canManageProviders = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const canManage = Boolean(prepared && canWrite && canManageProviders);
  const catalog = useMobilePackCatalog(environmentId, prepared, prepared !== null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!prepared) return null;

  const standardLabel = gt`Standard`;
  const hdLabel = gt`HD`;

  const handleInstall = (companionId: string, tier: CompanionPackTier) => {
    setBusyKey(`${companionId}:${tier}`);
    setErrorMessage(null);
    void installMobilePack(environmentId, prepared, companionId, tier).then(
      () => setBusyKey(null),
      () => {
        setBusyKey(null);
        setErrorMessage(gt`Could not start animation pack download.`);
      },
    );
  };

  const handleDelete = (companionId: string, tier: CompanionPackTier) => {
    setBusyKey(`${companionId}:${tier}`);
    setErrorMessage(null);
    void deleteMobileHostPack(environmentId, prepared, companionId, tier).then(
      () => setBusyKey(null),
      () => {
        setBusyKey(null);
        setErrorMessage(gt`Could not remove animation pack.`);
      },
    );
  };

  const handleClearCache = () => {
    setClearingCache(true);
    setErrorMessage(null);
    void clearMobilePackCache().then(
      () => setClearingCache(false),
      () => {
        setClearingCache(false);
        setErrorMessage(gt`Could not clear local animation cache.`);
      },
    );
  };

  return (
    <SettingsSection title={gt`Animation packs`}>
      <View className="gap-3 p-4">
        <AppText className="text-xs text-foreground-muted">
          {catalog && catalog.totalInstalledBytes > 0 ? (
            gt`Downloaded on your host and cached on this device. Host storage used: ${{ size: formatBytes(catalog.totalInstalledBytes) }}.`
          ) : (
            <T>
              Download built-in character animations on demand on your host. Static portraits stay
              available offline.
            </T>
          )}
        </AppText>

        {errorMessage && (
          <AppText className="text-xs text-danger-foreground">{errorMessage}</AppText>
        )}

        {BUILT_IN_COMPANION_IDS.map((companionId) => {
          const profile = BUILT_IN_COMPANION_PROFILES[companionId];
          const standard = catalog?.packs.find(
            (entry) => entry.companionId === companionId && entry.tier === "standard",
          );
          const hd = catalog?.packs.find(
            (entry) => entry.companionId === companionId && entry.tier === "hd",
          );
          return (
            <View key={companionId} className="gap-2 border-t border-border pt-3">
              <AppText className="font-t3-medium text-sm text-foreground">{profile.name}</AppText>
              <View className="flex-row flex-wrap items-center gap-2">
                {standard && (
                  <PackActionButton
                    entry={standard}
                    tierLabel={standardLabel}
                    canManage={canManage}
                    busy={busyKey === `${companionId}:standard`}
                    onInstall={handleInstall}
                    onDelete={handleDelete}
                  />
                )}
                {hd && (
                  <PackActionButton
                    entry={hd}
                    tierLabel={hdLabel}
                    canManage={canManage}
                    busy={busyKey === `${companionId}:hd`}
                    onInstall={handleInstall}
                    onDelete={handleDelete}
                  />
                )}
              </View>
            </View>
          );
        })}

        <View className="border-t border-border pt-3">
          <Button
            size="compact"
            tone="text"
            loading={clearingCache}
            disabled={clearingCache}
            label={gt`Clear local animation cache`}
            onPress={handleClearCache}
          />
        </View>
      </View>
    </SettingsSection>
  );
}
