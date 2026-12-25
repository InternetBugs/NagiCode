import { useAtomValue } from "@effect/atom-react";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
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
import * as Haptics from "expo-haptics";
import * as Option from "effect/Option";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { FitSheet } from "../../components/ui/FitSheet";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { cn } from "../../lib/cn";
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
} from "./companionPacks";
import { CompanionPortraitPreview } from "./MobileCompanion";

type CompanionPacksParams = {
  readonly environmentId: EnvironmentId;
};

function chunkPairs<T>(items: readonly T[]): ReadonlyArray<readonly [T, T | undefined]> {
  const rows: Array<readonly [T, T | undefined]> = [];
  for (let index = 0; index < items.length; index += 2) {
    rows.push([items[index]!, items[index + 1]]);
  }
  return rows;
}

function PackTierRow({
  companionId,
  companionName,
  tier,
  tierLabel,
  hostEntry,
  localPack,
  transfer,
  canManageHost,
  deleting,
  onDownload,
  onRequestDelete,
}: {
  readonly companionId: string;
  readonly companionName: string;
  readonly tier: CompanionPackTier;
  readonly tierLabel: string;
  readonly hostEntry: CompanionPackEntry | undefined;
  readonly localPack: MobileInstalledPack | undefined;
  readonly transfer: MobilePackTransferState | undefined;
  readonly canManageHost: boolean;
  readonly deleting: boolean;
  readonly onDownload: (companionId: string, tier: CompanionPackTier) => void;
  readonly onRequestDelete: (
    companionId: string,
    companionName: string,
    tier: CompanionPackTier,
    tierLabel: string,
    sizeLabel: string,
  ) => void;
}) {
  const gt = useGT();

  if (isBundledCompanionPack(companionId, tier)) {
    return (
      <View className="min-h-10 flex-row items-center justify-between gap-1.5 rounded-xl border border-border-subtle bg-subtle/60 px-2.5 py-1.5">
        <AppText numberOfLines={1} className="shrink text-xs font-t3-medium text-foreground">
          {tierLabel}
        </AppText>
        <AppText numberOfLines={1} className="text-2xs font-t3-medium text-foreground-muted">
          <T>Built-in</T>
        </AppText>
      </View>
    );
  }

  const spec = findCompanionPackSpec(companionId, tier);
  if (!spec && !hostEntry && !localPack) return null;

  if (transfer?.status === "downloading") {
    const percent = transfer.progress;
    const fillPercent = percent !== null ? Math.max(6, Math.min(100, percent)) : 35;
    return (
      <View className="min-h-10 justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-2.5 py-1.5">
        <View className="flex-row items-center justify-between gap-1">
          <AppText numberOfLines={1} className="shrink text-xs font-t3-medium text-foreground">
            {tierLabel}
          </AppText>
          <AppText
            numberOfLines={1}
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-2xs font-t3-semibold text-primary"
          >
            {percent !== null ? `${percent}%` : "…"}
          </AppText>
        </View>
        <View className="h-1.5 w-full overflow-hidden rounded-full bg-subtle-strong">
          <View className="h-full rounded-full bg-primary" style={{ width: `${fillPercent}%` }} />
        </View>
      </View>
    );
  }

  if (localPack) {
    const sizeLabel = formatBytes(localPack.size);
    return (
      <View className="min-h-10 flex-row items-center justify-between gap-1.5 rounded-xl border border-border bg-subtle/60 px-2.5 py-1.5">
        <View className="min-w-0 flex-1">
          <AppText numberOfLines={1} className="text-xs font-t3-medium text-foreground">
            {tierLabel}
          </AppText>
          <AppText
            numberOfLines={1}
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-2xs text-foreground-muted"
          >
            {sizeLabel}
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Delete ${{ name: companionName }} ${{ tier: tierLabel }} animation`}
          accessibilityState={{ disabled: deleting, busy: deleting }}
          disabled={deleting}
          onPress={() => onRequestDelete(companionId, companionName, tier, tierLabel, sizeLabel)}
          className="size-7 items-center justify-center rounded-full border border-border bg-card active:opacity-65"
        >
          {deleting ? (
            <AppActivityIndicator colorClassName="accent-danger-foreground" />
          ) : (
            <SymbolView name="trash" size={13} tintColorClassName="accent-danger-foreground" />
          )}
        </Pressable>
      </View>
    );
  }

  const hostReady = hostEntry?.status === "installed";
  const canDownload = hostReady || canManageHost;
  const sizeBytes = hostEntry?.size ?? spec?.size ?? 0;
  const sizeLabel = sizeBytes > 0 ? formatBytes(sizeBytes) : null;
  const failed = transfer?.status === "error";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        failed
          ? gt`Retry ${{ name: companionName }} ${{ tier: tierLabel }} animation`
          : gt`Download ${{ name: companionName }} ${{ tier: tierLabel }} animation`
      }
      accessibilityState={{ disabled: !canDownload }}
      disabled={!canDownload}
      onPress={() => onDownload(companionId, tier)}
      className={cn(
        "min-h-10 flex-row items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 active:opacity-70",
        failed ? "border-danger-border/60 bg-danger/10" : "border-border bg-secondary/45",
        !canDownload && "opacity-45",
      )}
    >
      <View className="min-w-0 flex-1">
        <AppText
          numberOfLines={1}
          className={cn(
            "text-xs font-t3-medium",
            failed ? "text-danger-foreground" : "text-foreground",
          )}
        >
          {tierLabel}
        </AppText>
        <AppText
          numberOfLines={1}
          style={{ fontVariant: ["tabular-nums"] }}
          className={cn("text-2xs", failed ? "text-danger-foreground" : "text-foreground-muted")}
        >
          {failed ? gt`Retry` : (sizeLabel ?? gt`Download`)}
        </AppText>
      </View>
      <View
        className={cn(
          "size-7 items-center justify-center rounded-full",
          failed ? "bg-danger/15" : "bg-primary/15",
        )}
      >
        <SymbolView
          name={failed ? "exclamationmark.circle" : "arrow.down.circle"}
          size={15}
          tintColorClassName={failed ? "accent-danger-foreground" : "accent-primary"}
        />
      </View>
    </Pressable>
  );
}

function CompanionPackCard({
  environmentId,
  companionId,
  standardLabel,
  hdLabel,
  standardHost,
  hdHost,
  standardLocal,
  hdLocal,
  standardTransfer,
  hdTransfer,
  canManageHost,
  deletingKey,
  onDownload,
  onRequestDelete,
}: {
  readonly environmentId: EnvironmentId;
  readonly companionId: (typeof BUILT_IN_COMPANION_IDS)[number];
  readonly standardLabel: string;
  readonly hdLabel: string;
  readonly standardHost: CompanionPackEntry | undefined;
  readonly hdHost: CompanionPackEntry | undefined;
  readonly standardLocal: MobileInstalledPack | undefined;
  readonly hdLocal: MobileInstalledPack | undefined;
  readonly standardTransfer: MobilePackTransferState | undefined;
  readonly hdTransfer: MobilePackTransferState | undefined;
  readonly canManageHost: boolean;
  readonly deletingKey: string | null;
  readonly onDownload: (companionId: string, tier: CompanionPackTier) => void;
  readonly onRequestDelete: (
    companionId: string,
    companionName: string,
    tier: CompanionPackTier,
    tierLabel: string,
    sizeLabel: string,
  ) => void;
}) {
  const profile = BUILT_IN_COMPANION_PROFILES[companionId];
  const bundled = isBundledCompanionPack(companionId, "standard") !== undefined;
  const downloaded = Boolean(standardLocal || hdLocal);
  const downloading =
    standardTransfer?.status === "downloading" || hdTransfer?.status === "downloading";
  const animated = bundled || downloaded;
  const stdKey = mobilePackKey(companionId, "standard");
  const hdKey = mobilePackKey(companionId, "hd");

  return (
    <View
      className={cn(
        "flex-1 overflow-hidden rounded-2xl border p-2",
        downloading
          ? "border-primary bg-primary/5"
          : animated
            ? "border-primary/35 bg-card"
            : "border-border bg-card",
      )}
    >
      <View
        className={cn(
          "relative w-full overflow-hidden rounded-xl pt-1",
          animated ? "bg-primary/5" : "bg-subtle/70",
        )}
      >
        <View style={{ opacity: animated || downloading ? 1 : 0.85 }}>
          <CompanionPortraitPreview
            environmentId={environmentId}
            author={{ id: companionId, name: profile.name }}
            height={92}
          />
        </View>
        <View
          className={cn(
            "absolute right-1.5 top-1.5 flex-row items-center gap-1 rounded-full px-2 py-0.5",
            downloading
              ? "bg-primary"
              : downloaded
                ? "bg-primary/15"
                : "border border-border bg-card/95",
          )}
        >
          {downloading ? (
            <AppText className="text-2xs font-t3-semibold text-primary-foreground">
              <T>Downloading</T>
            </AppText>
          ) : downloaded ? (
            <>
              <SymbolView
                name="checkmark.circle.fill"
                size={10}
                tintColorClassName="accent-primary"
              />
              <AppText className="text-2xs font-t3-semibold text-primary">
                <T>Animated</T>
              </AppText>
            </>
          ) : bundled ? (
            <>
              <SymbolView name="star.fill" size={10} tintColorClassName="accent-primary" />
              <AppText className="text-2xs font-t3-medium text-foreground">
                <T>Built-in</T>
              </AppText>
            </>
          ) : (
            <AppText className="text-2xs font-t3-medium text-foreground-muted">
              <T>Static</T>
            </AppText>
          )}
        </View>
      </View>

      <AppText
        numberOfLines={1}
        className="mt-2 text-center text-sm font-t3-semibold text-foreground"
      >
        {profile.name}
      </AppText>

      <View className="mt-2 gap-1.5">
        <PackTierRow
          companionId={companionId}
          companionName={profile.name}
          tier="standard"
          tierLabel={standardLabel}
          hostEntry={standardHost}
          localPack={standardLocal}
          transfer={standardTransfer}
          canManageHost={canManageHost}
          deleting={deletingKey === stdKey}
          onDownload={onDownload}
          onRequestDelete={onRequestDelete}
        />
        <PackTierRow
          companionId={companionId}
          companionName={profile.name}
          tier="hd"
          tierLabel={hdLabel}
          hostEntry={hdHost}
          localPack={hdLocal}
          transfer={hdTransfer}
          canManageHost={canManageHost}
          deleting={deletingKey === hdKey}
          onDownload={onDownload}
          onRequestDelete={onRequestDelete}
        />
      </View>
    </View>
  );
}

export function CompanionPacksGrid({ environmentId }: { readonly environmentId: EnvironmentId }) {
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

  if (!prepared) {
    return (
      <View className="items-center py-6">
        <AppText className="text-sm text-foreground-muted">
          <T>Connect this environment to manage animation packs.</T>
        </AppText>
      </View>
    );
  }

  const standardLabel = gt`Standard`;
  const hdLabel = gt`HD`;
  const localBytes = totalMobileLocalPackBytes(packs.installed);
  const animatedCount = BUILT_IN_COMPANION_IDS.filter(
    (id) =>
      isBundledCompanionPack(id, "standard") !== undefined ||
      Boolean(packs.installed[mobilePackKey(id, "standard")]) ||
      Boolean(packs.installed[mobilePackKey(id, "hd")]),
  ).length;

  const handleDownload = (companionId: string, tier: CompanionPackTier) => {
    setErrorMessage(null);
    void Haptics.selectionAsync();
    void downloadMobilePack(environmentId, prepared, companionId, tier).catch(() => {
      setErrorMessage(gt`Could not download animation pack. Try again.`);
    });
  };

  const handleRequestDelete = (
    companionId: string,
    companionName: string,
    tier: CompanionPackTier,
    tierLabel: string,
    sizeLabel: string,
  ) => {
    Dialog.confirm({
      title: gt`Delete ${{ name: companionName }} ${{ tier: tierLabel }} animation?`,
      message: gt`Frees ${{ size: sizeLabel }} on this device. Static portraits stay available and you can download it again anytime.`,
      confirmText: gt`Delete`,
      destructive: true,
      onConfirm: () => {
        const key = mobilePackKey(companionId, tier);
        setDeletingKey(key);
        setErrorMessage(null);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        void deleteMobileLocalPack(companionId, tier).then(
          () => setDeletingKey(null),
          () => {
            setDeletingKey(null);
            setErrorMessage(gt`Could not delete animation pack.`);
          },
        );
      },
    });
  };

  const handleRequestDeleteAll = () => {
    const sizeLabel = formatBytes(localBytes);
    Dialog.confirm({
      title: gt`Clear all downloaded animations?`,
      message: gt`Frees ${{ size: sizeLabel }} on this device. Built-in animations and static portraits stay available.`,
      confirmText: gt`Clear all`,
      destructive: true,
      onConfirm: () => {
        setDeletingAll(true);
        setErrorMessage(null);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        void deleteAllMobileLocalPacks().then(
          () => setDeletingAll(false),
          () => {
            setDeletingAll(false);
            setErrorMessage(gt`Could not delete downloaded animation packs.`);
          },
        );
      },
    });
  };

  const rows = chunkPairs(BUILT_IN_COMPANION_IDS);

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-subtle/60 px-3.5 py-3">
        <View className="size-9 items-center justify-center rounded-full border border-border bg-card">
          <SymbolView name="internaldrive" size={17} tintColorClassName="accent-foreground-muted" />
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-1.5">
            <AppText
              numberOfLines={1}
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-sm font-t3-semibold text-foreground"
            >
              {localBytes > 0
                ? gt`${{ size: formatBytes(localBytes) }} on this device`
                : gt`No downloaded packs`}
            </AppText>
          </View>
          <AppText numberOfLines={2} className="text-xs text-foreground-muted">
            {gt`${{ animated: animatedCount }} / ${{ total: BUILT_IN_COMPANION_IDS.length }} animated · Static portraits stay offline`}
          </AppText>
        </View>
        {localBytes > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Clear all downloaded animations`}
            accessibilityState={{ disabled: deletingAll, busy: deletingAll }}
            disabled={deletingAll}
            onPress={handleRequestDeleteAll}
            className="min-h-8 flex-row items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 active:opacity-70"
          >
            {deletingAll ? (
              <AppActivityIndicator colorClassName="accent-danger-foreground" />
            ) : (
              <SymbolView name="trash" size={12} tintColorClassName="accent-danger-foreground" />
            )}
            <AppText className="text-xs font-t3-medium text-danger-foreground">
              <T>Clear all</T>
            </AppText>
          </Pressable>
        ) : null}
      </View>

      {errorMessage ? (
        <View className="rounded-xl border border-danger-border/50 bg-danger/10 px-3 py-2">
          <AppText className="text-xs text-danger-foreground">{errorMessage}</AppText>
        </View>
      ) : null}

      <View className="gap-2.5">
        {rows.map(([left, right]) => {
          const renderCard = (companionId: (typeof BUILT_IN_COMPANION_IDS)[number]) => {
            const stdKey = mobilePackKey(companionId, "standard");
            const hdKey = mobilePackKey(companionId, "hd");
            return (
              <CompanionPackCard
                key={companionId}
                environmentId={environmentId}
                companionId={companionId}
                standardLabel={standardLabel}
                hdLabel={hdLabel}
                standardHost={catalog?.packs.find(
                  (entry) => entry.companionId === companionId && entry.tier === "standard",
                )}
                hdHost={catalog?.packs.find(
                  (entry) => entry.companionId === companionId && entry.tier === "hd",
                )}
                standardLocal={packs.installed[stdKey]}
                hdLocal={packs.installed[hdKey]}
                standardTransfer={packs.transfers[stdKey]}
                hdTransfer={packs.transfers[hdKey]}
                canManageHost={canManageHost}
                deletingKey={deletingKey}
                onDownload={handleDownload}
                onRequestDelete={handleRequestDelete}
              />
            );
          };
          return (
            <View key={left} className="flex-row gap-2.5">
              {renderCard(left)}
              {right ? renderCard(right) : <View className="flex-1" />}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function CompanionPacksSheet({ route }: StaticScreenProps<CompanionPacksParams>) {
  const { environmentId } = route.params;
  const gt = useGT();
  const navigation = useNavigation();

  return (
    <FitSheet
      header={<SheetHeader title={gt`Animation packs`} onClose={() => navigation.goBack()} />}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="px-4 pt-2"
    >
      <CompanionPacksGrid environmentId={environmentId} />
    </FitSheet>
  );
}
