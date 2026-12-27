import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  companionAction,
  isCompanionWaiting,
  isRestingAction,
  reactionRemainingMs,
  SLEEP_AFTER_MS,
  SLEEPY_AFTER_MS,
  WORK_ACTION_DELAY_MS,
} from "@t3tools/client-runtime/companion-portrait";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import {
  activeCompanionId,
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  threadCompanions,
  type ThreadId,
  DEFAULT_COMPANION_PROFILE,
  HARE_COMPANION_ID,
  IBUKI_COMPANION_ID,
  IROHA_COMPANION_ID,
  MARI_COMPANION_ID,
  isBuiltInCompanionId,
  type CompanionPortraitAction,
  type CompanionAuthor,
  type EnvironmentId,
} from "@t3tools/contracts";
import { isBundledCompanionPack } from "@t3tools/shared/companionPacks";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { PixelRatio, Pressable, View } from "react-native";
import { connectionAtomRuntime } from "../../connection/runtime";
import { environmentSession, useEnvironmentScope } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentQuery } from "../../state/query";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { cn } from "../../lib/cn";
import { useQuietThreadStructure } from "../../state/use-thread-detail";
import {
  downloadMobilePack,
  mobilePackKey,
  mobileStandardPackSize,
  resolveLocalMobilePackUri,
  useMobilePackCatalog,
  useMobilePacksState,
} from "./companionPacks";
import { PackedPortrait, usePortraitActive } from "./PackedPortrait";

type MobileBuiltInPose = { readonly poster: number; readonly video?: number };

const irohaLaptop: MobileBuiltInPose = {
  video: require("../../../../web/src/components/companion/iroha/laptop.mp4"),
  poster: require("../../../../web/src/components/companion/iroha/laptop.webp"),
};
const irohaPoses: Record<CompanionPortraitAction, MobileBuiltInPose> = {
  idle: {
    video: require("../../../../web/src/components/companion/iroha/idle.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/idle.webp"),
  },
  thinking: {
    video: require("../../../../web/src/components/companion/iroha/thinking.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/thinking.webp"),
  },
  reading: irohaLaptop,
  coding: irohaLaptop,
  searching: irohaLaptop,
  running: irohaLaptop,
  success: {
    video: require("../../../../web/src/components/companion/iroha/success.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/success.webp"),
  },
  failed: {
    video: require("../../../../web/src/components/companion/iroha/failed.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/failed.webp"),
  },
  waiting: {
    video: require("../../../../web/src/components/companion/iroha/waiting.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/waiting.webp"),
  },
  happy: {
    video: require("../../../../web/src/components/companion/iroha/happy.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/happy.webp"),
  },
  sleepy: {
    video: require("../../../../web/src/components/companion/iroha/sleepy.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/sleepy.webp"),
  },
  sleeping: {
    video: require("../../../../web/src/components/companion/iroha/sleeping.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/sleeping.webp"),
  },
};

const hareTablet: MobileBuiltInPose = {
  poster: require("../../../../web/src/components/companion/hare/tablet.webp"),
};
const harePoses: Record<CompanionPortraitAction, MobileBuiltInPose> = {
  idle: { poster: require("../../../../web/src/components/companion/hare/idle.webp") },
  thinking: { poster: require("../../../../web/src/components/companion/hare/thinking.webp") },
  reading: hareTablet,
  coding: hareTablet,
  searching: hareTablet,
  running: hareTablet,
  success: { poster: require("../../../../web/src/components/companion/hare/success.webp") },
  failed: { poster: require("../../../../web/src/components/companion/hare/failed.webp") },
  waiting: { poster: require("../../../../web/src/components/companion/hare/waiting.webp") },
  happy: { poster: require("../../../../web/src/components/companion/hare/happy.webp") },
  sleepy: { poster: require("../../../../web/src/components/companion/hare/sleepy.webp") },
  sleeping: { poster: require("../../../../web/src/components/companion/hare/sleeping.webp") },
};

const ibukiBoard: MobileBuiltInPose = {
  poster: require("../../../../web/src/components/companion/ibuki/board.webp"),
};
const ibukiPoses: Record<CompanionPortraitAction, MobileBuiltInPose> = {
  idle: { poster: require("../../../../web/src/components/companion/ibuki/idle.webp") },
  thinking: { poster: require("../../../../web/src/components/companion/ibuki/thinking.webp") },
  reading: ibukiBoard,
  coding: ibukiBoard,
  searching: ibukiBoard,
  running: ibukiBoard,
  success: { poster: require("../../../../web/src/components/companion/ibuki/success.webp") },
  failed: { poster: require("../../../../web/src/components/companion/ibuki/failed.webp") },
  happy: { poster: require("../../../../web/src/components/companion/ibuki/happy.webp") },
  waiting: { poster: require("../../../../web/src/components/companion/ibuki/waiting.webp") },
  sleepy: { poster: require("../../../../web/src/components/companion/ibuki/sleepy.webp") },
  sleeping: { poster: require("../../../../web/src/components/companion/ibuki/sleeping.webp") },
};

const mariBook: MobileBuiltInPose = {
  poster: require("../../../../web/src/components/companion/mari/book.webp"),
};
const mariBoard: MobileBuiltInPose = {
  poster: require("../../../../web/src/components/companion/mari/board.webp"),
};
const mariPoses: Record<CompanionPortraitAction, MobileBuiltInPose> = {
  idle: { poster: require("../../../../web/src/components/companion/mari/idle.webp") },
  thinking: { poster: require("../../../../web/src/components/companion/mari/thinking.webp") },
  reading: mariBook,
  coding: mariBoard,
  searching: mariBook,
  running: mariBoard,
  waiting: { poster: require("../../../../web/src/components/companion/mari/waiting.webp") },
  success: { poster: require("../../../../web/src/components/companion/mari/success.webp") },
  failed: { poster: require("../../../../web/src/components/companion/mari/failed.webp") },
  happy: { poster: require("../../../../web/src/components/companion/mari/happy.webp") },
  sleepy: { poster: require("../../../../web/src/components/companion/mari/sleepy.webp") },
  sleeping: { poster: require("../../../../web/src/components/companion/mari/sleeping.webp") },
};

const builtInPortraits = {
  [IROHA_COMPANION_ID]: irohaPoses,
  [HARE_COMPANION_ID]: harePoses,
  [IBUKI_COMPANION_ID]: ibukiPoses,
  [MARI_COMPANION_ID]: mariPoses,
};

const portraitOwner = Atom.family((environmentId: EnvironmentId) =>
  Atom.map(serverEnvironment.settingsValueAtom(environmentId), (settings) =>
    settings && settings.companion?.enabled !== false ? activeCompanionId(settings) : null,
  ),
);

const previews = Atom.family((environmentId: EnvironmentId) =>
  connectionAtomRuntime
    .atom((get) => {
      const owner = get(portraitOwner(environmentId));
      if (!owner) return Effect.never;
      const prepared = Option.getOrNull(
        get(environmentSession.preparedConnectionValueAtom(environmentId)),
      );
      if (!prepared) return Effect.never;
      return companionApi(prepared)
        .portraits()
        .pipe(Effect.map((library) => library.portraits));
    })
    .pipe(Atom.setIdleTTL(60_000)),
);

const noEnvironment = Atom.make(null);
export function useTeamAccess(environmentId: EnvironmentId | null) {
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const read = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  return { read, canManage: write && manage && read };
}

export function useCompanion(environmentId: EnvironmentId | null, threadId?: ThreadId) {
  const { read, canManage } = useTeamAccess(threadId ? environmentId : null);
  const settings = useAtomValue(
    environmentId ? serverEnvironment.settingsValueAtom(environmentId) : noEnvironment,
  );
  const team = useEnvironmentQuery(
    environmentId && threadId && settings?.companion?.enabled && read
      ? canManage
        ? serverEnvironment.companionDirectory(environmentId)
        : serverEnvironment.companionRoster(environmentId)(threadId)
      : null,
  );
  if (settings && threadId) {
    const { leadId, profile } = threadCompanions(settings, team.data, threadId);
    return {
      id: leadId ?? activeCompanionId(settings),
      profile: profile ?? { ...DEFAULT_COMPANION_PROFILE, enabled: false },
    };
  }
  return {
    profile: settings?.companion ?? DEFAULT_COMPANION_PROFILE,
    id: settings ? activeCompanionId(settings) : IROHA_COMPANION_ID,
  };
}

export function ThreadCompanion({
  thread,
  height,
  author,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly height: number;
  readonly author?: CompanionAuthor;
}) {
  const { environmentId, id: threadId, latestRun, runtime } = thread;
  const detail = useQuietThreadStructure({ environmentId, threadId });
  const items = detail?.projection.visibleTurnItems ?? [];
  const status = resolveThreadListStatus(thread);
  const working = status === "preparing" || status === "working";
  const latestUser =
    !working && latestRun?.status === "completed"
      ? items.findLast(({ item }) => item.type === "user_message")?.item
      : undefined;
  const action = companionAction({
    waiting:
      status === "approval" ||
      status === "input" ||
      status === "request" ||
      status === "waiting" ||
      status === "limited" ||
      (status === "ready" &&
        isCompanionWaiting({
          interactionMode: thread.interactionMode,
          hasActionableProposedPlan: thread.hasActionableProposedPlan,
          settledOverride: thread.settledOverride,
        })),
    working,
    status: working || status === "failed" ? runtime?.status : latestRun?.status,
    runId: runtime?.activeRunId ?? latestRun?.runId,
    items,
    latestMessage: latestUser?.type === "user_message" ? latestUser.text : undefined,
  });
  return (
    <MobileCompanion
      key={threadId}
      threadId={threadId}
      environmentId={environmentId}
      height={height}
      author={author}
      action={action}
      completedAt={latestRun?.completedAt ? Date.parse(latestRun.completedAt) : null}
    />
  );
}

function usePortraitAction(
  action: CompanionPortraitAction,
  completedAt: number | null,
  active: boolean,
) {
  const resting = isRestingAction(action);
  const [pose, setPose] = useState<CompanionPortraitAction>(resting ? "idle" : action);
  const working = !resting && action !== "waiting";
  const wasWorking =
    !isRestingAction(pose) && pose !== "waiting" && pose !== "sleepy" && pose !== "sleeping";
  const switchingTools = working && wasWorking && pose !== action;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Only the visible portrait owns reaction, inactivity and tool-switch timers.
  useEffect(() => {
    if (!active) return;
    if (!resting) {
      const timer = setTimeout(() => setPose(action), switchingTools ? WORK_ACTION_DELAY_MS : 0);
      return () => clearTimeout(timer);
    }
    const remaining = reactionRemainingMs(completedAt, Date.now());
    const timers = [
      setTimeout(() => setPose(remaining > 0 ? action : "idle"), 0),
      setTimeout(() => setPose("sleepy"), SLEEPY_AFTER_MS),
      setTimeout(() => setPose("sleeping"), SLEEP_AFTER_MS),
    ];
    if (remaining > 0) timers.push(setTimeout(() => setPose("idle"), remaining));
    return () => timers.forEach(clearTimeout);
  }, [action, completedAt, active, resting, switchingTools]);
  return pose;
}

export function CompanionPortraitPreview({
  environmentId,
  author,
  action = "idle",
  height = 96,
  dimmed = false,
}: {
  readonly environmentId: EnvironmentId;
  readonly author: CompanionAuthor;
  readonly action?: "idle" | "coding" | "waiting" | "success" | "failed";
  readonly height?: number;
  readonly dimmed?: boolean;
}) {
  const { data } = useEnvironmentQuery(previews(environmentId));
  const preview = (pose: string) =>
    data?.find(
      (item) =>
        item.companionId === author.id &&
        item.action === pose &&
        item.preview.startsWith("data:image/"),
    )?.preview;
  const uri = preview(action) ?? preview("idle");
  const builtIn = isBuiltInCompanionId(author.id) ? builtInPortraits[author.id] : null;
  const source = uri ? { uri } : builtIn ? builtIn[action].poster : null;
  const imageHeight = Math.round(height * 1.54);
  const imageWidth = Math.round((imageHeight * 360) / 544);
  return (
    <View
      style={{ height, opacity: dimmed ? 0.55 : 1 }}
      className="w-full items-center overflow-hidden"
    >
      {source ? (
        <Image
          source={source}
          style={{ width: imageWidth, height: imageHeight }}
          contentFit="contain"
          cachePolicy="memory"
          accessibilityLabel={author.name}
        />
      ) : (
        <View className="flex-1 items-center justify-center">
          <AppText className="text-2xl font-t3-semibold text-foreground-muted">
            {Array.from(author.name)[0]}
          </AppText>
        </View>
      )}
    </View>
  );
}

export function CompanionAvatar({
  environmentId,
  author,
  action,
  size = 32,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  action: "idle" | "coding" | "waiting" | "success" | "failed";
  size?: number;
}) {
  const { data } = useEnvironmentQuery(previews(environmentId));
  const preview = (pose: string) =>
    data?.find(
      (item) =>
        item.companionId === author.id &&
        item.action === pose &&
        item.preview.startsWith("data:image/"),
    )?.preview;
  const uri = preview(action) ?? preview("idle");
  const builtIn = isBuiltInCompanionId(author.id) ? builtInPortraits[author.id] : null;
  const source = uri ? { uri } : builtIn ? builtIn[action].poster : null;
  return (
    <View
      style={{ width: size, height: size }}
      className="items-center overflow-hidden rounded-full border border-border bg-subtle"
    >
      {source ? (
        <Image
          source={source}
          style={{ width: (size * 43) / 32, height: (size * 65) / 32 }}
          contentFit="contain"
          accessibilityLabel={author.name}
        />
      ) : (
        <AppText
          style={{ fontSize: size * 0.44, lineHeight: size - 2 }}
          className="text-foreground"
        >
          {Array.from(author.name)[0]}
        </AppText>
      )}
    </View>
  );
}

const noPrepared = Atom.make(Option.none());

export function MobileCompanionPackButton(props: {
  readonly environmentId: EnvironmentId | null;
  readonly threadId?: ThreadId;
  readonly companionId?: string;
  readonly compact?: boolean;
  readonly variant?: "pill" | "badge";
}) {
  const gt = useGT();
  const active = useCompanion(props.environmentId, props.threadId);
  const id = props.companionId ?? active.id;
  const builtIn = isBuiltInCompanionId(id);
  const bundled = isBundledCompanionPack(id, "standard") !== undefined;
  const prepared = Option.getOrNull(
    useAtomValue(
      props.environmentId
        ? environmentSession.preparedConnectionValueAtom(props.environmentId)
        : noPrepared,
    ),
  );
  const canWrite = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  const canManage = useEnvironmentScope(props.environmentId, AuthProvidersManageScope);
  const packs = useMobilePacksState();
  const catalog = useMobilePackCatalog(
    props.environmentId,
    prepared,
    active.profile.enabled && builtIn && !bundled,
  );

  if (!active.profile.enabled || !props.environmentId || !prepared || !builtIn || bundled) {
    return null;
  }

  const standardKey = mobilePackKey(id, "standard");
  const hdKey = mobilePackKey(id, "hd");
  if (packs.installed[standardKey] || packs.installed[hdKey]) {
    return null;
  }

  const hostInstalled =
    catalog?.packs.some(
      (entry) =>
        entry.companionId === id && entry.tier === "standard" && entry.status === "installed",
    ) ?? false;
  if (!hostInstalled && !(canWrite && canManage)) {
    return null;
  }

  const transfer = packs.transfers[standardKey];
  const sizeBytes = mobileStandardPackSize(catalog, id);
  const sizeLabel = sizeBytes ? formatBytes(sizeBytes) : null;
  const downloading = transfer?.status === "downloading";
  const failed = transfer?.status === "error";
  const environmentId = props.environmentId;

  const startDownload = () => {
    void Haptics.selectionAsync();
    void downloadMobilePack(environmentId, prepared, id, "standard").catch(() => {
      Dialog.alert(gt`Could not download animation pack. Try again.`);
    });
  };

  const label = downloading
    ? transfer.progress !== null
      ? gt`Downloading… ${{ percent: transfer.progress }}%`
      : gt`Downloading…`
    : failed
      ? sizeLabel
        ? gt`Retry (${{ size: sizeLabel }})`
        : gt`Retry download`
      : props.compact
        ? sizeLabel
          ? gt`Download (${{ size: sizeLabel }})`
          : gt`Download`
        : sizeLabel
          ? gt`Download animation (${{ size: sizeLabel }})`
          : gt`Download animation`;

  if (props.variant === "badge") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: downloading, busy: downloading }}
        disabled={downloading}
        onPress={startDownload}
        className={cn(
          "min-h-7 min-w-7 flex-row items-center justify-center gap-1 rounded-full border bg-card/95 px-1.5 active:opacity-70",
          failed ? "border-danger-border/60" : "border-border",
        )}
      >
        {downloading ? (
          <>
            <AppActivityIndicator colorClassName="accent-primary" />
            {transfer.progress !== null ? (
              <AppText
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-2xs font-t3-semibold text-primary"
              >
                {`${transfer.progress}%`}
              </AppText>
            ) : null}
          </>
        ) : (
          <SymbolView
            name={failed ? "exclamationmark.circle" : "arrow.down.circle"}
            size={15}
            tintColorClassName={failed ? "accent-danger-foreground" : "accent-primary"}
          />
        )}
      </Pressable>
    );
  }

  const fillPercent =
    downloading && transfer.progress !== null
      ? Math.max(6, Math.min(100, transfer.progress))
      : downloading
        ? 35
        : 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: downloading, busy: downloading }}
      disabled={downloading}
      onPress={startDownload}
      className={cn(
        "relative overflow-hidden rounded-full border px-3.5 py-1.5 active:opacity-70",
        failed
          ? "border-danger-border/60 bg-danger/10"
          : downloading
            ? "border-primary/40 bg-card"
            : "border-border bg-card/90",
      )}
    >
      {downloading ? (
        <View
          pointerEvents="none"
          className="absolute bottom-0 left-0 top-0 bg-primary/15"
          style={{ width: `${fillPercent}%` }}
        />
      ) : null}
      <View className="flex-row items-center justify-center gap-1.5">
        {downloading ? (
          <AppActivityIndicator colorClassName="accent-primary" />
        ) : (
          <SymbolView
            name={failed ? "exclamationmark.circle" : "arrow.down.circle"}
            size={15}
            tintColorClassName={failed ? "accent-danger-foreground" : "accent-primary"}
          />
        )}
        <AppText
          numberOfLines={1}
          style={downloading ? { fontVariant: ["tabular-nums"] } : undefined}
          className={cn(
            "text-xs font-t3-medium",
            failed ? "text-danger-foreground" : downloading ? "text-primary" : "text-foreground",
          )}
        >
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

export function MobileCompanion(props: {
  readonly threadId?: ThreadId;
  readonly environmentId: EnvironmentId | null;
  readonly height: number;
  readonly action: CompanionPortraitAction;
  readonly author?: CompanionAuthor | undefined;
  readonly completedAt?: number | null;
}) {
  const active = useCompanion(props.environmentId, props.threadId);
  const profile = props.author ? { ...active.profile, name: props.author.name } : active.profile;
  const id = props.author?.id ?? active.id;
  const query = useEnvironmentQuery(
    profile.enabled && props.environmentId ? previews(props.environmentId) : null,
  );
  const visible = usePortraitActive();
  const action = usePortraitAction(
    props.action,
    props.completedAt ?? null,
    visible && profile.enabled,
  );
  const builtIn = isBuiltInCompanionId(id);
  const packs = useMobilePacksState();

  if (!profile.enabled) return null;
  const preview = (pose: CompanionPortraitAction) =>
    query.data?.find(
      (item) =>
        item.companionId === id && item.action === pose && item.preview.startsWith("data:image/"),
    )?.preview;
  const uri = preview(action) ?? preview("idle");
  if (!uri && builtIn) {
    const pose = builtInPortraits[id][action];
    const standard =
      resolveLocalMobilePackUri(packs.installed, id, action, "standard") ?? pose.video;
    const hd = resolveLocalMobilePackUri(packs.installed, id, action, "hd");
    const preferHd =
      (action === "idle" || action === "sleepy" || action === "sleeping") &&
      PixelRatio.getPixelSizeForLayoutSize(props.height) > 544;
    const video = preferHd ? (hd ?? standard) : (standard ?? hd);
    if (video !== undefined) {
      return (
        <PackedPortrait
          video={video}
          fallbackVideo={video === hd ? standard : hd}
          poster={pose.poster}
          active={visible}
          label={profile.name}
          height={props.height}
        />
      );
    }
    return (
      <Image
        source={pose.poster}
        contentFit="contain"
        accessibilityLabel={profile.name}
        cachePolicy="memory"
        transition={120}
        style={{ width: (props.height * 360) / 544, height: props.height }}
      />
    );
  }
  if (!uri) {
    return (
      <View style={{ height: Math.min(props.height, 72) }} className="items-center justify-center">
        <AppText className="font-t3-medium text-foreground">{profile.name}</AppText>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      contentFit="contain"
      accessibilityLabel={profile.name}
      cachePolicy="memory"
      transition={120}
      style={{ width: (props.height * 360) / 544, height: props.height }}
    />
  );
}
