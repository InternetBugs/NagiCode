import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  activeCompanionId,
  DEFAULT_COMPANION_PROFILE,
  IROHA_COMPANION_ID,
  type CompanionPortraitAction,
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

// Decode a poster once. Changing the header transform never switches image resolution.
const stills = {
  idle: require("../../../../web/src/components/companion/iroha/idle.webp"),
  thinking: require("../../../../web/src/components/companion/iroha/thinking.webp"),
  coding: require("../../../../web/src/components/companion/iroha/laptop.webp"),
  success: require("../../../../web/src/components/companion/iroha/success.webp"),
  failed: require("../../../../web/src/components/companion/iroha/failed.webp"),
  waiting: require("../../../../web/src/components/companion/iroha/waiting.webp"),
};
const largeIdle = require("../../../../web/src/components/companion/iroha/large/idle.webp");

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
        .pipe(
          Effect.map((library) => library.portraits.filter((item) => item.companionId === owner)),
        );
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
  readonly environmentId: EnvironmentId;
  readonly height: number;
  readonly action: keyof typeof stills;
}) {
  const { profile, id } = useCompanion(props.environmentId);
  const query = useEnvironmentQuery(profile.enabled ? previews(props.environmentId) : null);
  if (!profile.enabled) return null;
  const preview = (action: CompanionPortraitAction) =>
    query.data?.find(
      (item) =>
        item.companionId === id && item.action === action && item.preview.startsWith("data:image/"),
    )?.preview;
  const uri = preview(props.action) ?? preview("idle");
  const source =
    props.action === "idle" && PixelRatio.getPixelSizeForLayoutSize(props.height) > 544
      ? largeIdle
      : stills[props.action];
  if (!uri && id !== IROHA_COMPANION_ID) {
    return (
      <View style={{ height: Math.min(props.height, 72) }} className="items-center justify-center">
        <AppText className="font-t3-medium text-foreground">{profile.name}</AppText>
      </View>
    );
  }
  return (
    <Image
      source={uri ? { uri } : source}
      contentFit="contain"
      accessibilityLabel={profile.name}
      cachePolicy="memory"
      transition={120}
      style={{ width: (props.height * 360) / 544, height: props.height }}
    />
  );
}
