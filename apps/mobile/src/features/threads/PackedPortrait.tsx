import { useIsFocused } from "@react-navigation/native";
import { requireNativeView, requireOptionalNativeModule } from "expo";
import { Asset } from "expo-asset";
import { Image } from "expo-image";
import { use, useEffect, useState } from "react";
import { StyleSheet, View, type NativeSyntheticEvent, type ViewProps } from "react-native";
import { useAppActive, useReduceMotionEnabled } from "../../lib/appState";
import { NativeWorkspaceTabActivityContext } from "../../native/v5-workspace-context";
import { PhoneWorkspaceContext } from "./PhoneWorkspace";

interface PackedPortraitProps extends ViewProps {
  readonly source: string;
  readonly active: boolean;
  readonly onReadyChange: (
    event: NativeSyntheticEvent<{ ready: boolean; failedSource?: string }>,
  ) => void;
}

const NativePortrait = requireOptionalNativeModule("T3PackedPortrait")
  ? requireNativeView<PackedPortraitProps>("T3PackedPortrait")
  : null;

export function usePortraitActive() {
  const focused = useIsFocused();
  const foreground = useAppActive();
  const tab = use(NativeWorkspaceTabActivityContext);
  const phone = use(PhoneWorkspaceContext);
  return focused && foreground && tab?.active !== false && !phone?.drawerVisible;
}

export function PackedPortrait(props: {
  readonly video: number | string;
  readonly fallbackVideo: number | string | undefined;
  readonly poster: number;
  readonly label: string;
  readonly height: number;
  readonly active: boolean;
}) {
  const { active, video: primary, fallbackVideo } = props;
  const reduceMotion = useReduceMotionEnabled();
  const [local, setLocal] = useState<{ video: number; uri: string } | null>(null);
  const [failedVideo, setFailedVideo] = useState<number | string | null>(null);
  if (failedVideo !== null && (!active || failedVideo !== primary)) setFailedVideo(null);
  const video = failedVideo === primary ? fallbackVideo : primary;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- resolve bundled resources and Metro URLs to a local file before native playback
  useEffect(() => {
    if (
      typeof video !== "number" ||
      !NativePortrait ||
      reduceMotion ||
      !active ||
      local?.video === video
    ) {
      return;
    }
    let cancelled = false;
    void Asset.fromModule(video)
      .downloadAsync()
      .then(
        (asset) => {
          if (cancelled) return;
          if (asset.localUri) setLocal({ video, uri: asset.localUri });
          else setFailedVideo(primary);
        },
        () => {
          if (!cancelled) setFailedVideo(primary);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [active, reduceMotion, video, local?.video, primary]);

  const resolvedUri =
    typeof video === "string" ? video : local && local.video === video ? local.uri : undefined;
  const uri = !reduceMotion ? resolvedUri : undefined;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={props.label}
      pointerEvents="none"
      style={{ height: props.height, width: (props.height * 360) / 544 }}
    >
      {NativePortrait && uri ? (
        <Loop
          key={video === primary ? "primary" : "fallback"}
          uri={uri}
          active={active}
          poster={props.poster}
          onFailure={() => setFailedVideo(primary)}
        />
      ) : (
        <Poster source={props.poster} />
      )}
    </View>
  );
}

function Poster({ source }: { readonly source: number }) {
  return (
    <Image
      source={source}
      contentFit="contain"
      cachePolicy="memory"
      style={StyleSheet.absoluteFill}
    />
  );
}

function Loop({
  uri,
  active,
  poster,
  onFailure,
}: {
  readonly uri: string;
  readonly active: boolean;
  readonly poster: number;
  readonly onFailure: () => void;
}) {
  const [ready, setReady] = useState(false);
  if (!NativePortrait) return <Poster source={poster} />;
  return (
    <>
      <NativePortrait
        source={uri}
        active={active}
        style={StyleSheet.absoluteFill}
        onReadyChange={({ nativeEvent }) => {
          if (nativeEvent.failedSource && nativeEvent.failedSource !== uri) return;
          setReady(nativeEvent.ready);
          if (nativeEvent.failedSource) onFailure();
        }}
      />
      {!ready ? <Poster source={poster} /> : null}
    </>
  );
}
