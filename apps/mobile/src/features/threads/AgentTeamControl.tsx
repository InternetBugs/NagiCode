import { AuthFilesystemReadScope, AuthOrchestrationReadScope } from "@t3tools/contracts";
import { useMessages } from "gt-react-native";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AgentTeamPanel,
  agentTeamTitle,
  type TeamTarget,
  type TeamUI,
  useAgentTeam,
} from "../../../../mobile-nitro/src/features/thread/AgentTeamPanel";
import { ComposerInlineControl } from "../../components/ComposerToolbar";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { Sheet } from "../../components/ui/Sheet";
import { appAtomRegistry } from "../../state/atom-registry";
import { useNavigateToPullRequest } from "../../native/useOpenPullRequest";
import { reviewEnvironment } from "../../state/review";
import { serverEnvironment } from "../../state/server";
import { uuidv4 } from "../../lib/uuid";
import { vcsEnvironment, vcsActionManager } from "../../state/vcs";
import { useEnvironmentScope } from "../../state/session";
import { environmentPresentations } from "../../state/presentation";
import { CompanionAvatar } from "./MobileCompanion";
import { useOpenLinkedThread, useOpenLinkedThreadRead } from "./useOpenLinkedThread";

const ui: TeamUI = {
  Avatar: ({ environmentId, author, status }) => (
    <CompanionAvatar
      environmentId={environmentId}
      author={author}
      action={status === "working" ? "coding" : status === "completed" ? "success" : status}
      size={24}
    />
  ),
  Page({ children }) {
    const insets = useSafeAreaInsets();
    return (
      <ScrollView
        className="flex-1 bg-sheet-solid"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-3 p-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {children}
      </ScrollView>
    );
  },
  Card: ({ children }) => <View className="gap-3 rounded-2xl bg-card p-4">{children}</View>,
  Row: ({ children }) => <View className="flex-row flex-wrap items-center gap-2">{children}</View>,
  Label: ({ children, tone }) => (
    <AppText
      className={
        tone === "title"
          ? "font-t3-medium text-base text-foreground"
          : tone === "error"
            ? "text-sm text-danger"
            : tone === "muted"
              ? "text-xs text-foreground-muted"
              : "text-sm text-foreground"
      }
    >
      {children}
    </AppText>
  ),
  Code: ({ children }) => (
    <AppText selectable className="font-mono text-xs leading-relaxed text-foreground">
      {children}
    </AppText>
  ),
  Button: (props) => <Button {...props} size="compact" />,
  Field: ({ label, initial, onChange, editable }) => (
    <AppTextInput
      accessibilityLabel={label}
      placeholder={label}
      defaultValue={initial}
      editable={editable}
      onChangeText={onChange}
      className="min-h-12 rounded-xl border border-border-subtle bg-subtle px-3 text-foreground"
    />
  ),
};

export function AgentTeamControl(target: TeamTarget) {
  const read = useEnvironmentScope(target.environmentId, AuthOrchestrationReadScope);
  if (!read) return null;
  return (
    <TeamButton
      key={JSON.stringify([target.environmentId, target.threadId, target.draft])}
      {...target}
    />
  );
}

function TeamButton(target: TeamTarget) {
  const m = useMessages();
  const { enabled, label, canEdit, state } = useAgentTeam(serverEnvironment, target, m);
  const canReadFiles = useEnvironmentScope(target.environmentId, AuthFilesystemReadScope);
  const [open, setOpen] = useState(false);
  const openPullRequest = useNavigateToPullRequest();
  const openThread = useOpenLinkedThread();
  const openLinked = useOpenLinkedThreadRead();
  if (!canEdit && !enabled && !state?.tasks.length) return null;
  return (
    <>
      <ComposerInlineControl
        icon="point.3.connected.trianglepath.dotted"
        selected={enabled}
        label={label}
        maxWidth="100%"
        onPress={() => setOpen(true)}
      />
      {open ? (
        <Sheet title={m(agentTeamTitle)} onClose={() => setOpen(false)}>
          <AgentTeamPanel
            target={target}
            ui={ui}
            server={serverEnvironment}
            git={{ vcs: vcsEnvironment, actions: vcsActionManager, randomUUID: uuidv4 }}
            registry={appAtomRegistry}
            review={canReadFiles ? reviewEnvironment : null}
            openPullRequest={(url) => {
              setOpen(false);
              void openPullRequest(
                url,
                target.projectId
                  ? { environmentId: target.environmentId, projectId: target.projectId }
                  : null,
              );
            }}
            openChild={(child, title) => {
              setOpen(false);
              const remote = child.environmentId !== target.environmentId;
              const own = appAtomRegistry
                .get(environmentPresentations.presentationsAtom)
                .get(child.environmentId);
              if (remote && own?.connection.phase !== "connected") {
                openLinked(
                  child,
                  {
                    viaEnvironmentId: target.environmentId,
                    label: own?.entry.target.label ?? String(child.environmentId),
                  },
                  title,
                );
              } else {
                openThread(child);
              }
            }}
            m={m}
          />
        </Sheet>
      ) : null}
    </>
  );
}
