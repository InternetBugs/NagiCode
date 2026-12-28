import {
  type AgentTeamNotification,
  startAgentTeamNotifications,
  teamNotificationTitles,
} from "@t3tools/client-runtime/state/agent-team-notifications";
import { msg } from "gt-i18n";

import { m } from "../../i18n/messages.ts";
import { openAppLink } from "../../navigation/rootNavigation.ts";
import { currentAppState, onAppStateChange } from "../../platform/deviceSignals.ts";
import { environmentShell } from "../../state/environments.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment } from "../../state/server.ts";
import { environmentThreadShells } from "../../state/threads.ts";
import { showToast } from "../../ui/uikit.ts";

export function installAgentTeamNotifications() {
  let pending: AgentTeamNotification | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dismiss: (() => void) | undefined;
  const present = ({ thread, kind }: AgentTeamNotification) => {
    pending = undefined;
    clearTimeout(timer);
    dismiss = showToast({
      message: `${m(teamNotificationTitles[kind])}\n${thread.title}`,
      actionTitle: m(msg("Open thread")),
      onAction: () =>
        openAppLink({ kind: "thread", environmentId: thread.environmentId, threadId: thread.id }),
      onDismiss: () => clearTimeout(timer),
    });
    timer = setTimeout(dismiss, 6000);
  };
  const watcher = startAgentTeamNotifications({
    registry: appAtomRegistry,
    shells: environmentThreadShells,
    agentTeam: serverEnvironment.agentTeam,
    statusAtom: environmentShell.statusAtom,
    notify: (event) => {
      if (currentAppState() === "active") present(event);
      else pending = event;
    },
  });
  const stopForeground = onAppStateChange((state) => {
    if (state !== "active" || !pending) return;
    if (watcher.isCurrent(pending)) present(pending);
    pending = undefined;
  });
  return () => {
    watcher.stop();
    stopForeground();
    clearTimeout(timer);
    dismiss?.();
  };
}
