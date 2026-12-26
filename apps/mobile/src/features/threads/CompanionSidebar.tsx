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
import * as Haptics from "expo-haptics";
import { AsyncResult, Atom } from "effect/reactivity";
import { Effect, Option } from "effect";
import { useState, useMemo } from "react";
import { useGT } from "gt-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import * as Dialog from "../../components/ui/Dialog";
import { AppText } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession, sessionHasScope } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { workspaceConnections } from "../../state/workspace";
import { companionMembers, companionSidebar, type MemberCommand } from "./companion-members";
import { CompanionAvatar } from "./MobileCompanion";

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

const noCompanionDirectory = Atom.make(null);

export function useHasCompanionDirectory(environmentId: EnvironmentId | null) {
  return useAtomValue(
    environmentId ? companionDirectoryAtom(environmentId) : noCompanionDirectory,
    (value) => value !== null,
  );
}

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
  const gt = useGT();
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
    }).catch(() => Dialog.alert(gt`Could not load or save changes. Try again.`));
  return canKeep ? (
    <Pressable accessibilityRole="button" className="min-h-9 justify-center" onPress={keep}>
      <AppText className="text-sm font-t3-medium text-primary">{gt`Keep ${{ name }} in this thread`}</AppText>
    </Pressable>
  ) : (
    <AppText className="text-xs text-foreground-muted">{helper.name}</AppText>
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

  return name ? (
    <AppText className="mb-1 text-xs font-t3-medium text-foreground-muted">{name}</AppText>
  ) : null;
}

export function CompanionStack({ thread }: { thread: EnvironmentThreadShell }) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, id: threadId } = thread;
  const data = useAtomValue(companionDirectoryAtom(environmentId));
  if (!data) return null;
  const { authors, active, leadId } = companionMembers(data.settings, data.team, threadId);
  const status = resolveThreadListStatus(thread);

  const openLineup = () => {
    navigation.navigate("ThreadCompanions", { environmentId, threadId });
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={leadId ? gt`Manage companions` : gt`Turn on companions for this thread`}
      onPress={openLineup}
      onLongPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        openLineup();
      }}
      className="min-h-9 min-w-8 flex-row items-center justify-center active:opacity-70"
    >
      {authors.length === 0 && (
        <SymbolView
          name="person.badge.plus"
          size={19}
          tintColorClassName="accent-foreground-muted"
        />
      )}
      {authors.slice(0, 3).map((author, index) => (
        <View key={author.id} style={{ marginLeft: index ? -12 : 0 }}>
          <CompanionAvatar
            environmentId={environmentId}
            author={author}
            action={
              active.includes(author.id)
                ? "coding"
                : author.id === leadId
                  ? leadAction(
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
        <AppText className="text-xs text-foreground-muted">+{authors.length - 3}</AppText>
      )}
    </Pressable>
  );
}

export function CompanionSidebar({
  sidebar,
}: {
  sidebar: ReturnType<typeof useCompanionSidebar>;
  onNewThread?: (project: EnvironmentProject, companionThreadId: string) => void;
  onManage?: (environmentId: EnvironmentId) => void;
}) {
  const navigation = useNavigation();
  if (!sidebar.entries.length) return null;
  const multiple = new Set(sidebar.entries.map((entry) => entry.environmentId)).size > 1;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6, padding: 8 }}
      style={{ flexGrow: 0 }}
    >
      {sidebar.entries.map(({ key, environmentId, environmentLabel, author, projects, count }) => {
        const selected = key === sidebar.selected?.key;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => sidebar.toggle(key)}
            onLongPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              navigation.navigate("CompanionActions", {
                environmentId,
                companionId: author.id,
                projectIds: projects.map((project) => project.id),
              });
            }}
            className={
              "flex-row items-center gap-1.5 rounded-full border p-1 pr-3 active:opacity-75 " +
              (selected ? "bg-primary/10 border-primary" : "bg-card border-border")
            }
          >
            <CompanionAvatar environmentId={environmentId} author={author} action="idle" />
            <View>
              <AppText className="max-w-28 text-sm text-foreground" numberOfLines={1}>
                {author.name}
              </AppText>
              {multiple && (
                <AppText className="max-w-24 text-2xs text-foreground-muted" numberOfLines={1}>
                  {environmentLabel}
                </AppText>
              )}
            </View>
            <AppText className="text-xs text-foreground-muted">{count}</AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function leadAction(status: ReturnType<typeof resolveThreadListStatus>, planReady = false) {
  switch (status) {
    case "working":
    case "preparing":
      return "coding";
    case "failed":
      return "failed";
    case "ready":
      return planReady ? "waiting" : "success";
    case "approval":
    case "request":
    case "waiting":
    case "input":
      return "waiting";
    default:
      return "idle";
  }
}
