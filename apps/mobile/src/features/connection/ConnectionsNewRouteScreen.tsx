import { useGT } from "gt-react-native";
import * as Dialog from "../../components/ui/Dialog";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import {
  StackActions,
  useIsFocused,
  useNavigation,
  type StaticScreenProps,
} from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Keyboard, Linking, Modal, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cn } from "../../lib/cn";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { AppText as Text, AppTextInput, type AppTextInputProps } from "../../components/ui/AppText";
import { QrScannerView } from "../../components/QrScannerView";
import {
  changePairingField,
  emptyPairingDraft,
  needsRelayPath,
  pairingTarget,
  readPairingInput,
  savedRelayServers,
  type PairingDraft,
} from "@t3tools/client-runtime/pairing";
import { pairEnvironment } from "../../state/use-remote-environment-registry";
import { SymbolView } from "../../components/ui/AppSymbol";
import {
  autoConnectReport,
  devAutoConnectAttemptAtom,
  pairingLinksAllowed,
} from "./devAutoConnect";
import { linkedEnvironmentPrefillAtom } from "./linkedEnvironmentPrefill";
import { leaveSettingsPage } from "../settings/settings-navigation";
import { workspaceHasColumns } from "../layout/workspace/workspace-selection-store";
import { AsyncResult } from "effect/reactivity";
import * as Clipboard from "expo-clipboard";
import { Button } from "../../components/ui/Button";
import { Menu } from "../../components/ui/Menu";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { environmentCatalog } from "../../connection/catalog";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";

type ConnectionsNewRouteParams = {
  readonly pairingUrl?: string;
  readonly autoConnect?: string;
  readonly routeFor?: EnvironmentId;
  /** A linked machine this app chose to pair with; its details come from app state, never the link. */
  readonly linked?: string;
};

export function ConnectionsNewRouteScreen({
  route,
}: StaticScreenProps<ConnectionsNewRouteParams | undefined>) {
  const params = route.params ?? {};
  // Store builds ignore the prefill so a link can never supply an attacker-chosen host and token.
  const routePairingUrl = pairingLinksAllowed() ? (params.pairingUrl?.trim() ?? "") : "";
  const known = useAtomValue(linkedEnvironmentPrefillAtom);
  const linked = known !== null && known.environmentId === params.linked ? known : null;
  // A new prefill link replaces whatever the form held.
  return (
    <PairingForm
      key={`${routePairingUrl}:${linked?.environmentId ?? ""}`}
      routePairingUrl={routePairingUrl}
      routeFor={params.routeFor ?? linked?.environmentId}
      linked={linked}
    />
  );
}

type PairingFormProps = {
  readonly routePairingUrl: string;
  readonly routeFor: EnvironmentId | undefined;
  readonly linked: { readonly label: string; readonly host: string | null } | null;
};

function PairingForm({ routePairingUrl, routeFor, linked }: PairingFormProps) {
  const gt = useGT();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const preferences = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences, { reportFailure: false });
  const servers = savedRelayServers(
    catalog.entries.values(),
    AsyncResult.isSuccess(preferences) ? preferences.value.lastRelayServer : undefined,
  );
  const [edited, setEdited] = useState<PairingDraft | null>(() => {
    if (!linked) return readPairingInput(routePairingUrl);
    const address = linked.host ?? "";
    return readPairingInput(address) ?? { ...emptyPairingDraft("", "direct"), address };
  });
  const draft = edited ?? emptyPairingDraft(servers.defaultServer);
  const relay = draft.mode === "relay";
  const showPath = needsRelayPath(draft);
  const target = pairingTarget(draft);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [ownAttempt, setOwnAttempt] = useState(false);
  const autoConnect = autoConnectReport(
    useAtomValue(devAutoConnectAttemptAtom),
    routePairingUrl,
    ownAttempt,
  );
  const connecting = isSubmitting || autoConnect.connecting;
  const error = submitError ?? autoConnect.error;
  const [permission, requestPermission] = useCameraPermissions();
  const screenFocused = useIsFocused();
  const [scanning, setScanning] = useState(false);
  const scanLocked = useRef(false);
  const mountedRef = useRef(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a pairing that settles after unmount must not navigate
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const edit = (next: PairingDraft) => {
    setEdited(next);
    setSubmitError(null);
    setOwnAttempt(true);
  };

  const importPairing = (value: string) => {
    const next = readPairingInput(value, showPath ? draft.address : servers.defaultServer);
    if (!next) {
      setSubmitError(gt`Enter a pairing link, relay path or computer address.`);
      return;
    }
    Keyboard.dismiss();
    edit(next);
  };

  const paste = async () => {
    let value;
    try {
      value = await Clipboard.getStringAsync();
    } catch {
      setSubmitError(gt`Could not read the clipboard.`);
      return;
    }
    if (mountedRef.current && navigation.isFocused()) importPairing(value);
  };

  const scan = async () => {
    Keyboard.dismiss();
    const result = permission?.granted ? permission : await requestPermission();
    if (!mountedRef.current || !navigation.isFocused()) return;
    if (result.granted) {
      scanLocked.current = false;
      setScanning(true);
    } else if (!result.canAskAgain) {
      Dialog.alert(
        gt`Camera access needed`,
        gt`Camera access was denied for this app. Open Settings to enable it.`,
        [
          { text: gt`Cancel`, style: "cancel" },
          { text: gt`Open Settings`, onPress: () => void Linking.openSettings() },
        ],
      );
    }
  };

  const closeScanner = () => {
    scanLocked.current = true;
    setScanning(false);
  };

  const submit = async () => {
    if (!target || connecting) return;
    Keyboard.dismiss();
    setOwnAttempt(true);
    setIsSubmitting(true);
    setSubmitError(null);
    const outcome = await pairEnvironment(target.pairingUrl, routeFor);
    if (outcome.ok && target.relayServer) {
      void savePreferences({ lastRelayServer: target.relayServer });
    }
    if (!mountedRef.current) return;
    setIsSubmitting(false);
    setSubmitError(outcome.error);
    if (!navigation.isFocused()) return;
    void Haptics.notificationAsync(
      outcome.ok
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    );
    if (!outcome.ok) return;
    if (!navigation.canGoBack()) navigation.dispatch(StackActions.replace("Home"));
    else leaveSettingsPage(navigation, workspaceHasColumns(), "SettingsEnvironments");
  };

  const addressLabel = relay ? gt`Relay server` : gt`Address`;
  const codeLabel = gt({ context: "pairing code field" })`Code`;
  const note = linked
    ? gt`Create a pairing code on ${{ environment: linked.label }}, in its Settings → Sharing & access or with \`t3 auth pairing create\`, and enter it here.`
    : showPath
      ? gt`Paste the full relay path or enter just the rt- ID.`
      : null;

  return (
    <SettingsScreen
      title={linked ? gt`Connect to ${{ environment: linked.label }}` : gt`Add environment`}
    >
      <ScrollView
        nestedScrollEnabled
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 18) + 18,
        }}
      >
        <View className="gap-5" pointerEvents={connecting ? "none" : "auto"}>
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button
                fullWidth
                icon={{ ios: "doc.on.clipboard", android: "content_paste" }}
                label={gt`Paste link`}
                onPress={() => void paste()}
                disabled={connecting}
              />
            </View>
            <View className="flex-1">
              <Button
                fullWidth
                icon="qrcode.viewfinder"
                label={gt`Scan QR code`}
                onPress={() => void scan()}
                disabled={connecting}
              />
            </View>
          </View>
          {draft.review ? (
            <Text className="px-4 font-t3-medium text-base text-foreground">{gt`Confirm connection`}</Text>
          ) : (
            <SegmentedControl
              options={[
                { value: "relay", label: gt`Relay` },
                { value: "direct", label: gt`Direct` },
              ]}
              selected={draft.mode}
              onSelect={(mode) => {
                if (mode !== draft.mode) edit(emptyPairingDraft(servers.defaultServer, mode));
              }}
            />
          )}
          <View className="gap-2">
            <View
              className={cn(
                "overflow-hidden rounded-[24px] border-continuous border bg-grouped-card",
                error ? "border-danger-foreground" : "border-transparent",
              )}
            >
              <PairingInputRow
                label={addressLabel}
                review={draft.review}
                keyboardType="url"
                placeholder={relay ? "relay.example.com" : "192.168.1.100:3773"}
                value={draft.address}
                onChangeText={(value) => edit(changePairingField(draft, "address", value))}
                trailing={
                  !draft.review && relay && servers.choices.length > 0 ? (
                    <Menu
                      accessibilityLabel={gt`Saved relay servers`}
                      actions={servers.choices.map((server) => ({ id: server, title: server }))}
                      onPressAction={({ nativeEvent }) =>
                        edit({ ...draft, address: nativeEvent.event, code: "" })
                      }
                    >
                      <View className="size-11 items-center justify-center">
                        <SymbolView
                          name="chevron.down"
                          size={17}
                          tintColorClassName="accent-primary-text"
                        />
                      </View>
                    </Menu>
                  ) : null
                }
              />
              {showPath ? (
                <>
                  <View className="ml-4 border-t border-border-subtle" />
                  <PairingInputRow
                    label={gt`Relay path`}
                    review={draft.review}
                    prefix="/r/"
                    keyboardType="url"
                    placeholder="rt-…"
                    value={draft.route}
                    onChangeText={(value) => edit(changePairingField(draft, "route", value))}
                  />
                </>
              ) : null}
              <View className="ml-4 border-t border-border-subtle" />
              <PairingInputRow
                label={codeLabel}
                review={draft.review}
                placeholder={gt`Pairing code`}
                value={draft.review ? "••••••" : draft.code}
                returnKeyType="go"
                onChangeText={(value) => edit({ ...draft, code: value })}
                onSubmitEditing={() => void submit()}
              />
            </View>
            {error || (!draft.review && note) ? (
              <Text
                accessibilityLiveRegion="polite"
                className={cn(
                  "px-4 text-sm leading-normal",
                  error ? "text-danger-foreground" : "text-foreground-muted",
                )}
              >
                {error ?? note}
              </Text>
            ) : null}
          </View>
          <Button
            fullWidth
            tone="primary"
            label={gt`Connect`}
            disabled={!target}
            loading={connecting}
            onPress={() => void submit()}
          />
          {draft.review ? (
            <Button
              fullWidth
              tone="text"
              label={gt`Edit`}
              onPress={() => edit({ ...draft, review: false })}
            />
          ) : null}
        </View>
      </ScrollView>
      {scanning && screenFocused ? (
        <Modal visible presentationStyle="fullScreen" onRequestClose={closeScanner}>
          <View className="flex-1 items-center justify-center bg-black px-6">
            <QrScannerView
              active
              style={StyleSheet.absoluteFill}
              onScan={({ data }) => {
                if (scanLocked.current) return;
                closeScanner();
                importPairing(data);
              }}
            />
            <View className="aspect-square w-3/4 max-w-[280px] rounded-[28px] border-[3px] border-white" />
            <View className="mt-6 gap-4 rounded-[24px] bg-black/70 p-4">
              <Text className="text-center text-base text-white">{gt`Scan the QR code in Relay or Sharing & access on your computer.`}</Text>
              <Button fullWidth label={gt`Cancel`} onPress={closeScanner} />
            </View>
          </View>
        </Modal>
      ) : null}
    </SettingsScreen>
  );
}

function PairingInputRow({
  label,
  review,
  prefix,
  trailing,
  ...inputProps
}: Omit<AppTextInputProps, "accessibilityLabel" | "className"> & {
  readonly label: string;
  readonly review: boolean;
  readonly prefix?: string;
  readonly trailing?: ReactNode;
}) {
  return (
    <View collapsable={false} className="min-h-[52px] flex-row items-center gap-3 px-4">
      <Text
        accessibilityElementsHidden={!review}
        importantForAccessibility={review ? "auto" : "no-hide-descendants"}
        className="w-20 py-2 text-base leading-[23px] text-foreground-muted"
      >
        {label}
      </Text>
      {review ? (
        <Text selectable className="flex-1 py-3 text-base text-foreground">
          {prefix}
          {inputProps.value}
        </Text>
      ) : (
        <View className="flex-1 flex-row items-center">
          {prefix ? <Text className="text-base text-foreground-muted">{prefix}</Text> : null}
          <AppTextInput
            {...inputProps}
            accessibilityLabel={label}
            autoCapitalize="none"
            autoCorrect={false}
            lineBreakModeIOS="middle"
            textAlignVertical="center"
            className="min-h-[52px] flex-1 self-stretch rounded-none border-0 bg-transparent p-0 text-base leading-[23px]"
          />
          {trailing}
        </View>
      )}
    </View>
  );
}
