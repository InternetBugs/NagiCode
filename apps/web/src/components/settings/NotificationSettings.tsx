import type { NotificationSound } from "@t3tools/contracts";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { useGT, useMessages } from "gt-react";
import { PlayIcon } from "lucide-react";
import { useState } from "react";

import {
  hasDesktopNotifications,
  hasNotificationSound,
  NOTIFICATION_MODE_LABELS,
  NOTIFICATION_SOUND_LABELS,
  previewNotificationSound,
  unlockNotificationAudio,
} from "../../threadNotifications";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

function isNotificationSound(value: string | null): value is NotificationSound {
  return value !== null && value in NOTIFICATION_SOUND_LABELS;
}

export function NotificationSettings() {
  const searchableSetting = useSearchableSetting();
  const gt = useGT();
  const m = useMessages();
  const mode = useScopedSettings((settings) => settings.notificationMode);
  const sound = useScopedSettings((settings) => settings.notificationSound);
  const updateSettings = useUpdateScopedSettings();
  const [permissionMessage, setPermissionMessage] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);

  return (
    <>
      <SettingsRow
        {...searchableSetting("thread-notifications")}
        description={
          permissionMessage ??
          gt`System alerts when a thread finishes, fails, or needs input or approval. Applies to this device while NagiCode is open.`
        }
        control={
          <Select
            value={mode}
            disabled={requesting}
            onValueChange={async (value) => {
              if (
                value !== "off" &&
                value !== "notifications" &&
                value !== "sound" &&
                value !== "notifications-and-sound"
              )
                return;
              setPermissionMessage(null);
              if (hasNotificationSound(value)) unlockNotificationAudio(sound);
              if (hasDesktopNotifications(value)) {
                if (typeof Notification === "undefined" || !window.isSecureContext) {
                  setPermissionMessage(
                    gt`Notifications need a supported browser over HTTPS, or the desktop app. Sound only is still available.`,
                  );
                  return;
                }
                setRequesting(true);
                const permission = await settlePromise(() => Notification.requestPermission());
                setRequesting(false);
                if (permission._tag === "Failure") {
                  setPermissionMessage(
                    gt`Notifications are unavailable in this browser. Sound only is still available.`,
                  );
                  return;
                }
                if (permission.value !== "granted") {
                  setPermissionMessage(
                    gt`Allow notifications in your browser or system settings, then choose this option again. Sound only is still available.`,
                  );
                  return;
                }
              }
              updateSettings({ notificationMode: value });
            }}
          >
            <SelectTrigger
              size="sm"
              className="w-full sm:w-56"
              aria-label={gt`Thread notifications`}
            >
              <SelectValue>{m(NOTIFICATION_MODE_LABELS[mode])}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {Object.entries(NOTIFICATION_MODE_LABELS).map(([value, label]) => (
                <SelectItem key={value} hideIndicator value={value}>
                  {m(label)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      <SettingsRow
        {...searchableSetting("notification-sound")}
        description={gt`Sound played when a thread finishes or needs input. Preview plays the completion sound.`}
        control={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Select
              value={sound}
              onValueChange={(value) => {
                if (!isNotificationSound(value)) return;
                if (hasNotificationSound(mode)) unlockNotificationAudio(value);
                updateSettings({ notificationSound: value });
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-full sm:w-44"
                aria-label={gt`Notification sound`}
              >
                <SelectValue>{m(NOTIFICATION_SOUND_LABELS[sound])}</SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {Object.entries(NOTIFICATION_SOUND_LABELS).map(([value, label]) => (
                  <SelectItem key={value} hideIndicator value={value}>
                    {m(label)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Button
              size="sm"
              variant="outline"
              aria-label={gt`Preview notification sound`}
              onClick={() => void previewNotificationSound(sound)}
            >
              <PlayIcon />
              {gt({ context: "verb, plays the selected sound" })`Preview`}
            </Button>
          </div>
        }
      />
    </>
  );
}
