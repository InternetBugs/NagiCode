import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardState } from "react-native-keyboard-controller";
import { Animated, Pressable, View } from "react-native";
import { useEffect, useState } from "react";
import { NativeStackScreenOptions } from "../../native/StackHeader";
import { CompactBrandTitle } from "../../components/CompactBrandTitle";
import { AppText } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { Menu } from "../../components/ui/Menu";
import {
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../components/ui/menuActionItems";
import type { AppBarAction, AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";
import * as Dialog from "../../components/ui/Dialog";
import { MobileCompanion, useCompanion } from "./MobileCompanion";
import { useTeamAccess } from "./CompanionTeamPanel";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import type { resolveThreadListV2RowStatus } from "./threadListV2";
import { useSelectWorkspaceTab } from "../layout/workspace/useSelectWorkspaceTab";

const round =
  "size-[48px] items-center justify-center rounded-full border border-border bg-card/90";
type Status = ReturnType<typeof resolveThreadListV2RowStatus>;
function portraitAction(status: Status | undefined) {
  switch (status) {
    case "preparing":
      return "thinking";
    case "working":
      return "coding";
    case "failed":
      return "failed";
    case "approval":
    case "input":
    case "request":
    case "waiting":
    case "limited":
      return "waiting";
    default:
      return "idle";
  }
}
function HeaderPortrait({
  environmentId,
  threadId,
  reading,
  status,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly reading: boolean;
  readonly status: Status | undefined;
}) {
  const enabled = useTeamAccess(environmentId);
  const team = useEnvironmentQuery(
    enabled ? serverEnvironment.companionTeam(environmentId)(threadId) : null,
  );
  const keyboard = useKeyboardState((state) => state.isVisible);
  const small = reading || keyboard;
  const [scale] = useState(() => new Animated.Value(1));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drive only native transforms while the feed and keyboard move
  useEffect(() => {
    const animation = Animated.timing(scale, {
      toValue: small ? 0.57 : 1,
      duration: 190,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [scale, small]);
  if (team.data?.assignments.some((task) => task.status !== "cancelled")) return null;
  return (
    <View style={{ height: small ? 54 : 96, justifyContent: "center" }}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <MobileCompanion
          height={104}
          action={portraitAction(status)}
          environmentId={environmentId}
        />
      </Animated.View>
    </View>
  );
}
export function PhoneThreadHeader(props: {
  readonly title: string;
  readonly subtitle: string;
  readonly draft: boolean;
  readonly threadId?: ThreadId | null;
  readonly environmentId: EnvironmentId | null;
  readonly reading: boolean;
  readonly onOpenSidebar: () => void;
  readonly status: Status | undefined;
  readonly actions: readonly AppBarAction[];
  readonly menus: readonly AppBarMenu[];
}) {
  const gt = useGT();
  const select = useSelectWorkspaceTab();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { profile } = useCompanion(props.environmentId);
  const items: AppBarMenuItem[] = [
    ...props.actions.map((action) => ({
      ...action,
      id: action.accessibilityLabel,
      icon: typeof action.icon === "string" ? action.icon : action.icon.ios,
      title: action.accessibilityLabel,
    })),
    ...props.menus.map((menu) => ({
      ...menu,
      id: menu.title,
      icon: typeof menu.icon === "string" ? menu.icon : menu.icon.ios,
    })),
    {
      id: "pulls",
      icon: "arrow.triangle.branch",
      title: gt`Pull requests`,
      onPress: () => select("pullRequests"),
    },
    {
      id: "issues",
      icon: "list.bullet",
      title: gt({ context: "screen title, list of issues" })`Issues`,
      onPress: () => select("issues"),
    },
    {
      id: "usage",
      icon: "chart.bar.xaxis",
      title: gt`Usage`,
      onPress: () => navigation.navigate("SettingsUsage"),
    },
    {
      id: "pair",
      icon: "qrcode.viewfinder",
      title: gt`Pair environment`,
      onPress: () => navigation.navigate("SettingsEnvironmentNew"),
    },
    {
      id: "settings",
      icon: "gearshape",
      title: gt`Settings`,
      onPress: () => navigation.navigate("Settings"),
    },
  ];
  return (
    <View
      className="flex-row items-start justify-between gap-2 bg-screen px-4 pb-2"
      style={{ paddingTop: insets.top + 8 }}
    >
      <NativeStackScreenOptions options={{ headerShown: false, gestureEnabled: false }} />
      <Pressable
        className={round}
        accessibilityRole="button"
        accessibilityLabel={gt`Show sidebar`}
        onPress={props.onOpenSidebar}
      >
        <SymbolView name="line.3.horizontal" size={21} tintColorClassName="accent-foreground" />
      </Pressable>
      {props.draft ? (
        <View className="h-[48px] flex-row items-center gap-2">
          <CompactBrandTitle accessibilityLabel="NagiCode" />
        </View>
      ) : (
        <Pressable
          className="min-h-[48px] min-w-0 flex-1 items-center justify-center"
          accessibilityRole="button"
          accessibilityLabel={props.title}
          onPress={() => Dialog.alert(props.title, props.subtitle)}
        >
          {profile.enabled && props.environmentId && props.threadId ? (
            <HeaderPortrait
              environmentId={props.environmentId}
              threadId={props.threadId}
              reading={props.reading}
              status={props.status}
            />
          ) : null}
          <View className="max-w-full flex-row items-center gap-1 rounded-full border border-border bg-card/90 px-3 py-1.5">
            <AppText numberOfLines={1} className="shrink font-t3-medium text-sm text-foreground">
              {props.title}
            </AppText>
            <SymbolView
              name="chevron.down"
              size={11}
              tintColorClassName="accent-foreground-muted"
            />
          </View>
        </Pressable>
      )}
      <Menu
        accessibilityRole="button"
        accessibilityLabel={gt`More actions`}
        actions={menuActionsFromAppBarItems(items)}
        onPressAction={({ nativeEvent }) => findAppBarMenuItem(items, nativeEvent.event)?.onPress()}
      >
        <View className={round}>
          <SymbolView name="ellipsis" size={22} tintColorClassName="accent-foreground" />
        </View>
      </Menu>
    </View>
  );
}
