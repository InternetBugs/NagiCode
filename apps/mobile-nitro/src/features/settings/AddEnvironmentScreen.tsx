import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import * as Cause from "effect/Cause";
import { msg } from "gt-i18n";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useNavigation, useRoute } from "nitro-ui-navigation";
import type { StackNavigationProp } from "nitro-ui-navigation";
import { Text, TextInput, View } from "nitro-ui-renderer";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { t3Platform } from "../../platform/native.ts";
import type { SettingsRoutes } from "../../routes.ts";
import { connectPairingUrl, environmentCatalog } from "../../state/environments.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { Icon } from "../../ui/Icon.tsx";
import { NavigationBar } from "../../ui/NavigationBar.tsx";
import { useAtomValue } from "@effect/atom-react";
import { useIsFocused } from "../../lib/screenState.ts";
import { preferencesAtom, savePreferences } from "../../state/preferences.ts";
import { Button } from "../../ui/Button.tsx";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { MenuOverlay } from "../../ui/MenuButton.tsx";
import { SegmentedControl } from "../../ui/SegmentedControl.tsx";
import { cameraPermission, QrScanner, requestCameraPermission } from "../../ui/QrScanner.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { dismissKeyboard, showAlert } from "../../ui/uikit.ts";
import {
  changePairingField,
  emptyPairingDraft,
  needsRelayPath,
  pairingTarget,
  readPairingInput,
  savedRelayServers,
  type PairingDraft,
} from "@t3tools/client-runtime/pairing";

function firstError(cause: Cause.Cause<unknown>): string {
  const error = Cause.squash(cause);
  return error instanceof Error ? error.message : String(error);
}

export function AddEnvironmentScreen() {
  const theme = useTheme();
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<SettingsRoutes>>();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const focused = useIsFocused();
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const preferences = useAtomValue(preferencesAtom);
  const servers = savedRelayServers(catalog.entries.values(), preferences.lastRelayServer);
  const params = useRoute().params as SettingsRoutes["AddEnvironment"];
  const linkedPairingUrl = params?.pairingUrl ?? "";
  const [prefilledFrom, setPrefilledFrom] = useState(linkedPairingUrl);
  const [edited, setEdited] = useState(() => readPairingInput(linkedPairingUrl));
  const draft = edited ?? emptyPairingDraft(servers.defaultServer);
  const relay = draft.mode === "relay";
  const showPath = needsRelayPath(draft);
  const target = pairingTarget(draft);
  const [fieldsKey, setFieldsKey] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const scanLocked = useRef(false);

  const edit = (next: PairingDraft, refill = true) => {
    if (connecting) return;
    setEdited(next);
    setError(null);
    // Nitro inputs are uncontrolled. Only remount when replacing their native text.
    if (refill) setFieldsKey((key) => key + 1);
  };

  if (linkedPairingUrl !== prefilledFrom) {
    setPrefilledFrom(linkedPairingUrl);
    setScanning(false);
    edit(readPairingInput(linkedPairingUrl) ?? emptyPairingDraft(servers.defaultServer));
  }

  const change = (field: "address" | "route" | "code", value: string) => {
    const next = changePairingField(draft, field, value);
    edit(next, next[field] !== value);
  };

  const importPairing = (value: string) => {
    const next = readPairingInput(value, showPath ? draft.address : servers.defaultServer);
    if (!next) {
      setError(mNow(msg("Enter a pairing link, relay path or computer address.")));
      return;
    }
    dismissKeyboard();
    edit(next);
  };

  const paste = async () => {
    let value;
    try {
      value = await t3Platform().pastedText();
    } catch {
      setError(mNow(msg("Could not read the clipboard.")));
      return;
    }
    if (mountedRef.current && navigation.isFocused()) importPairing(value ?? "");
  };

  const scanPress = async () => {
    dismissKeyboard();
    if (cameraPermission() === "granted" || (await requestCameraPermission())) {
      if (!mountedRef.current || !navigation.isFocused()) return;
      scanLocked.current = false;
      setScanning(true);
      return;
    }
    if (cameraPermission() === "undetermined") return;
    const choice = await showAlert(
      mNow(msg("Camera access needed")),
      mNow(msg("Camera access was denied for this app. Open Settings to enable it.")),
      [{ title: mNow(msg("Cancel")), style: "cancel" }, { title: mNow(msg("Open Settings")) }],
    );
    if (choice === 1) t3Platform().openAppSettings();
  };

  const closeScanner = () => {
    scanLocked.current = true;
    setScanning(false);
  };

  const submit = async () => {
    if (!target || connecting) return;
    dismissKeyboard();
    setConnecting(true);
    setError(null);
    const result = await runAtomCommand(appAtomRegistry, connectPairingUrl, target.pairingUrl);
    if (result._tag === "Success" && target.relayServer) {
      void savePreferences({ lastRelayServer: target.relayServer }).catch(() => undefined);
    }
    if (!mountedRef.current) return;
    setConnecting(false);
    if (result._tag !== "Success") {
      setError(firstError(result.cause));
      return;
    }
    if (navigation.isFocused()) navigation.goBack();
  };

  if (scanning) {
    return (
      <View layout={{ flex: 1 }}>
        <NavigationBar itemStyle="standard" />
        <QrScanner
          active={focused}
          layout={{ flex: 1 }}
          onScan={(data) => {
            if (scanLocked.current) return;
            closeScanner();
            importPairing(data);
          }}
        />
        <View layout={{ gap: 16, padding: 24 }} style={{ background: theme.screen }}>
          <Text fontSize={16} color={theme.foreground} textAlign="center" numberOfLines={0}>
            {m(msg("Scan the QR code in Relay or Sharing & access on your computer."))}
          </Text>
          <Button fullWidth label={m(msg("Cancel"))} onPress={closeScanner} />
        </View>
      </View>
    );
  }

  return (
    <View layout={{ flex: 1 }}>
      <NavigationBar itemStyle="standard" />
      <ScrollPage
        gap={20}
        paddingTop={8}
        paddingBottom={24}
        paddingHorizontal={16}
        background={theme.screen}
      >
        <View key="actions" layout={{ flexDirection: "row", gap: 12 }}>
          <View layout={{ flex: 1 }}>
            <Button
              fullWidth
              icon="doc.on.clipboard"
              label={m(msg("Paste link"))}
              disabled={connecting}
              onPress={() => void paste()}
            />
          </View>
          <View layout={{ flex: 1 }}>
            <Button
              fullWidth
              icon="qrcode.viewfinder"
              label={m(msg("Scan QR code"))}
              disabled={connecting}
              onPress={() => void scanPress()}
            />
          </View>
        </View>
        {!draft.review ? (
          <SegmentedControl
            key="mode"
            options={[
              { value: "relay", label: m(msg("Relay")) },
              { value: "direct", label: m(msg("Direct")) },
            ]}
            selected={draft.mode}
            onSelect={(mode) => {
              if (draft.mode !== mode) edit(emptyPairingDraft(servers.defaultServer, mode));
            }}
          />
        ) : null}
        <View key="form" layout={{ gap: 8 }}>
          <GroupedSection
            title={draft.review ? m(msg("Confirm connection")) : undefined}
            footer={
              !draft.review && showPath && !error
                ? m(msg("Paste the full relay path or enter just the rt- ID."))
                : undefined
            }
          >
            <PairingInputRow
              key={`address:${fieldsKey}:${servers.defaultServer ?? ""}`}
              label={relay ? m(msg("Relay server")) : m(msg("Address"))}
              placeholder={relay ? "relay.example.com" : "192.168.1.100:3773"}
              value={draft.address}
              review={draft.review || connecting}
              onChange={(value) => change("address", value)}
            >
              {relay && !draft.review && servers.choices.length > 0 ? (
                <View
                  layout={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="chevron.down" color={theme.primaryText} size={17} />
                  <MenuOverlay
                    accessibilityTitle={m(msg("Saved relay servers"))}
                    items={servers.choices.map((server) => ({
                      id: server,
                      title: server,
                      group: "relay",
                      on: server === draft.address,
                    }))}
                    onSelect={(address) => edit({ ...draft, address, code: "" })}
                  />
                </View>
              ) : null}
            </PairingInputRow>
            {showPath ? (
              <PairingInputRow
                key={`route:${fieldsKey}`}
                label={m(msg("Relay path"))}
                prefix="/r/"
                placeholder="rt-…"
                value={draft.route}
                review={draft.review || connecting}
                onChange={(value) => change("route", value)}
              />
            ) : null}
            <PairingInputRow
              key={`code:${fieldsKey}`}
              label={m(msg({ context: "pairing code field" })`Code`)}
              placeholder={m(msg("Pairing code"))}
              value={draft.review || connecting ? "••••••" : draft.code}
              review={draft.review || connecting}
              onChange={(value) => change("code", value)}
            />
          </GroupedSection>
          {error ? (
            <Text
              fontSize={14}
              lineHeight={20}
              color={theme.danger}
              numberOfLines={0}
              layout={{ paddingLeft: 16, paddingRight: 16 }}
            >
              {error}
            </Text>
          ) : null}
        </View>
        <Button
          key="connect"
          fullWidth
          tone="primary"
          label={
            connecting ? m(msg({ context: "connection status" })`Connecting`) : m(msg("Connect"))
          }
          disabled={connecting || !target}
          onPress={() => void submit()}
        />
        {draft.review ? (
          <Button
            key="edit"
            fullWidth
            tone="text"
            label={m(msg("Edit"))}
            disabled={connecting}
            onPress={() => edit({ ...draft, review: false })}
          />
        ) : null}
      </ScrollPage>
    </View>
  );
}

function PairingInputRow(props: {
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly review: boolean;
  readonly prefix?: string;
  readonly children?: ReactNode;
  readonly onChange: (value: string) => void;
}) {
  const theme = useTheme();
  return (
    <View
      layout={{
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingLeft: 16,
        paddingRight: 16,
      }}
    >
      <Text
        fontSize={16}
        color={theme.secondary}
        numberOfLines={0}
        layout={{ width: 80, paddingTop: 8, paddingBottom: 8 }}
      >
        {props.label}
      </Text>
      {props.review ? (
        <Text
          fontSize={16}
          color={theme.foreground}
          numberOfLines={0}
          layout={{ flex: 1, paddingTop: 12, paddingBottom: 12 }}
        >
          {props.prefix ? props.prefix + props.value : props.value}
        </Text>
      ) : (
        <View layout={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
          {props.prefix ? (
            <Text fontSize={16} color={theme.secondary}>
              {props.prefix}
            </Text>
          ) : null}
          <TextInput
            defaultValue={props.value}
            placeholder={props.placeholder}
            onTextChanged={(change) => props.onChange(change.text)}
            layout={{ flex: 1, height: 52 }}
          />
          {props.children}
        </View>
      )}
    </View>
  );
}
