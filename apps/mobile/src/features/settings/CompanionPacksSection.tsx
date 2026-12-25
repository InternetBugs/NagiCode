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
import { findCompanionPackSpec, isBundledCompanionPack } from "@t3tools/shared/companionPacks";
import { formatBytes } from "@t3tools/shared/formatBytes";
import * as Option from "effect/Option";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { environmentSession, useEnvironmentScope } from "../../state/session";
import {
  deleteAllMobileLocalPacks,
  deleteMobileLocalPack,
  downloadMobilePack,
  mobilePackKey,
  totalMobileLocalPackBytes,
  useMobilePackCatalog,
  useMobilePacksState,
  type MobileInstalledPack,
  type MobilePackTransferState,
} from "../threads/companionPacks";
import { SettingsSection } from "./components/SettingsSection";

function PackActionButton({
  companionId,
  tier,
  tierLabel,
  hostEntry,
  localPack,
  transfer,
  canManageHost,
  deleting,
  onDownload,
  onDelete,
}: {
  readonly companionId: string;
  readonly tier: CompanionPackTier;
  readonly tierLabel: string;
  readonly hostEntry: CompanionPackEntry | undefined;
  readonly localPack: MobileInstalledPack | undefined;
  readonly transfer: MobilePackTransferState | undefined;
  readonly canManageHost: boolean;
  readonly deleting: boolean;
  readonly onDownload: (companionId: string, tier: CompanionPackTier) => void;
  readonly onDelete: (companionId: string, tier: CompanionPackTier) => void;
}) {
  const gt = useGT();

  if (isBundledCompanionPack(companionId, tier)) {
    return (
      <AppText className="text-xs text-foreground-muted">
        {gt`${{ tier: tierLabel }} · Built-in`}
      </AppText>
    );
  }

  const spec = findCompanionPackSpec(companionId, tier);
  if (!spec && !hostEntry && !localPack) return null;

  if (transfer?.status === "downloading") {
    return (
      <Button
        size="compact"
        loading
        disabled
        label={
          transfer.progress !== null
            ? gt`${{ tier: tierLabel }} · ${{ percent: transfer.progress }}%`
            : gt`Downloading ${{ tier: tierLabel }}…`
        }
        onPress={() => undefined}
      />
    );
  }

  if (localPack) {
    const size = formatBytes(localPack.size);
    return (
      <Button
        size="compact"
        tone="secondary"
        icon="trash"
        disabled={deleting}
        loading={deleting}
        label={gt`Delete ${{ tier: tierLabel }} (${{ size }})`}
        onPress={() => onDelete(companionId, tier)}
      />
    );
  }

  const hostReady = hostEntry?.status === "installed";
  const canDownload = hostReady || canManageHost;
  const size = formatBytes(hostEntry?.size ?? spec?.size ?? 0);
  const failed = transfer?.status === "error";

  return (
    <Button
      size="compact"
      tone={failed ? "danger" : "secondary"}
      icon="arrow.down.circle"
      disabled={!canDownload}
      label={
        failed
          ? gt`Retry ${{ tier: tierLabel }} (${{ size }})`
          : gt`Download ${{ tier: tierLabel }} (${{ size }})`
      }
      onPress={() => onDownload(companionId, tier)}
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
  const canManageHost = Boolean(prepared && canWrite && canManageProviders);
  const packs = useMobilePacksState();
  const catalog = useMobilePackCatalog(environmentId, prepared, prepared !== null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!prepared) return null;

  const standardLabel = gt`Standard`;
  const hdLabel = gt`HD`;
  const localBytes = totalMobileLocalPackBytes(packs.installed);

  const handleDownload = (companionId: string, tier: CompanionPackTier) => {
    setErrorMessage(null);
    void downloadMobilePack(environmentId, prepared, companionId, tier).catch(() => {
      setErrorMessage(gt`Could not download animation pack. Try again.`);
    });
  };

  const handleDelete = (companionId: string, tier: CompanionPackTier) => {
    const key = mobilePackKey(companionId, tier);
    setDeletingKey(key);
    setErrorMessage(null);
    void deleteMobileLocalPack(companionId, tier).then(
      () => setDeletingKey(null),
      () => {
        setDeletingKey(null);
        setErrorMessage(gt`Could not delete animation pack.`);
      },
    );
  };

  const handleDeleteAll = () => {
    setDeletingAll(true);
    setErrorMessage(null);
    void deleteAllMobileLocalPacks().then(
      () => setDeletingAll(false),
      () => {
        setDeletingAll(false);
        setErrorMessage(gt`Could not delete downloaded animation packs.`);
      },
    );
  };

  return (
    <SettingsSection title={gt`Animation packs`}>
      <View className="gap-3 p-4">
        <AppText className="text-xs text-foreground-muted">
          {localBytes > 0 ? (
            gt`Downloaded animation packs use ${{ size: formatBytes(localBytes) }} on this device. Delete any pack anytime to switch back to static portraits.`
          ) : (
            <T>
              Download built-in character animations to this device on demand. Static portraits stay
              available offline.
            </T>
          )}
        </AppText>

        {errorMessage && (
          <AppText className="text-xs text-danger-foreground">{errorMessage}</AppText>
        )}

        {BUILT_IN_COMPANION_IDS.map((companionId) => {
          const profile = BUILT_IN_COMPANION_PROFILES[companionId];
          const stdKey = mobilePackKey(companionId, "standard");
          const hdKey = mobilePackKey(companionId, "hd");
          const standardHost = catalog?.packs.find(
            (entry) => entry.companionId === companionId && entry.tier === "standard",
          );
          const hdHost = catalog?.packs.find(
            (entry) => entry.companionId === companionId && entry.tier === "hd",
          );
          return (
            <View key={companionId} className="gap-2 border-t border-border pt-3">
              <AppText className="font-t3-medium text-sm text-foreground">{profile.name}</AppText>
              <View className="flex-row flex-wrap items-center gap-2">
                <PackActionButton
                  companionId={companionId}
                  tier="standard"
                  tierLabel={standardLabel}
                  hostEntry={standardHost}
                  localPack={packs.installed[stdKey]}
                  transfer={packs.transfers[stdKey]}
                  canManageHost={canManageHost}
                  deleting={deletingKey === stdKey}
                  onDownload={handleDownload}
                  onDelete={handleDelete}
                />
                <PackActionButton
                  companionId={companionId}
                  tier="hd"
                  tierLabel={hdLabel}
                  hostEntry={hdHost}
                  localPack={packs.installed[hdKey]}
                  transfer={packs.transfers[hdKey]}
                  canManageHost={canManageHost}
                  deleting={deletingKey === hdKey}
                  onDownload={handleDownload}
                  onDelete={handleDelete}
                />
              </View>
            </View>
          );
        })}

        {localBytes > 0 && (
          <View className="border-t border-border pt-3">
            <Button
              size="compact"
              tone="text"
              loading={deletingAll}
              disabled={deletingAll}
              label={gt`Delete all downloaded animations (${{ size: formatBytes(localBytes) }})`}
              onPress={handleDeleteAll}
            />
          </View>
        )}
      </View>
    </SettingsSection>
  );
}
