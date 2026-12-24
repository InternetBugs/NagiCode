import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  companionAction,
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
import { Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { PixelRatio, View } from "react-native";
import { connectionAtomRuntime } from "../../connection/runtime";
import { environmentSession } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentQuery } from "../../state/query";
import { AppText } from "../../components/ui/AppText";
import { useQuietThreadStructure } from "../../state/use-thread-detail";
import { PackedPortrait, usePortraitActive } from "./PackedPortrait";

const loops = {
  idle: {
    video: require("../../../../web/src/components/companion/iroha/idle.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/idle.webp"),
  },
  thinking: {
    video: require("../../../../web/src/components/companion/iroha/thinking.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/thinking.webp"),
  },
  coding: {
    video: require("../../../../web/src/components/companion/iroha/laptop.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/laptop.webp"),
  },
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
const largeRest = {
  idle: {
    video: require("../../../../web/src/components/companion/iroha/large/idle.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/large/idle.webp"),
  },
  sleepy: {
    video: require("../../../../web/src/components/companion/iroha/large/sleepy.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/large/sleepy.webp"),
  },
  sleeping: {
    video: require("../../../../web/src/components/companion/iroha/large/sleeping.mp4"),
    poster: require("../../../../web/src/components/companion/iroha/large/sleeping.webp"),
  },
};
const hareLoops = {
  idle: {
    video: require("../../../../web/src/components/companion/hare/idle.mp4"),
    poster: require("../../../../web/src/components/companion/hare/idle.webp"),
  },
  thinking: {
    video: require("../../../../web/src/components/companion/hare/thinking.mp4"),
    poster: require("../../../../web/src/components/companion/hare/thinking.webp"),
  },
  coding: {
    video: require("../../../../web/src/components/companion/hare/tablet.mp4"),
    poster: require("../../../../web/src/components/companion/hare/tablet.webp"),
  },
  success: {
    video: require("../../../../web/src/components/companion/hare/success.mp4"),
    poster: require("../../../../web/src/components/companion/hare/success.webp"),
  },
  failed: {
    video: require("../../../../web/src/components/companion/hare/failed.mp4"),
    poster: require("../../../../web/src/components/companion/hare/failed.webp"),
  },
  waiting: {
    video: require("../../../../web/src/components/companion/hare/waiting.mp4"),
    poster: require("../../../../web/src/components/companion/hare/waiting.webp"),
  },
  happy: {
    video: require("../../../../web/src/components/companion/hare/happy.mp4"),
    poster: require("../../../../web/src/components/companion/hare/happy.webp"),
  },
  sleepy: {
    video: require("../../../../web/src/components/companion/hare/sleepy.mp4"),
    poster: require("../../../../web/src/components/companion/hare/sleepy.webp"),
  },
  sleeping: {
    video: require("../../../../web/src/components/companion/hare/sleeping.mp4"),
    poster: require("../../../../web/src/components/companion/hare/sleeping.webp"),
  },
} satisfies typeof loops;
const hareLargeRest = {
  idle: {
    video: require("../../../../web/src/components/companion/hare/large/idle.mp4"),
    poster: require("../../../../web/src/components/companion/hare/large/idle.webp"),
  },
  sleepy: {
    video: require("../../../../web/src/components/companion/hare/large/sleepy.mp4"),
    poster: require("../../../../web/src/components/companion/hare/large/sleepy.webp"),
  },
  sleeping: {
    video: require("../../../../web/src/components/companion/hare/large/sleeping.mp4"),
    poster: require("../../../../web/src/components/companion/hare/large/sleeping.webp"),
  },
} satisfies typeof largeRest;

const ibukiLoops = {
  idle: {
    video: require("../../../../web/src/components/companion/ibuki/idle.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/idle.webp"),
  },
  thinking: {
    video: require("../../../../web/src/components/companion/ibuki/thinking.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/thinking.webp"),
  },
  coding: {
    video: require("../../../../web/src/components/companion/ibuki/board.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/board.webp"),
  },
  success: {
    video: require("../../../../web/src/components/companion/ibuki/success.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/success.webp"),
  },
  failed: {
    video: require("../../../../web/src/components/companion/ibuki/failed.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/failed.webp"),
  },
  happy: {
    video: require("../../../../web/src/components/companion/ibuki/happy.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/happy.webp"),
  },
  waiting: {
    video: require("../../../../web/src/components/companion/ibuki/waiting.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/waiting.webp"),
  },
  sleepy: {
    video: require("../../../../web/src/components/companion/ibuki/sleepy.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/sleepy.webp"),
  },
  sleeping: {
    video: require("../../../../web/src/components/companion/ibuki/sleeping.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/sleeping.webp"),
  },
} satisfies typeof loops;
const ibukiLargeRest = {
  idle: {
    video: require("../../../../web/src/components/companion/ibuki/large/idle.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/large/idle.webp"),
  },
  sleepy: {
    video: require("../../../../web/src/components/companion/ibuki/large/sleepy.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/large/sleepy.webp"),
  },
  sleeping: {
    video: require("../../../../web/src/components/companion/ibuki/large/sleeping.mp4"),
    poster: require("../../../../web/src/components/companion/ibuki/large/sleeping.webp"),
  },
} satisfies typeof largeRest;

const mariPoster = require("../../../../web/src/components/companion/mari/idle.webp");
const builtInPortraits = {
  [IROHA_COMPANION_ID]: { loops, largeRest },
  [HARE_COMPANION_ID]: { loops: hareLoops, largeRest: hareLargeRest },
  [IBUKI_COMPANION_ID]: { loops: ibukiLoops, largeRest: ibukiLargeRest },
  [MARI_COMPANION_ID]: { poster: mariPoster },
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
export function useCompanion(environmentId: EnvironmentId | null, threadId?: ThreadId) {
  const settings = useAtomValue(
    environmentId ? serverEnvironment.settingsValueAtom(environmentId) : noEnvironment,
  );
  const team = useEnvironmentQuery(
    environmentId && threadId && settings?.companion?.enabled
      ? serverEnvironment.companionDirectory(environmentId)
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
      status === "limited",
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

export function CompanionAvatar({
  environmentId,
  author,
  action,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  action: "idle" | "coding" | "waiting" | "success" | "failed";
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
  const source = uri
    ? { uri }
    : builtIn
      ? "poster" in builtIn
        ? builtIn.poster
        : builtIn.loops[action].poster
      : null;
  return (
    <View className="size-8 items-center overflow-hidden rounded-full border border-border bg-subtle">
      {source ? (
        <Image
          source={source}
          style={{ width: 43, height: 65 }}
          contentFit="contain"
          accessibilityLabel={author.name}
        />
      ) : (
        <AppText className="text-sm leading-7 text-foreground">
          {Array.from(author.name)[0]}
        </AppText>
      )}
    </View>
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
  if (!profile.enabled) return null;
  const preview = (action: CompanionPortraitAction) =>
    query.data?.find(
      (item) =>
        item.companionId === id && item.action === action && item.preview.startsWith("data:image/"),
    )?.preview;
  const uri = preview(action) ?? preview("idle");
  if (!uri && isBuiltInCompanionId(id)) {
    const portraits = builtInPortraits[id];
    if ("poster" in portraits) {
      return (
        <Image
          source={portraits.poster}
          contentFit="contain"
          accessibilityLabel={profile.name}
          cachePolicy="memory"
          transition={120}
          style={{ width: (props.height * 360) / 544, height: props.height }}
        />
      );
    }
    const pose =
      action === "reading" || action === "searching" || action === "running" ? "coding" : action;
    const loop =
      (pose === "idle" || pose === "sleepy" || pose === "sleeping") &&
      PixelRatio.getPixelSizeForLayoutSize(props.height) > 544
        ? portraits.largeRest[pose]
        : portraits.loops[pose];
    return <PackedPortrait {...loop} active={visible} label={profile.name} height={props.height} />;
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
