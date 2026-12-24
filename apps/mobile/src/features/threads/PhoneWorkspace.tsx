import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { createContext, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  BackHandler,
  Keyboard,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGT } from "gt-react-native";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import {
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../layout/adaptive-workspace-context";
import { WorkspaceThreadSidebar } from "../layout/workspace/WorkspaceThreadSidebar";
import { useSavedEnvironmentLabels } from "../../state/use-remote-environment-registry";

export const PhoneWorkspaceContext = createContext<{
  readonly open: () => void;
  readonly drawerVisible: boolean;
  readonly reading: boolean;
  readonly setReading: (reading: boolean) => void;
} | null>(null);

const DRAWER_CONTENT_RADIUS = 24;

export function PhoneThreadList({
  width,
  close = Keyboard.dismiss,
}: {
  readonly width: number;
  readonly close?: () => void;
}) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { startNewTask, setPrimarySidebarSearchQuery } = useAdaptiveWorkspaceLayout();
  const { primarySidebarSearchQuery } = useWorkspacePaneState();
  const labels = useSavedEnvironmentLabels();
  const environment = labels.size === 1 ? labels.values().next().value : undefined;
  const leave = (action: () => void) => {
    close();
    action();
  };
  return (
    <View className="flex-1 bg-drawer" style={{ paddingBottom: insets.bottom + 8 }}>
      <View style={{ height: insets.top + 6 }} />
      <View className="flex-row items-center gap-2 px-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Environments`}
          className="min-h-[48px] flex-1 flex-row items-center gap-2"
          onPress={() => leave(() => navigation.navigate("SettingsEnvironments"))}
        >
          <SymbolView name="desktopcomputer" size={19} tintColorClassName="accent-foreground" />
          <AppText numberOfLines={1} className="shrink font-t3-medium text-foreground">
            {environment ?? gt`Environments`}
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          className="min-h-[48px] flex-row items-center gap-1 px-2"
          onPress={() => leave(() => navigation.navigate("SettingsUsage"))}
        >
          <SymbolView name="chart.bar.xaxis" size={18} tintColorClassName="accent-foreground" />
          <AppText className="text-foreground">{gt`Usage`}</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`New thread`}
          onPress={() => leave(startNewTask)}
          className="size-[48px] items-center justify-center"
        >
          <SymbolView name="house" size={21} tintColorClassName="accent-foreground" />
        </Pressable>
      </View>
      <WorkspaceThreadSidebar drawer={{ width, close }} />
      <View className="flex-row items-center gap-2 px-3 pt-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Settings`}
          onPress={() => leave(() => navigation.navigate("Settings"))}
          className="size-[48px] items-center justify-center rounded-full border border-border bg-card"
        >
          <SymbolView name="gearshape" size={20} tintColorClassName="accent-foreground" />
        </Pressable>
        <View className="min-w-0 flex-1 flex-row items-center gap-2 rounded-full border border-border bg-card px-3">
          <SymbolView
            name="magnifyingglass"
            size={17}
            tintColorClassName="accent-foreground-muted"
          />
          <AppTextInput
            className="h-[48px] min-h-0 min-w-0 flex-1 border-0 bg-transparent p-0 text-base text-foreground"
            placeholder={gt`Search threads`}
            accessibilityLabel={gt`Search threads`}
            value={primarySidebarSearchQuery}
            onChangeText={setPrimarySidebarSearchQuery}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Choose project`}
          className="size-[48px] items-center justify-center rounded-full border border-border bg-card"
          onPress={() => leave(() => navigation.navigate("NewTaskProject"))}
        >
          <SymbolView name="square.and.pencil" size={20} tintColorClassName="accent-foreground" />
        </Pressable>
      </View>
    </View>
  );
}

export function PhoneWorkspace({ children }: { readonly children: ReactNode }) {
  const gt = useGT();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(Math.round(width * 0.84), 410);
  const [progress] = useState(() => new Animated.Value(0));
  const translateX = useMemo(
    () => Animated.multiply(progress, drawerWidth),
    [progress, drawerWidth],
  );
  const [visible, setVisible] = useState(false);
  const [reading, setReading] = useState(false);
  const close = useCallback(() => {
    Keyboard.dismiss();
    Animated.timing(progress, { toValue: 0, duration: 190, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished) setVisible(false);
      },
    );
  }, [progress]);
  const open = () => {
    Keyboard.dismiss();
    setVisible(true);
    Animated.timing(progress, { toValue: 1, duration: 235, useNativeDriver: true }).start();
  };
  useFocusEffect(
    useCallback(() => {
      if (!visible) return;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        close();
        return true;
      });
      return () => subscription.remove();
    }, [visible, close]),
  );
  const origin = useRef({ x: 0, y: 0 });
  return (
    <PhoneWorkspaceContext value={{ open, reading, setReading, drawerVisible: visible }}>
      <View
        className="flex-1 overflow-hidden bg-drawer"
        onStartShouldSetResponderCapture={(event) => {
          origin.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
          return false;
        }}
        onMoveShouldSetResponderCapture={(event) => {
          const dx = event.nativeEvent.pageX - origin.current.x;
          const dy = event.nativeEvent.pageY - origin.current.y;
          return (
            Math.abs(dx) > Math.abs(dy) * 1.5 &&
            (visible
              ? origin.current.x >= drawerWidth - 16 && dx < -32
              : origin.current.x < 32 && dx > 32)
          );
        }}
        onResponderGrant={() => (visible ? close() : open())}
      >
        <Animated.View
          style={{
            flex: 1,
            transform: [{ translateX }],
            borderTopLeftRadius: visible ? DRAWER_CONTENT_RADIUS : 0,
            borderBottomLeftRadius: visible ? DRAWER_CONTENT_RADIUS : 0,
            overflow: "hidden",
          }}
        >
          <View
            className="flex-1"
            collapsable={false}
            pointerEvents={visible ? "none" : "auto"}
            accessibilityElementsHidden={visible}
            importantForAccessibility={visible ? "no-hide-descendants" : "auto"}
          >
            {children}
          </View>
          {visible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Hide sidebar`}
              onPress={close}
              style={StyleSheet.absoluteFill}
              className="bg-black/10"
            />
          ) : null}
        </Animated.View>
        {visible ? (
          <Animated.View
            className="absolute bottom-0 left-0 top-0 z-10"
            style={{
              width: drawerWidth,
              transform: [{ translateX: Animated.subtract(translateX, drawerWidth) }],
            }}
          >
            <PhoneThreadList width={drawerWidth} close={close} />
          </Animated.View>
        ) : null}
      </View>
    </PhoneWorkspaceContext>
  );
}
