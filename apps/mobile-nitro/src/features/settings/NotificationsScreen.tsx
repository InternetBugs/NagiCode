import { msg } from "gt-i18n";
import { useEffect, useState } from "react";
import { Platform } from "nitro-ui-core";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { onAppStateChange } from "../../platform/deviceSignals.ts";
import { t3Platform } from "../../platform/native.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { showAlert } from "../../ui/uikit.ts";
import { ActionRow, SettingsPage, ToggleRow } from "./controls.tsx";

type NotificationPermission = "granted" | "denied" | "undetermined";

function toPermission(value: string): NotificationPermission {
  return value === "granted" || value === "denied" ? value : "undetermined";
}

async function alertOpenSettings(title: string, message: string): Promise<void> {
  const buttons = [
    { title: mNow(msg("Cancel")), style: "cancel" as const },
    { title: mNow(msg("Open Settings")) },
  ];
  if ((await showAlert(title, message, buttons)) === 1) t3Platform().openAppSettings();
}

function isAndroidLiveUpdateSettingsSupported(): boolean {
  if (Platform.OS !== "android") return false;
  try {
    const version = t3Platform().getAppBuild().systemVersion;
    const major = Number.parseInt(version.split(".")[0] ?? "", 10);
    return Number.isFinite(major) && major >= 36;
  } catch {
    return false;
  }
}

export function NotificationsScreen() {
  const m = useMessages();
  const [permission, setPermission] = useState<NotificationPermission | "checking">("checking");
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    let current = true;
    const read = async () => {
      const next = await t3Platform()
        .getNotificationPermission()
        .catch(() => "undetermined");
      if (current) setPermission(toPermission(next));
    };
    void read();
    const stop = onAppStateChange((state) => {
      if (state === "active") void read();
    });
    return () => {
      current = false;
      stop();
    };
  }, []);

  const enableNotifications = async () => {
    if (permission === "denied") {
      await alertOpenSettings(
        mNow(msg("Notifications disabled")),
        mNow(msg("Notifications were denied for this app. Open Settings to enable them.")),
      );
      return;
    }
    setRequesting(true);
    const next = await t3Platform()
      .requestNotificationPermission()
      .then(toPermission)
      .catch(() => null);
    setRequesting(false);
    if (next === null) {
      void showAlert(
        mNow(msg("Notifications unavailable")),
        mNow(msg("Could not request notification permission.")),
      );
      return;
    }
    setPermission(next);
    if (next === "denied") {
      void showAlert(
        mNow(msg("Notifications disabled")),
        mNow(msg("Notifications were not enabled.")),
      );
    }
  };

  const onNotificationsChange = (value: boolean) => {
    if (value) {
      void enableNotifications();
      return;
    }
    void alertOpenSettings(
      mNow(msg("Disable notifications")),
      mNow(msg`Open system Settings to disable notifications for ${{ product: "NagiCode" }}.`),
    );
  };

  return (
    <SettingsPage>
      <GroupedSection>
        <ToggleRow
          title={m(msg("Device Notifications"))}
          value={permission === "checking" ? null : permission === "granted"}
          disabled={requesting}
          onChange={onNotificationsChange}
        />
        {isAndroidLiveUpdateSettingsSupported() ? (
          <ActionRow
            icon="bolt.circle"
            title={m(msg("Live Update Settings"))}
            onPress={() => {
              if (!t3Platform().openAndroidLiveUpdateSettings()) {
                void showAlert(
                  mNow(msg("Couldn't open Settings")),
                  mNow(
                    msg`Open Android Settings, select ${{ product: "NagiCode" }}, then enable Live Updates in Notifications.`,
                  ),
                );
              }
            }}
          />
        ) : null}
      </GroupedSection>
    </SettingsPage>
  );
}
