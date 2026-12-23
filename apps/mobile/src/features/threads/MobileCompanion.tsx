import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  activeCompanionId,
  DEFAULT_COMPANION_PROFILE,
  HARE_COMPANION_ID,
  IROHA_COMPANION_ID,
  type CompanionPortraitAction,
  type CompanionAuthor,
  type EnvironmentId,
} from "@t3tools/contracts";
import { Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { Image } from "expo-image";
import { PixelRatio, View } from "react-native";
import { connectionAtomRuntime } from "../../connection/runtime";
import { environmentSession } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentQuery } from "../../state/query";
import { AppText } from "../../components/ui/AppText";
import { PackedPortrait } from "./PackedPortrait";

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
};
const largeIdle = {
  video: require("../../../../web/src/components/companion/iroha/large/idle.mp4"),
  poster: require("../../../../web/src/components/companion/iroha/large/idle.webp"),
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
} satisfies typeof loops;
const hareLargeIdle = {
  video: require("../../../../web/src/components/companion/hare/large/idle.mp4"),
  poster: require("../../../../web/src/components/companion/hare/large/idle.webp"),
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
export function useCompanion(environmentId: EnvironmentId | null) {
  const settings = useAtomValue(
    environmentId ? serverEnvironment.settingsValueAtom(environmentId) : noEnvironment,
  );
  return {
    profile: settings?.companion ?? DEFAULT_COMPANION_PROFILE,
    id: settings ? activeCompanionId(settings) : IROHA_COMPANION_ID,
  };
}

export function MobileCompanion(props: {
  readonly environmentId: EnvironmentId | null;
  readonly height: number;
  readonly action: keyof typeof loops;
  readonly author?: CompanionAuthor;
}) {
  const active = useCompanion(props.environmentId);
  const profile = props.author ? { ...active.profile, name: props.author.name } : active.profile;
  const id = props.author?.id ?? active.id;
  const query = useEnvironmentQuery(
    profile.enabled && props.environmentId ? previews(props.environmentId) : null,
  );
  if (!profile.enabled) return null;
  const preview = (action: CompanionPortraitAction) =>
    query.data?.find(
      (item) =>
        item.companionId === id && item.action === action && item.preview.startsWith("data:image/"),
    )?.preview;
  const uri = preview(props.action) ?? preview("idle");
  const large = props.action === "idle" && PixelRatio.getPixelSizeForLayoutSize(props.height) > 544;
  if (!uri && id === HARE_COMPANION_ID) {
    const loop = large ? hareLargeIdle : hareLoops[props.action];
    return <PackedPortrait {...loop} label={profile.name} height={props.height} />;
  }
  if (!uri && id === IROHA_COMPANION_ID) {
    const loop = large ? largeIdle : loops[props.action];
    return <PackedPortrait {...loop} label={profile.name} height={props.height} />;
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
