import type { EnvironmentId } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useGT } from "gt-react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardState } from "react-native-keyboard-controller";
import { Animated, Pressable, ScrollView, View } from "react-native";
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
import { MobileCompanion, ThreadCompanion, useCompanion } from "./MobileCompanion";
import { useTeamAccess } from "./CompanionTeamPanel";
import { companionConversation, companionPose } from "./companion-members";
import { useTeamTarget } from "./companion-target";
import { useAtomValue } from "@effect/atom-react";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useSelectWorkspaceTab } from "../layout/workspace/useSelectWorkspaceTab";

const round =
  "size-[48px] items-center justify-center rounded-full border border-border bg-card/90";
function HeaderCast({
  thread,
  reading,
  title,
  subtitle,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly reading: boolean;
  readonly title: string;
  readonly subtitle: string;
}) {
  const gt = useGT();
  const { environmentId, id: threadId } = thread;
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
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const { helperId, toggle } = useTeamTarget(threadId);
  const conversation =
    team.data && settings ? companionConversation(settings, team.data, threadId, undefined) : null;
  const tasks = conversation?.tasks ?? [];
  const helpers =
    conversation?.leadId === undefined
      ? []
      : conversation.authors.filter((author) => author.id !== conversation.leadId);
  return (
    <View style={{ height: small ? 54 : 96, justifyContent: "center" }}>
      <Animated.View
        style={{ transform: [{ scale }], flexDirection: "row", alignItems: "flex-end", gap: 4 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          onPress={() => Dialog.alert(title, subtitle)}
        >
          <ThreadCompanion height={104} thread={thread} />
        </Pressable>
        {helpers.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ alignItems: "flex-end", gap: 4 }}
          >
            {helpers.map((author) => {
              const { action, at } = companionPose(tasks, author.id);
              return (
                <Pressable
                  key={author.id}
                  accessibilityRole="button"
                  accessibilityLabel={gt`Message ${{ name: author.name }}`}
                  onPress={() => toggle(author.id)}
                >
                  <View
                    className={[
                      "rounded-xl border px-0.5",
                      helperId === author.id
                        ? "border-primary/40 bg-primary/10"
                        : "border-transparent",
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
                </Pressable>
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
  const { profile } = useCompanion(props.environmentId, props.thread?.id);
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
        <View className="min-h-[48px] min-w-0 flex-1 items-center justify-center">
          {profile.enabled && props.thread ? (
            <HeaderCast
              thread={props.thread}
              reading={props.reading}
              title={props.title}
              subtitle={props.subtitle}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={props.title}
            onPress={() => Dialog.alert(props.title, props.subtitle)}
          >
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
