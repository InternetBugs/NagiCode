import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { AuthFilesystemReadScope, AuthOrchestrationReadScope } from "@t3tools/contracts";
import { T3UIKit } from "app-t3uikit";
import { Atom } from "effect/reactivity";
import { type StackNavigationProp, useNavigation } from "nitro-ui-navigation";
import type { DetailRoutes } from "../../routes.ts";
import { environmentPresentations } from "../../state/environments.ts";
import { useThreadInspectorPreviewOpener } from "./threadInspectorContext.ts";
import { openThreadPullRequest } from "./git/threadGit.ts";
import type { OpenChild } from "./AgentTeamTasks.tsx";
import { renderRoot, Text, View, ViewController } from "nitro-ui-renderer";

import { useMessages } from "../../i18n/messages.ts";
import monoFont from "../../assets/fonts/MesloLGS-NF-Regular.ttf";
import { reviewEnvironment } from "../../state/review.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { openUrl, randomUUID } from "../../platform/native.ts";
import { vcsEnvironment, vcsActionManager } from "../../state/vcs.ts";
import { serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import {
  AgentTeamPanel,
  agentTeamTitle,
  type TeamTarget,
  type TeamUI,
  useAgentTeam,
} from "./AgentTeamPanel.tsx";
import { Portrait } from "./CompanionTeamPanel.tsx";
import { RequestField } from "./RequestCards.tsx";

const ui: TeamUI = {
  Avatar: ({ environmentId, author, status }) => (
    <Portrait
      id={author.id}
      name={author.name}
      environmentId={environmentId}
      status={status}
      avatar
      avatarSize={24}
    />
  ),
  Page: ({ children }) => (
    <ScrollPage paddingTop={16} paddingHorizontal={16} paddingBottom={32} gap={12}>
      {children}
    </ScrollPage>
  ),
  Card({ children }) {
    const theme = useTheme();
    return (
      <View
        layout={{ gap: 12, paddingLeft: 16, paddingRight: 16, paddingTop: 16, paddingBottom: 16 }}
        style={{ background: theme.card, cornerRadius: 16 }}
      >
        {children}
      </View>
    );
  },
  Row: ({ children }) => (
    <View layout={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      {children}
    </View>
  ),
  Label({ children, tone }) {
    const theme = useTheme();
    return (
      <Text
        fontSize={tone === "title" ? 16 : tone === "muted" ? 12 : 14}
        fontWeight={tone === "title" ? "medium" : "regular"}
        color={tone === "error" ? theme.danger : tone === "muted" ? theme.muted : theme.foreground}
        numberOfLines={0}
      >
        {children}
      </Text>
    );
  },
  Code({ children }) {
    const theme = useTheme();
    return (
      <Text
        font={monoFont}
        fontSize={12}
        lineHeight={18}
        color={theme.foreground}
        numberOfLines={0}
      >
        {children}
      </Text>
    );
  },
  Button: (props) => <Button {...props} compact />,
  Field: ({ label, initial, onChange, editable }) => (
    <RequestField
      placeholder={label}
      defaultValue={initial}
      onChange={onChange}
      editable={editable}
    />
  ),
};

type SheetTarget = TeamTarget & { openChild: OpenChild; openPullRequest: (url: string) => void };
const targetAtom = Atom.make<SheetTarget | null>(null).pipe(Atom.keepAlive);
let sheet: ViewController | undefined;
let native: T3UIKit | undefined;
const uikit = () => (native ??= new T3UIKit());

function TeamSheet() {
  const target = useAtomValue(targetAtom);
  const canRead = useEnvironmentScope(target?.environmentId ?? null, AuthOrchestrationReadScope);
  const canReadFiles = useEnvironmentScope(target?.environmentId ?? null, AuthFilesystemReadScope);
  const m = useMessages();
  return target && canRead ? (
    <AgentTeamPanel
      target={target}
      server={serverEnvironment}
      git={{ vcs: vcsEnvironment, actions: vcsActionManager, randomUUID }}
      registry={appAtomRegistry}
      review={canReadFiles ? reviewEnvironment : null}
      openPullRequest={(url) => {
        uikit().dismissSheet();
        target.openPullRequest(url);
      }}
      openChild={(child, title) => {
        uikit().dismissSheet();
        target.openChild(child, title);
      }}
      ui={ui}
      m={m}
    />
  ) : null;
}

function openSheet(target: SheetTarget, title: string) {
  if (appAtomRegistry.get(targetAtom)) return;
  appAtomRegistry.set(targetAtom, target);
  if (!sheet) {
    sheet = new ViewController();
    renderRoot(
      <RegistryContext.Provider value={appAtomRegistry}>
        <TeamSheet />
      </RegistryContext.Provider>,
      sheet,
    );
  }
  uikit().presentSheet(
    sheet,
    title,
    "",
    () => {},
    () => appAtomRegistry.set(targetAtom, null),
  );
}

export function AgentTeamControl(target: TeamTarget) {
  const read = useEnvironmentScope(target.environmentId, AuthOrchestrationReadScope);
  return read ? <TeamButton {...target} /> : null;
}

function TeamButton(target: TeamTarget) {
  const m = useMessages();
  const theme = useTheme();
  const { enabled, label, state, canEdit } = useAgentTeam(serverEnvironment, target, m);
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const preview = useThreadInspectorPreviewOpener();
  const openPullRequest = (url: string) => {
    if (!navigation.isFocused()) return;
    if (!target.projectId) return openUrl(url);
    openThreadPullRequest(
      navigation,
      { environmentId: target.environmentId, projectId: target.projectId },
      url,
    );
  };
  const openChild: OpenChild = (child, title) => {
    if (!navigation.isFocused()) return;
    const own = appAtomRegistry
      .get(environmentPresentations.presentationsAtom)
      .get(child.environmentId);
    if (child.environmentId !== target.environmentId && own?.connection.phase !== "connected") {
      const linked = {
        ...child,
        title,
        viaEnvironmentId: target.environmentId,
        label: own?.entry.target.label ?? String(child.environmentId),
      };
      if (preview) preview({ type: "linkedThread", ...linked });
      else navigation.push("LinkedThread", linked);
    } else if (preview) preview({ type: "thread", ...child, title });
    else navigation.push("Thread", { ...child, title, subtitle: "" });
  };
  if (!canEdit && !enabled && !state?.tasks.length) return null;
  const color = enabled ? theme.primaryText : theme.muted;
  return (
    <Pressable
      layout={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 44,
        paddingLeft: 8,
        paddingRight: 8,
        flexShrink: 1,
      }}
      onPress={() => openSheet({ ...target, openChild, openPullRequest }, m(agentTeamTitle))}
    >
      <Icon name="point.3.connected.trianglepath.dotted" size={16} color={color} />
      <Text
        color={color}
        fontSize={14}
        fontWeight="medium"
        numberOfLines={1}
        layout={{ flexShrink: 1 }}
      >
        {label}
      </Text>
      <Icon name="chevron.down" size={10} color={color} />
    </Pressable>
  );
}
