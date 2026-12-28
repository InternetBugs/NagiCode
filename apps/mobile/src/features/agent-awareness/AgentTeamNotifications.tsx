import {
  type AgentTeamNotification,
  startAgentTeamNotifications,
  teamNotificationTitles,
} from "@t3tools/client-runtime/state/agent-team-notifications";
import * as Notifications from "expo-notifications";
import { useGT, useMessages } from "gt-react-native";
import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Toast } from "../../components/ui/Toast";
import { m } from "../../i18n/messages";
import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { environmentShell } from "../../state/shell";
import { environmentThreadShells } from "../../state/threads";

function threadPath(environmentId: string, threadId: string) {
  return `/threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`;
}

export function AgentTeamNotifications({ navigate }: { navigate: (href: string) => void }) {
  const gt = useGT();
  const messages = useMessages();
  const insets = useSafeAreaInsets();
  const [notice, setNotice] = useState<AgentTeamNotification | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- routes live team events and native notification taps across screens
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: AgentTeamNotification | null = null;
    const present = (event: AgentTeamNotification) => {
      pending = null;
      clearTimeout(timer);
      setNotice(event);
      timer = setTimeout(() => setNotice(null), 6000);
    };
    const deliver = async (event: AgentTeamNotification) => {
      const permission = await Notifications.getPermissionsAsync().catch(() => null);
      if (disposed || pending !== event || !permission?.granted || !watcher.isCurrent(event))
        return;
      if (AppState.currentState === "active") return present(event);
      const { thread, kind } = event;
      pending = null;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: m(teamNotificationTitles[kind]),
          body: thread.title,
          data: { type: "agent-team", environmentId: thread.environmentId, threadId: thread.id },
        },
        trigger: null,
      }).catch(() => {
        if (disposed || pending || !watcher.isCurrent(event)) return;
        if (AppState.currentState === "active") present(event);
        else pending = event;
      });
    };
    const watcher = startAgentTeamNotifications({
      registry: appAtomRegistry,
      shells: environmentThreadShells,
      agentTeam: serverEnvironment.agentTeam,
      statusAtom: environmentShell.statusAtom,
      notify: (event) => {
        if (AppState.currentState === "active") return present(event);
        pending = event;
        void deliver(event);
      },
    });
    const foreground = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !pending) return;
      if (watcher.isCurrent(pending)) present(pending);
      pending = null;
    });
    let opened: string | undefined;
    const open = ({ notification }: Notifications.NotificationResponse) => {
      const { identifier, content } = notification.request;
      const { type, environmentId, threadId } = content.data ?? {};
      if (
        identifier === opened ||
        type !== "agent-team" ||
        typeof environmentId !== "string" ||
        !environmentId ||
        typeof threadId !== "string" ||
        !threadId
      )
        return;
      opened = identifier;
      Notifications.clearLastNotificationResponse();
      navigate(threadPath(environmentId, threadId));
    };
    const responses = Notifications.addNotificationResponseReceivedListener(open);
    const initial = Notifications.getLastNotificationResponse();
    if (initial) open(initial);
    return () => {
      disposed = true;
      watcher.stop();
      foreground.remove();
      responses.remove();
      clearTimeout(timer);
    };
  }, [navigate]);

  if (!notice) return null;
  const { thread, kind } = notice;
  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-3 z-[100] mx-auto max-w-xl"
      style={{ top: insets.top + 8 }}
    >
      <Toast
        message={messages(teamNotificationTitles[kind])}
        description={thread.title}
        singleLine
        tone={kind === "completed" ? "success" : "warning"}
        action={{
          label: gt`Open thread`,
          onPress: () => {
            setNotice(null);
            navigate(threadPath(thread.environmentId, thread.id));
          },
        }}
        onDismiss={() => setNotice(null)}
      />
    </View>
  );
}
