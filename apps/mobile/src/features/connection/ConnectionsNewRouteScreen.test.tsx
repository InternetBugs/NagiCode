import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";

const { Children, harness } = vi.hoisted(() => ({
  Children: ({ children }: { children?: ReactNode }) => <>{children}</>,
  harness: {
    connectPress: vi.fn(),
    clipboard: vi.fn<() => Promise<string>>(),
    savePreferences: vi.fn(),
    isFocused: true,
    navigation: {
      canGoBack: () => true,
      goBack: vi.fn(),
      dispatch: vi.fn(),
      isFocused: () => harness.isFocused,
    },
    leaveSettingsPage: vi.fn(),
    haptics: vi.fn(async () => {}),
  },
}));

vi.mock("react-native", () => ({
  Keyboard: { dismiss: vi.fn() },
  View: Children,
  Pressable: Children,
  Linking: { openSettings: vi.fn() },
  StyleSheet: { absoluteFill: {} },
}));
vi.mock("expo-clipboard", () => ({ getStringAsync: harness.clipboard }));
vi.mock("../../connection/catalog", () => ({
  environmentCatalog: { catalogValueAtom: "catalog" },
}));
vi.mock("../../state/preferences", () => ({
  mobilePreferencesAtom: "preferences",
  saveMobilePreferences: {},
}));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => harness.savePreferences }));
vi.mock("../../components/ui/SegmentedControl", () => ({ SegmentedControl: () => null }));
vi.mock("../../components/ui/Menu", () => ({ Menu: Children }));
vi.mock("../../components/ui/Button", () => ({
  Button: ({
    label,
    onPress,
    disabled,
  }: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("@react-navigation/native", () => ({
  StackActions: { replace: vi.fn() },
  useIsFocused: () => harness.isFocused,
  useNavigation: () => harness.navigation,
  useRoute: () => ({ name: "ConnectionsNew" }),
}));
vi.mock("@effect/atom-react", () => ({
  useAtomValue: (atom: unknown) =>
    atom === "catalog"
      ? { entries: new Map() }
      : atom === "preferences"
        ? { _tag: "Initial" }
        : null,
}));
vi.mock("expo-camera", () => ({
  CameraView: () => null,
  useCameraPermissions: () => [null, vi.fn()],
}));
vi.mock("expo-haptics", () => ({
  notificationAsync: harness.haptics,
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));
vi.mock("../../components/ui/ListRow", () => ({ ListRow: () => null }));
vi.mock("../../components/ui/Dialog", () => ({ alert: vi.fn() }));
vi.mock("../../components/ui/ScreenScrollView", () => ({ ScreenScrollView: Children }));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  AppTextInput: ({
    accessibilityLabel,
    value,
    onChangeText,
  }: {
    accessibilityLabel: string;
    value: string;
    onChangeText: (value: string) => void;
  }) => (
    <input
      aria-label={accessibilityLabel}
      value={value}
      onChange={(event) => onChangeText(event.currentTarget.value)}
    />
  ),
}));
vi.mock("../../components/ui/AppSymbol", () => ({ SymbolView: () => null }));
vi.mock("../settings/components/SettingsScreen", () => ({ SettingsScreen: Children }));
vi.mock("../settings/settings-navigation", () => ({
  leaveSettingsPage: harness.leaveSettingsPage,
  openSettings: vi.fn(),
}));
vi.mock("../layout/workspace/workspace-selection-store", () => ({
  workspaceHasColumns: () => false,
}));
vi.mock("./devAutoConnect", () => ({
  autoConnectReport: () => ({ connecting: false, error: null }),
  devAutoConnectAttemptAtom: {},
  pairingLinksAllowed: () => __DEV__,
}));
vi.mock("../../state/use-remote-environment-registry", () => ({
  pairEnvironment: harness.connectPress,
}));

import { ConnectionsNewRouteScreen } from "./ConnectionsNewRouteScreen";

it("splits a pasted pairing link and preserves the code during address edits", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("__DEV__", false);
  const container = document.createElement("div");
  const root = createRoot(container);

  try {
    act(() => root.render(<ConnectionsNewRouteScreen route={{ params: undefined }} />));
    const field = (label: string) =>
      container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    const enter = (input: HTMLInputElement, value: string) => {
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          value,
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };

    enter(field("Code"), "manual-code");
    enter(field("Relay server"), "  http://100.82.53.91:3773/pair#token=test-pairing-code\n");
    expect(container.textContent).toContain("http://100.82.53.91:3773");
    expect(container.textContent).not.toContain("test-pairing-code");
    act(() =>
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Edit")!
        .click(),
    );
    const address = field("Address");
    const code = field("Code");
    expect(address.value).toBe("http://100.82.53.91:3773");
    expect(code.value).toBe("test-pairing-code");

    enter(code, "replacement-code");
    for (const value of ["", "100.82.53.92:3773", "http://100.82.53.92:3773/"]) {
      enter(address, value);
      expect(address.value).toBe(value);
      expect(code.value).toBe("replacement-code");
    }
  } finally {
    act(() => root.unmount());
  }
});

it("waits for confirmation and remembers only the relay origin after successful pairing", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("__DEV__", false);
  const container = document.createElement("div");
  const root = createRoot(container);
  const click = (label: string) =>
    act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === label)!
        .click();
    });
  harness.clipboard.mockResolvedValueOnce(
    "https://relay.example.com/r/rt-abcd/pair#token=private-code",
  );
  harness.connectPress
    .mockResolvedValueOnce({ ok: false, error: "Offline" })
    .mockResolvedValueOnce({ ok: true, error: null });
  try {
    act(() => root.render(<ConnectionsNewRouteScreen route={{ params: undefined }} />));
    await click("Paste link");
    expect(container.textContent).toContain("/r/rt-abcd");
    expect(container.textContent).not.toContain("private-code");
    expect(harness.connectPress).not.toHaveBeenCalled();
    await click("Connect");
    expect(harness.connectPress).toHaveBeenCalledWith(
      "https://relay.example.com/r/rt-abcd#token=private-code",
      undefined,
    );
    expect(harness.savePreferences).not.toHaveBeenCalled();
    await click("Connect");
    expect(harness.savePreferences).toHaveBeenCalledExactlyOnceWith({
      lastRelayServer: "https://relay.example.com",
    });
  } finally {
    act(() => root.unmount());
  }
});
