import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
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
  ThreadId,
  type EnvironmentId,
  type RunId,
} from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { Effect, Option } from "effect";
import { useState, useMemo } from "react";
import { msg } from "gt-i18n";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { useMessages } from "../../i18n/messages.ts";
import { connectionAtomRuntime } from "../../connection/runtime.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { environmentSession, serverEnvironment, sessionHasScope } from "../../state/server.ts";
import { workspaceConnections } from "../../state/threadList.ts";
import { beginNewChat, selectNewChatProject } from "../../state/newChat.ts";
import { openAppLink, openNewChatWithDraft } from "../../navigation/rootNavigation.ts";
import { randomUUID } from "../../platform/native.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { chooseOption, showAlert } from "../../ui/uikit.ts";
import {
  companionMembers,
  memberCommands,
  companionSidebar,
  type MemberCommand,
} from "../../../../mobile/src/features/threads/companion-members.ts";
import { Portrait } from "./CompanionTeamPanel.tsx";

const directory = Atom.family((environmentId: EnvironmentId) =>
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
      const data = connectionState === "connected" ? get(directory(environmentId)) : null;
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

function saveMember(environmentId: EnvironmentId, command: MemberCommand) {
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
  const data = useAtomValue(directory(environmentId));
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
    void saveMember(environmentId, {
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
  const m = useMessages();
  const theme = useTheme();
  const { environmentId, id: threadId } = thread;
  const data = useAtomValue(directory(environmentId));
  if (!data) return null;
  const { authors, active, leadId } = companionMembers(data.settings, data.team, threadId);
  const status = resolveThreadListStatus(thread);
  const actions = memberCommands(data.settings, data.team, threadId);

  const manage = async () => {
    const titles = actions.map(({ command, name, working }) => {
      switch (command.action) {
        case "lead":
          return m(msg`Make ${{ name }} the lead`);
        case "invite":
          return working ? m(msg`Keep ${{ name }} in this thread`) : m(msg`Invite ${{ name }}`);
        case "remove":
          return working ? m(msg`Remove ${{ name }} after this task`) : m(msg`Remove ${{ name }}`);
        case "disable":
          return m(msg`Turn off companions for this thread`);
      }
    });
    const index = await chooseOption(
      leadId ? m(msg("Manage companions")) : m(msg("Turn on companions for this thread")),
      titles.map((title) => ({ title, selected: false })),
    );
    const item = actions[index];
    if (item)
      await saveMember(environmentId, item.command).catch(() =>
        showAlert(m(msg("Could not load or save changes. Try again.")), ""),
      );
  };
  return (
    <Pressable
      onPress={() => void manage()}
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
                  ? leadStatus(status)
                  : "waiting"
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

export function leadStatus(status: ReturnType<typeof resolveThreadListStatus>) {
  switch (status) {
    case "working":
    case "preparing":
      return "working";
    case "failed":
      return "failed";
    case "ready":
      return "completed";
    default:
      return "waiting";
  }
}

export function CompanionSidebar({ sidebar }: { sidebar: ReturnType<typeof useCompanionSidebar> }) {
  const m = useMessages();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  if (!sidebar.entries.length) return null;
  const multiple = new Set(sidebar.entries.map((entry) => entry.environmentId)).size > 1;
  return (
    <ScrollView
      showsHorizontalScrollIndicator={false}
      layout={{ flex: undefined, flexDirection: "row", height: 58 }}
    >
      <ScrollViewContent layout={{ flexDirection: "row", gap: 6, padding: 8 }}>
        {sidebar.entries.map(
          ({ key, environmentId, environmentLabel, author, projects, threads }) => {
            const selected = key === sidebar.selected?.key;
            const menu = async () => {
              if (busy) return;
              const choice = await chooseOption(author.name, [
                ...(projects.length
                  ? [{ title: m(msg`New thread with ${{ name: author.name }}`), selected: false }]
                  : []),
                { title: m(msg("Manage companions")), selected: false },
              ]);
              if (choice < 0) return;
              if (!projects.length || choice === 1) {
                openAppLink({ kind: "settings", screen: { name: "Environment", environmentId } });
                return;
              }
              const index =
                projects.length === 1
                  ? 0
                  : await chooseOption(
                      m(msg("Choose project")),
                      projects.map((project) => ({ title: project.title, selected: false })),
                    );
              const project = projects[index];
              if (!project) return;
              setBusy(true);
              const threadId = ThreadId.make(randomUUID());
              try {
                await saveMember(environmentId, {
                  type: "members",
                  threadId,
                  action: "lead",
                  companionId: author.id,
                });
                beginNewChat(threadId);
                selectNewChatProject(environmentId, project.id);
                openNewChatWithDraft();
              } catch {
                void showAlert(m(msg("Could not load or save changes. Try again.")), "");
              } finally {
                setBusy(false);
              }
            };
            return (
              <Pressable
                key={key}
                onLongPress={() => void menu()}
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
                  status="waiting"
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
                  {String(threads.size)}
                </Text>
              </Pressable>
            );
          },
        )}
      </ScrollViewContent>
    </ScrollView>
  );
}
