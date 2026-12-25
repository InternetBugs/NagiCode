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
  isBuiltInCompanionId,
  ThreadId,
  type EnvironmentId,
  type RunId,
} from "@t3tools/contracts";
import { isBundledCompanionPack } from "@t3tools/shared/companionPacks";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { AsyncResult, Atom } from "effect/reactivity";
import { Effect, Option } from "effect";
import { useState, useMemo } from "react";
import { useGT } from "gt-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Menu } from "../../components/ui/Menu";
import * as Dialog from "../../components/ui/Dialog";
import { AppText } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { uuidv4 } from "../../lib/uuid";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession, sessionHasScope } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { workspaceConnections } from "../../state/workspace";
import {
  companionMembers,
  memberCommands,
  companionSidebar,
  type MemberCommand,
} from "./companion-members";
import { CompanionAvatar } from "./MobileCompanion";
import {
  deleteMobileLocalPack,
  downloadMobilePack,
  mobilePackKey,
  mobileStandardPackSize,
  useMobilePacksState,
} from "./companionPacks";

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
  const gt = useGT();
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
  const { environmentId, id: threadId } = thread;
  const data = useAtomValue(directory(environmentId));
  const prepared = Option.getOrNull(
    useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId)),
  );
  const packs = useMobilePacksState();
  if (!data) return null;
  const { authors, active, leadId, roster } = companionMembers(data.settings, data.team, threadId);
  const status = resolveThreadListStatus(thread);
  const actions = memberCommands(data.settings, data.team, threadId);

  const titles = actions.map(({ command, name, working }) => {
    switch (command.action) {
      case "lead":
        return gt`Make ${{ name }} the lead`;
      case "invite":
        return working ? gt`Keep ${{ name }} in this thread` : gt`Invite ${{ name }}`;
      case "remove":
        return working ? gt`Remove ${{ name }} after this task` : gt`Remove ${{ name }}`;
      case "disable":
        return gt`Turn off companions for this thread`;
    }
  });

  const leadName = leadId ? roster.get(leadId)?.name : undefined;
  const packEligible =
    typeof leadId === "string" &&
    leadName !== undefined &&
    isBuiltInCompanionId(leadId) &&
    !isBundledCompanionPack(leadId, "standard");
  const leadStdPack = packEligible ? packs.installed[mobilePackKey(leadId, "standard")] : undefined;
  const leadHdPack = packEligible ? packs.installed[mobilePackKey(leadId, "hd")] : undefined;
  const leadLocalInstalled = Boolean(leadStdPack || leadHdPack);
  const leadDownloading =
    packEligible && packs.transfers[mobilePackKey(leadId, "standard")]?.status === "downloading";

  const menuActions: Array<{ id: string; title: string }> = titles.map((title, index) => ({
    id: String(index),
    title,
  }));
  if (packEligible && leadName && prepared) {
    if (leadLocalInstalled) {
      menuActions.push({
        id: "pack-delete",
        title: gt`Delete ${{ name: leadName }} animation from this device`,
      });
    } else if (!leadDownloading) {
      const sizeBytes = mobileStandardPackSize(packs.catalogs[environmentId], leadId);
      const size = sizeBytes ? formatBytes(sizeBytes) : null;
      menuActions.push({
        id: "pack-download",
        title: size
          ? gt`Download ${{ name: leadName }} animation (${{ size }})`
          : gt`Download ${{ name: leadName }} animation`,
      });
    }
  }

  return (
    <Menu
      accessibilityRole="button"
      accessibilityLabel={leadId ? gt`Manage companions` : gt`Turn on companions for this thread`}
      actions={menuActions}
      onPressAction={({ nativeEvent }) => {
        if (nativeEvent.event === "pack-download" && leadId && prepared) {
          void downloadMobilePack(environmentId, prepared, leadId, "standard").catch(() =>
            Dialog.alert(gt`Could not download animation pack. Try again.`),
          );
          return;
        }
        if (nativeEvent.event === "pack-delete" && leadId) {
          void Promise.all([
            deleteMobileLocalPack(leadId, "standard"),
            deleteMobileLocalPack(leadId, "hd"),
          ]).catch(() => Dialog.alert(gt`Could not delete animation pack.`));
          return;
        }
        const item = actions[Number(nativeEvent.event)];
        if (item)
          void saveMember(environmentId, item.command).catch(() =>
            Dialog.alert(gt`Could not load or save changes. Try again.`),
          );
      }}
    >
      <View className="min-h-9 min-w-8 flex-row items-center justify-center">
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
                    ? leadAction(status)
                    : "idle"
              }
            />
          </View>
        ))}
        {authors.length > 3 && (
          <AppText className="text-xs text-foreground-muted">+{authors.length - 3}</AppText>
        )}
      </View>
    </Menu>
  );
}

export function CompanionSidebar({
  sidebar,
  onNewThread,
  onManage,
}: {
  sidebar: ReturnType<typeof useCompanionSidebar>;
  onNewThread: (project: EnvironmentProject, companionThreadId: string) => void;
  onManage?: (environmentId: EnvironmentId) => void;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const [busy, setBusy] = useState(false);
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
        const start = (project: EnvironmentProject) => {
          if (busy) return;
          setBusy(true);
          const threadId = ThreadId.make(uuidv4());
          void saveMember(environmentId, {
            type: "members",
            threadId,
            action: "lead",
            companionId: author.id,
          })
            .then(
              () => onNewThread(project, threadId),
              () => Dialog.alert(gt`Could not load or save changes. Try again.`),
            )
            .finally(() => setBusy(false));
        };
        const newThread = gt`New thread with ${{ name: author.name }}`;
        return (
          <Menu
            key={key}
            shouldOpenOnLongPress
            actions={[
              ...(projects.length === 0
                ? []
                : projects.length === 1
                  ? [{ id: "0", title: newThread }]
                  : [
                      {
                        id: "projects",
                        title: newThread,
                        subactions: projects.map((project, index) => ({
                          id: String(index),
                          title: project.title,
                        })),
                      },
                    ]),
              { id: "manage", title: gt`Manage companions` },
            ]}
            onPressAction={({ nativeEvent }) => {
              if (nativeEvent.event === "manage") {
                if (onManage) onManage(environmentId);
                else navigation.navigate("SettingsEnvironmentDetail", { environmentId });
                return;
              }
              const project = projects[Number(nativeEvent.event)];
              if (project) void start(project);
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => sidebar.toggle(key)}
              className={
                "flex-row items-center gap-1.5 rounded-full border p-1 pr-3 " +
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
          </Menu>
        );
      })}
    </ScrollView>
  );
}

function leadAction(status: ReturnType<typeof resolveThreadListStatus>) {
  switch (status) {
    case "working":
    case "preparing":
      return "coding";
    case "failed":
      return "failed";
    case "ready":
      return "success";
    case "approval":
    case "request":
    case "waiting":
    case "input":
      return "waiting";
    default:
      return "idle";
  }
}
