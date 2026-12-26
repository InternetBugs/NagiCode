import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { isCompanionWaiting } from "@t3tools/client-runtime/companion-portrait";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import type {
  EnvironmentThreadShell,
  EnvironmentProject,
} from "@t3tools/client-runtime/state/shell";
import {
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  AuthOrchestrationReadScope,
  AuthOrchestrationOperateScope,
  companionRunAuthor,
  type EnvironmentId,
  type RunId,
  type ThreadId,
} from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { Effect, Option } from "effect";
import { useState, useMemo } from "react";
import { msg } from "gt-i18n";
import { type StackNavigationProp, useNavigation } from "nitro-ui-navigation";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { useMessages } from "../../i18n/messages.ts";
import { connectionAtomRuntime } from "../../connection/runtime.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { environmentSession, serverEnvironment, sessionHasScope } from "../../state/server.ts";
import { workspaceConnections } from "../../state/threadList.ts";
import type { DetailRoutes } from "../../routes.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { impactHaptic, showAlert } from "../../ui/uikit.ts";
import {
  companionMembers,
  companionSidebar,
  type MemberCommand,
} from "../../../../mobile/src/features/threads/companion-members.ts";
import { Portrait, type PortraitStatus } from "./CompanionTeamPanel.tsx";

export const companionDirectoryAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    const settings = get(serverEnvironment.settingsValueAtom(environmentId));
    if (!settings?.companion?.enabled) return null;
    const session = get(environmentSession.sessionStateAtom(environmentId));
    if (
      ![AuthSettingsWriteScope, AuthProvidersManageScope, AuthOrchestrationReadScope].every(
        (scope) => sessionHasScope(session, scope),
      )
    )
      return null;
    const team = AsyncResult.getOrElse(
      get(serverEnvironment.companionDirectory(environmentId)),
      () => null,
    );
    return team
      ? { settings, team, canCreate: sessionHasScope(session, AuthOrchestrationOperateScope) }
      : null;
  }),
);

const directories = Atom.make((get) =>
  get(workspaceConnections.environmentsAtom).flatMap(
    ({ environmentId, environmentLabel, connectionState }) => {
      const data =
        connectionState === "connected" ? get(companionDirectoryAtom(environmentId)) : null;
      return data ? [{ ...data, environmentId, environmentLabel }] : [];
    },
  ),
);

export function useCompanionSidebar(
  projects: readonly EnvironmentProject[],
  threads: readonly EnvironmentThreadShell[],
  environmentId: EnvironmentId | null,
  projectRefs: readonly { environmentId: EnvironmentId; projectId: string }[] | null,
) {
  const all = useAtomValue(directories);
  const [filter, setFilter] = useState<string | null>(null);
  const sidebar = useMemo(
    () => companionSidebar(all, projects, threads, environmentId, projectRefs, filter),
    [all, projects, threads, environmentId, projectRefs, filter],
  );
  return { ...sidebar, toggle: (key: string) => setFilter(key === filter ? null : key) };
}

export function saveCompanionMember(environmentId: EnvironmentId, command: MemberCommand) {
  const prepared = appAtomRegistry.get(
    environmentSession.preparedConnectionValueAtom(environmentId),
  );
  if (Option.isNone(prepared)) return Promise.reject(new Error("Disconnected"));
  return Effect.runPromise(
    companionApi(prepared.value)
      .team(command)
      .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
  );
}

export function AgentCompanion({
  environmentId,
  threadId,
  childThreadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  childThreadId: ThreadId;
}) {
  const m = useMessages();
  const theme = useTheme();
  const data = useAtomValue(companionDirectoryAtom(environmentId));
  const helper = useAtomValue(
    serverEnvironment.companionTeam(environmentId)(threadId),
    (result) =>
      AsyncResult.getOrElse(result, () => null)?.assignments.findLast(
        (task) => task.childThreadId === childThreadId,
      )?.helper,
  );
  if (!data || !helper) return null;
  const { leadId, invited, roster } = companionMembers(data.settings, data.team, threadId);
  const name = roster.get(helper.id)?.name;
  const canKeep = name && leadId && leadId !== helper.id && !invited.includes(helper.id);
  const keep = () =>
    void saveCompanionMember(environmentId, {
      type: "members",
      action: "invite",
      threadId,
      companionId: helper.id,
    }).catch(() => showAlert(m(msg("Could not load or save changes. Try again.")), ""));
  return canKeep ? (
    <Pressable layout={{ minHeight: 36, justifyContent: "center" }} onPress={keep}>
      <Text fontSize={13} color={theme.primary}>
        {m(msg`Keep ${{ name }} in this thread`)}
      </Text>
    </Pressable>
  ) : (
    <Text fontSize={12} color={theme.secondary}>
      {helper.name}
    </Text>
  );
}

export function CompanionMessageName(props: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  runId: RunId;
}) {
  const { environmentId, threadId, runId } = props;
  const name = useAtomValue(
    serverEnvironment.companionTeam(environmentId)(threadId),
    (result) =>
      companionRunAuthor(
        AsyncResult.getOrElse(result, () => null),
        threadId,
        runId,
      )?.name,
  );

  const theme = useTheme();
  return name ? (
    <Text fontSize={12} fontWeight="medium" color={theme.secondary}>
      {name}
    </Text>
  ) : null;
}

export function CompanionStack({ thread }: { thread: EnvironmentThreadShell }) {
  const theme = useTheme();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const { environmentId, id: threadId } = thread;
  const data = useAtomValue(companionDirectoryAtom(environmentId));
  if (!data) return null;
  const { authors, active, leadId } = companionMembers(data.settings, data.team, threadId);
  const status = resolveThreadListStatus(thread);

  const openLineup = () => {
    navigation.push("ThreadCompanions", { environmentId, threadId });
  };

  return (
    <Pressable
      onPress={openLineup}
      onLongPress={() => {
        impactHaptic();
        openLineup();
      }}
      layout={{ flexDirection: "row", alignItems: "center", minHeight: 32, minWidth: 24 }}
    >
      {authors.length === 0 && (
        <Text fontSize={18} color={theme.secondary}>
          ＋
        </Text>
      )}
      {authors.slice(0, 3).map((author, index) => (
        <View key={author.id} layout={{ marginLeft: index ? -12 : 0 }}>
          <Portrait
            id={author.id}
            name={author.name}
            environmentId={environmentId}
            avatar
            status={
              active.includes(author.id)
                ? "working"
                : author.id === leadId
                  ? leadStatus(
                      status,
                      status === "ready" &&
                        isCompanionWaiting({
                          interactionMode: thread.interactionMode,
                          hasActionableProposedPlan: thread.hasActionableProposedPlan,
                          settledOverride: thread.settledOverride,
                        }),
                    )
                  : "idle"
            }
          />
        </View>
      ))}
      {authors.length > 3 && (
        <Text fontSize={12} color={theme.secondary}>
          {"+" + (authors.length - 3)}
        </Text>
      )}
    </Pressable>
  );
}

export function leadStatus(
  status: ReturnType<typeof resolveThreadListStatus>,
  planReady = false,
): PortraitStatus {
  switch (status) {
    case "working":
    case "preparing":
      return "working";
    case "approval":
    case "input":
    case "request":
    case "waiting":
    case "limited":
      return "waiting";
    case "failed":
      return "failed";
    case "ready":
      return planReady ? "waiting" : "completed";
    default:
      return "idle";
  }
}

export function CompanionSidebar({ sidebar }: { sidebar: ReturnType<typeof useCompanionSidebar> }) {
  const theme = useTheme();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  if (!sidebar.entries.length) return null;
  const multiple = new Set(sidebar.entries.map((entry) => entry.environmentId)).size > 1;
  return (
    <ScrollView
      showsHorizontalScrollIndicator={false}
      layout={{ flex: undefined, flexDirection: "row", height: 58 }}
    >
      <ScrollViewContent layout={{ flexDirection: "row", gap: 6, padding: 8 }}>
        {sidebar.entries.map(
          ({ key, environmentId, environmentLabel, author, projects, count }) => {
            const selected = key === sidebar.selected?.key;
            return (
              <Pressable
                key={key}
                onLongPress={() => {
                  impactHaptic();
                  navigation.push("CompanionActions", {
                    environmentId,
                    companionId: author.id,
                    projectIds: projects.map((project) => project.id),
                  });
                }}
                onPress={() => sidebar.toggle(key)}
                layout={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  borderWidth: 1,
                  paddingLeft: 4,
                  paddingRight: 10,
                }}
                style={{
                  cornerRadius: 22,
                  background: selected ? theme.threadSelected : theme.groupedCard,
                  borderColor: selected ? theme.primary : theme.borderSubtle,
                }}
              >
                <Portrait
                  id={author.id}
                  name={author.name}
                  avatar
                  environmentId={environmentId}
                  status="idle"
                />
                <View layout={{ maxWidth: 104 }}>
                  <Text fontSize={14} numberOfLines={1} color={theme.foreground}>
                    {author.name}
                  </Text>
                  {multiple && (
                    <Text fontSize={11} numberOfLines={1} color={theme.secondary}>
                      {environmentLabel}
                    </Text>
                  )}
                </View>
                <Text fontSize={12} color={theme.secondary}>
                  {String(count)}
                </Text>
              </Pressable>
            );
          },
        )}
      </ScrollViewContent>
    </ScrollView>
  );
}
