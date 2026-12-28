import type { CompanionAuthor, EnvironmentId } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import * as Haptics from "expo-haptics";
import { useGT, useMessages } from "gt-react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardState } from "react-native-keyboard-controller";
import { Animated, Platform, Pressable, ScrollView, View } from "react-native";
import { use, useEffect, useId, useLayoutEffect, useState } from "react";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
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
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import {
  MobileCompanion,
  MobileCompanionPackButton,
  ThreadCompanion,
  useCompanion,
  useTeamAccess,
  CompanionAvatar,
} from "./MobileCompanion";
import { CompanionTaskCount, QuickQuestionButton } from "./CompanionTeamPanel";
import {
  companionChatTitle,
  quickQuestionLabel,
} from "../../../../mobile-nitro/src/features/thread/companionChat";
import { useCompanionChat } from "./useCompanionChat";
import { useHasCompanionDirectory } from "./CompanionSidebar";
import { companionConversation, companionPose } from "./companion-members";
import { useTeamTarget } from "./companion-target";
import { useAtomValue } from "@effect/atom-react";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useSelectWorkspaceTab } from "../layout/workspace/useSelectWorkspaceTab";
import { PhoneWorkspaceContext } from "./PhoneWorkspace";

const HEADER_PADDING_TOP = 8;
const HEADER_PADDING_BOTTOM = 8;
const HEADER_BUTTON_SIZE = 48;
const COMPACT_CAST_HEIGHT = 54;
const FULL_CAST_HEIGHT = 96;
const CAST_GLOW_INSET_X = 36;
const CAST_GLOW_INSET_TOP = 12;
const CAST_GLOW_INSET_BOTTOM = 14;
const DEFAULT_PILL_HEIGHT = 32;
const round =
  "z-10 size-[48px] items-center justify-center rounded-full border border-border bg-card/90";
function HeaderCast({
  thread,
  reading,
  glow,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly reading: boolean;
  readonly glow: { readonly core: string; readonly edge: string } | null;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const glowGradientId = `phone-cast-glow-${useId().replaceAll(":", "")}`;
  const { environmentId, id: threadId } = thread;
  const { read, canManage: enabled } = useTeamAccess(environmentId);
  const m = useMessages();
  const openChat = useCompanionChat();
  const team = useEnvironmentQuery(
    enabled
      ? serverEnvironment.companionTeam(environmentId)(threadId)
      : read && !thread.lineage.sideChat
        ? serverEnvironment.companionRoster(environmentId)(threadId)
        : null,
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
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const { target, select } = useTeamTarget(environmentId, threadId);
  const conversation =
    team.data && settings ? companionConversation(settings, team.data, threadId, target) : null;
  const tasks = conversation?.tasks ?? [];
  const helpers = !conversation?.leadId
    ? []
    : conversation.authors.filter((author) => author.id !== conversation.leadId);
  return (
    <View
      pointerEvents="box-none"
      style={{
        height: small ? COMPACT_CAST_HEIGHT : FULL_CAST_HEIGHT,
        justifyContent: "center",
      }}
    >
      <Animated.View
        pointerEvents="box-none"
        style={{ transform: [{ scale }], flexDirection: "row", alignItems: "flex-end", gap: 4 }}
      >
        {glow ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: -CAST_GLOW_INSET_TOP,
              bottom: -CAST_GLOW_INSET_BOTTOM,
              left: -CAST_GLOW_INSET_X,
              right: -CAST_GLOW_INSET_X,
            }}
          >
            <Svg accessibilityElementsHidden width="100%" height="100%">
              <Defs>
                <RadialGradient
                  id={glowGradientId}
                  cx="50%"
                  cy="52%"
                  fx="50%"
                  fy="52%"
                  rx="50%"
                  ry="50%"
                >
                  <Stop offset={0} stopColor={glow.core} stopOpacity={0.98} />
                  <Stop offset={0.48} stopColor={glow.core} stopOpacity={0.93} />
                  <Stop offset={0.72} stopColor={glow.edge} stopOpacity={0.56} />
                  <Stop offset={1} stopColor={glow.edge} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${glowGradientId})`} />
            </Svg>
          </View>
        ) : null}
        <View className="relative">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Manage companions`}
            onPress={() => {
              if (enabled) {
                navigation.navigate("ThreadCompanions", { environmentId, threadId });
              } else {
                Dialog.alert(
                  gt`Manage companions`,
                  gt`This connection does not have permission to manage the environment.`,
                );
              }
            }}
            onLongPress={
              enabled
                ? () => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    navigation.navigate("ThreadCompanions", { environmentId, threadId });
                  }
                : undefined
            }
          >
            <ThreadCompanion height={104} thread={thread} />
          </Pressable>
          {!small ? (
            <View className="absolute -right-2 bottom-1">
              <MobileCompanionPackButton
                environmentId={environmentId}
                threadId={threadId}
                variant="badge"
              />
            </View>
          ) : null}
        </View>
        {conversation && helpers.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ alignItems: "flex-end", gap: 4 }}
          >
            {helpers.map((author) => {
              const { action, at, count } = companionPose(tasks, author.id);
              const chat = !thread.lineage.sideChat && conversation.canChat(author.id);
              const selected = target?.helperId === author.id;
              const ask = () => select(selected ? null : conversation.pick(author.id));
              const directChat = chat && !(enabled && conversation.needsChoice(author.id));
              return (
                <View key={author.id} className="relative">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={m(
                      directChat
                        ? companionChatTitle(author.name)
                        : quickQuestionLabel(author.name),
                    )}
                    onPress={() =>
                      directChat ? openChat({ environmentId, threadId }, author) : ask()
                    }
                  >
                    <View
                      className={[
                        "rounded-xl border px-2",
                        selected ? "border-primary/40 bg-primary/10" : "border-transparent",
                      ].join(" ")}
                    >
                      <MobileCompanion
                        author={author}
                        environmentId={environmentId}
                        height={88}
                        action={action}
                        completedAt={at}
                      />
                    </View>
                    <CompanionTaskCount count={count} />
                  </Pressable>
                  {chat && (
                    <QuickQuestionButton name={author.name} canManage={enabled} onPress={ask} />
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}
      </Animated.View>
    </View>
  );
}
export function PhoneThreadHeader(props: {
  readonly title: string;
  readonly subtitle: string;
  readonly draft: boolean;
  readonly thread?: EnvironmentThreadShell | undefined;
  readonly chatAuthor?: CompanionAuthor | null;
  readonly environmentId: EnvironmentId | null;
  readonly reading: boolean;
  readonly onOpenSidebar: () => void;
  readonly actions: readonly AppBarAction[];
  readonly menus: readonly AppBarMenu[];
}) {
  const gt = useGT();
  const select = useSelectWorkspaceTab();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const phone = use(PhoneWorkspaceContext);
  const { themeAppearance, themeVariables: theme } = useAppearancePreferences();
  const fadeGradientId = `phone-header-fade-${useId().replaceAll(":", "")}`;
  const { profile } = useCompanion(props.environmentId, props.thread?.id);
  const canManageCompanions = useHasCompanionDirectory(props.thread?.environmentId ?? null);
  const overlay = !props.draft && phone !== null;
  const author = props.chatAuthor;
  const showCast = profile.enabled && props.thread !== undefined && !author;
  const [pillHeight, setPillHeight] = useState(DEFAULT_PILL_HEIGHT);
  // Reserve the compact height so scrolling never shifts the list as the portrait shrinks.
  const overlayHeaderHeight =
    insets.top +
    HEADER_PADDING_TOP +
    Math.max(HEADER_BUTTON_SIZE, (showCast ? COMPACT_CAST_HEIGHT : 0) + pillHeight) +
    HEADER_PADDING_BOTTOM;
  const setOverlayHeaderHeight = phone?.setOverlayHeaderHeight;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shares the floating header's stable clearance with the feed and overlays beneath it
  useLayoutEffect(() => {
    if (!setOverlayHeaderHeight) return;
    if (!overlay) {
      setOverlayHeaderHeight(0);
      return;
    }
    setOverlayHeaderHeight(overlayHeaderHeight);
    return () => setOverlayHeaderHeight(0);
  }, [overlay, overlayHeaderHeight, setOverlayHeaderHeight]);
  const fadeColor = theme[Platform.OS === "android" ? "--color-thread-canvas" : "--color-screen"];
  const castGlow = overlay
    ? {
        core: themeAppearance === "dark" ? theme["--color-grouped-card"] : theme["--color-card"],
        edge: fadeColor,
      }
    : null;
  const fadeHeight = insets.top + 18;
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
    ...(props.thread && canManageCompanions
      ? [
          {
            id: "companions",
            icon: "person.2" as const,
            title: gt`Companions`,
            onPress: () =>
              navigation.navigate("ThreadCompanions", {
                environmentId: props.thread!.environmentId,
                threadId: props.thread!.id,
              }),
          },
        ]
      : []),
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
      pointerEvents={overlay ? "box-none" : "auto"}
      className={
        overlay
          ? "flex-row items-start justify-between gap-2 px-4 pb-2"
          : "flex-row items-start justify-between gap-2 bg-screen px-4 pb-2"
      }
      style={{
        paddingTop: insets.top + HEADER_PADDING_TOP,
        ...(overlay ? { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 } : {}),
      }}
    >
      <NativeStackScreenOptions options={{ headerShown: false, gestureEnabled: false }} />
      {overlay ? (
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: 0, left: 0, right: 0, height: fadeHeight }}
        >
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={fadeGradientId} x1="0%" x2="0%" y1="0%" y2="100%">
                <Stop offset={0} stopColor={fadeColor} stopOpacity={0.9} />
                <Stop offset={0.65} stopColor={fadeColor} stopOpacity={0.45} />
                <Stop offset={1} stopColor={fadeColor} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${fadeGradientId})`} />
          </Svg>
        </View>
      ) : null}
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
        <View
          pointerEvents={overlay ? "box-none" : "auto"}
          className="min-h-[48px] min-w-0 flex-1 items-center justify-center"
        >
          {showCast && props.thread ? (
            <HeaderCast thread={props.thread} reading={props.reading} glow={castGlow} />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={props.title}
            onLayout={(event) => {
              const next = Math.ceil(event.nativeEvent.layout.height);
              if (next > 0) setPillHeight((current) => (current === next ? current : next));
            }}
            onPress={() => Dialog.alert(props.title, props.subtitle)}
          >
            <View className="max-w-full flex-row items-center gap-1 rounded-full border border-border bg-card/90 px-3 py-1.5">
              {author && props.thread && (
                <CompanionAvatar
                  environmentId={props.thread.environmentId}
                  author={author}
                  action="idle"
                  size={20}
                />
              )}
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
        </View>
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
