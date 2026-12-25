import { useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { companionRoster, ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { formatBytes } from "@t3tools/shared/formatBytes";
import * as Haptics from "expo-haptics";
import * as Option from "effect/Option";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { FitSheet } from "../../components/ui/FitSheet";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { cn } from "../../lib/cn";
import { uuidv4 } from "../../lib/uuid";
import { useProjects } from "../../state/entities";
import { environmentSession } from "../../state/session";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { closePhoneDrawer } from "./PhoneWorkspace";
import {
  companionLineup,
  type CompanionLineupEntry,
  type MemberCommand,
} from "./companion-members";
import { companionDirectoryAtom, saveCompanionMember } from "./CompanionSidebar";
import { totalMobileLocalPackBytes, useMobilePacksState } from "./companionPacks";
import { CompanionPortraitPreview } from "./MobileCompanion";

type ThreadCompanionsParams = {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
};

type CompanionActionsParams = {
  readonly environmentId: EnvironmentId;
  readonly companionId: string;
  readonly projectIds?: readonly string[];
};

function chunkPairs<T>(items: readonly T[]): ReadonlyArray<readonly [T, T | undefined]> {
  const rows: Array<readonly [T, T | undefined]> = [];
  for (let index = 0; index < items.length; index += 2) {
    rows.push([items[index]!, items[index + 1]]);
  }
  return rows;
}

function CompanionLineupCard({
  environmentId,
  entry,
  companionsOff,
  pendingKey,
  busy,
  onSelectLead,
  onToggleHelper,
}: {
  readonly environmentId: EnvironmentId;
  readonly entry: CompanionLineupEntry;
  readonly companionsOff: boolean;
  readonly pendingKey: string | null;
  readonly busy: boolean;
  readonly onSelectLead: (entry: CompanionLineupEntry) => void;
  readonly onToggleHelper: (entry: CompanionLineupEntry) => void;
}) {
  const gt = useGT();
  const isHelper = entry.invited || entry.working;
  const leadPending = pendingKey === `lead:${entry.id}`;
  const helperPending = pendingKey === `helper:${entry.id}`;

  const helperLabel =
    entry.helperAction === "remove"
      ? entry.working
        ? gt`Leave after task`
        : gt`Remove`
      : entry.working
        ? gt`Keep`
        : gt`Invite`;

  const helperAccessibilityLabel =
    entry.helperAction === "remove"
      ? entry.working
        ? gt`Remove ${{ name: entry.name }} after this task`
        : gt`Remove ${{ name: entry.name }}`
      : entry.working
        ? gt`Keep ${{ name: entry.name }} in this thread`
        : gt`Invite ${{ name: entry.name }}`;

  return (
    <View
      className={cn(
        "flex-1 overflow-hidden rounded-2xl border p-2",
        entry.isLead
          ? "border-primary bg-primary/10"
          : isHelper
            ? "border-primary/40 bg-card"
            : "border-border bg-card",
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: entry.isLead, disabled: busy || entry.isLead }}
        accessibilityLabel={entry.isLead ? entry.name : gt`Make ${{ name: entry.name }} the lead`}
        disabled={busy || entry.isLead}
        onPress={() => onSelectLead(entry)}
        className="items-center active:opacity-75"
      >
        <View
          className={cn(
            "relative w-full overflow-hidden rounded-xl pt-1",
            entry.isLead ? "bg-primary/10" : "bg-subtle/70",
          )}
        >
          <CompanionPortraitPreview
            environmentId={environmentId}
            author={{ id: entry.id, name: entry.name }}
            action={entry.working ? "coding" : "idle"}
            height={92}
            dimmed={companionsOff}
          />
          {entry.isLead ? (
            <View className="absolute right-1.5 top-1.5 flex-row items-center gap-1 rounded-full bg-primary px-2 py-0.5">
              <SymbolView
                name="star.fill"
                size={10}
                tintColorClassName="accent-primary-foreground"
              />
              <AppText className="text-2xs font-t3-semibold text-primary-foreground">
                <T>Lead</T>
              </AppText>
            </View>
          ) : isHelper ? (
            <View className="absolute right-1.5 top-1.5 flex-row items-center gap-1 rounded-full border border-border bg-card/95 px-2 py-0.5">
              <SymbolView
                name="person.fill.checkmark"
                size={10}
                tintColorClassName="accent-primary"
              />
              <AppText className="text-2xs font-t3-medium text-foreground">
                {entry.working ? <T>Working</T> : <T>In thread</T>}
              </AppText>
            </View>
          ) : null}
          {leadPending ? (
            <View className="absolute inset-0 items-center justify-center bg-card/60">
              <AppActivityIndicator colorClassName="accent-primary" />
            </View>
          ) : null}
        </View>
        <AppText
          numberOfLines={1}
          className="mt-2 text-center text-sm font-t3-semibold text-foreground"
        >
          {entry.name}
        </AppText>
      </Pressable>

      <View className="mt-2 min-h-8 items-center justify-center">
        {entry.isLead ? (
          <View className="flex-row items-center gap-1 px-2 py-1">
            <SymbolView
              name="checkmark.circle.fill"
              size={13}
              tintColorClassName="accent-primary"
            />
            <AppText className="text-xs font-t3-medium text-primary">
              <T>Lead companion</T>
            </AppText>
          </View>
        ) : entry.helperAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={helperAccessibilityLabel}
            accessibilityState={{ disabled: busy, busy: helperPending }}
            disabled={busy}
            onPress={() => onToggleHelper(entry)}
            className={cn(
              "min-h-8 w-full flex-row items-center justify-center gap-1 rounded-full border px-2.5 py-1 active:opacity-70",
              entry.helperAction === "remove"
                ? "border-border bg-subtle"
                : "border-border bg-secondary/70",
              busy && !helperPending && "opacity-50",
            )}
          >
            {helperPending ? (
              <AppActivityIndicator colorClassName="accent-foreground-muted" />
            ) : (
              <SymbolView
                name={entry.helperAction === "remove" ? "minus" : "plus"}
                size={12}
                tintColorClassName={
                  entry.helperAction === "remove" ? "accent-danger-foreground" : "accent-foreground"
                }
              />
            )}
            <AppText
              numberOfLines={1}
              className={cn(
                "shrink text-xs font-t3-medium",
                entry.helperAction === "remove" ? "text-danger-foreground" : "text-foreground",
              )}
            >
              {helperLabel}
            </AppText>
          </Pressable>
        ) : (
          <AppText className="text-xs text-foreground-muted">
            <T>Tap to lead</T>
          </AppText>
        )}
      </View>
    </View>
  );
}

export function ThreadCompanionsSheet({ route }: StaticScreenProps<ThreadCompanionsParams>) {
  const { environmentId, threadId } = route.params;
  const gt = useGT();
  const navigation = useNavigation();
  const data = useAtomValue(companionDirectoryAtom(environmentId));
  const prepared = Option.getOrNull(
    useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId)),
  );
  const packs = useMobilePacksState();
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const lineup = data ? companionLineup(data.settings, data.team, threadId) : null;
  const leadId = lineup?.leadId ?? null;
  const localPackBytes = totalMobileLocalPackBytes(packs.installed);

  const close = () => navigation.goBack();
  const busy = pendingKey !== null;

  const runMemberCommand = (key: string, command: MemberCommand) => {
    if (busy) return;
    setPendingKey(key);
    void Haptics.selectionAsync();
    void saveCompanionMember(environmentId, command)
      .catch(() => {
        Dialog.alert(gt`Could not load or save changes. Try again.`);
      })
      .finally(() => setPendingKey(null));
  };

  const rows = lineup ? chunkPairs(lineup.entries) : [];

  return (
    <FitSheet
      header={<SheetHeader title={gt`Companions`} onClose={close} />}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-4 px-4 pt-2"
    >
      {!lineup ? (
        <View className="items-center py-8">
          <AppText className="text-sm text-foreground-muted">
            <T>Connect this environment to manage companions.</T>
          </AppText>
        </View>
      ) : (
        <>
          {!leadId ? (
            <View className="rounded-2xl border border-border bg-subtle/60 px-3.5 py-2.5">
              <AppText className="text-xs text-foreground-muted">
                <T>Companions are off for this thread. Tap a companion to make them the lead.</T>
              </AppText>
            </View>
          ) : null}

          <View className="gap-2.5">
            {rows.map(([left, right]) => (
              <View key={left.id} className="flex-row gap-2.5">
                <CompanionLineupCard
                  environmentId={environmentId}
                  entry={left}
                  companionsOff={!leadId}
                  pendingKey={pendingKey}
                  busy={busy}
                  onSelectLead={(entry) =>
                    runMemberCommand(`lead:${entry.id}`, {
                      type: "members",
                      threadId,
                      action: "lead",
                      companionId: entry.id,
                    })
                  }
                  onToggleHelper={(entry) => {
                    if (!entry.helperAction) return;
                    runMemberCommand(`helper:${entry.id}`, {
                      type: "members",
                      threadId,
                      action: entry.helperAction,
                      companionId: entry.id,
                    });
                  }}
                />
                {right ? (
                  <CompanionLineupCard
                    environmentId={environmentId}
                    entry={right}
                    companionsOff={!leadId}
                    pendingKey={pendingKey}
                    busy={busy}
                    onSelectLead={(entry) =>
                      runMemberCommand(`lead:${entry.id}`, {
                        type: "members",
                        threadId,
                        action: "lead",
                        companionId: entry.id,
                      })
                    }
                    onToggleHelper={(entry) => {
                      if (!entry.helperAction) return;
                      runMemberCommand(`helper:${entry.id}`, {
                        type: "members",
                        threadId,
                        action: entry.helperAction,
                        companionId: entry.id,
                      });
                    }}
                  />
                ) : (
                  <View className="flex-1" />
                )}
              </View>
            ))}
          </View>

          <View className="overflow-hidden rounded-2xl border border-border bg-card">
            {prepared ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => navigation.navigate("CompanionPacks", { environmentId })}
                className="min-h-12 flex-row items-center gap-3 border-b border-border-subtle px-3.5 py-3 active:opacity-70"
              >
                <SymbolView
                  name="arrow.down.circle"
                  size={18}
                  tintColorClassName="accent-foreground-muted"
                />
                <AppText className="min-w-0 flex-1 text-sm font-t3-medium text-foreground">
                  <T>Animation packs</T>
                </AppText>
                {localPackBytes > 0 ? (
                  <AppText
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-xs text-foreground-muted"
                  >
                    {formatBytes(localPackBytes)}
                  </AppText>
                ) : null}
                <SymbolView
                  name="chevron.right"
                  size={14}
                  tintColorClassName="accent-foreground-muted"
                />
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                navigation.dispatch(
                  StackActions.replace("SettingsEnvironmentDetail", { environmentId }),
                )
              }
              className={cn(
                "min-h-12 flex-row items-center gap-3 px-3.5 py-3 active:opacity-70",
                leadId && "border-b border-border-subtle",
              )}
            >
              <SymbolView name="gearshape" size={18} tintColorClassName="accent-foreground-muted" />
              <AppText className="min-w-0 flex-1 text-sm font-t3-medium text-foreground">
                <T>Manage companions</T>
              </AppText>
              <SymbolView
                name="chevron.right"
                size={14}
                tintColorClassName="accent-foreground-muted"
              />
            </Pressable>

            {leadId ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() =>
                  runMemberCommand("disable", {
                    type: "members",
                    threadId,
                    action: "disable",
                    companionId: leadId,
                  })
                }
                className="min-h-12 flex-row items-center gap-3 px-3.5 py-3 active:opacity-70"
              >
                {pendingKey === "disable" ? (
                  <AppActivityIndicator colorClassName="accent-danger-foreground" />
                ) : (
                  <SymbolView
                    name="person.fill.xmark"
                    size={18}
                    tintColorClassName="accent-danger-foreground"
                  />
                )}
                <AppText className="min-w-0 flex-1 text-sm font-t3-medium text-danger-foreground">
                  <T>Turn off companions for this thread</T>
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </>
      )}
    </FitSheet>
  );
}

export function CompanionActionsSheet({ route }: StaticScreenProps<CompanionActionsParams>) {
  const { environmentId, companionId, projectIds } = route.params;
  const gt = useGT();
  const navigation = useNavigation();
  const selectDetail = useSelectWorkspaceDetail();
  const data = useAtomValue(companionDirectoryAtom(environmentId));
  const allProjects = useProjects();
  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);

  const profile = data ? companionRoster(data.settings).get(companionId) : null;
  const name = profile?.name ?? companionId;
  const allowedProjectIds = projectIds ? new Set(projectIds) : null;
  const projects = data?.canCreate
    ? allProjects.filter(
        (project) =>
          project.environmentId === environmentId &&
          project.archivedAt == null &&
          (!allowedProjectIds || allowedProjectIds.has(project.id)),
      )
    : [];

  const startWithProject = (project: (typeof projects)[number]) => {
    if (busyProjectId !== null) return;
    setBusyProjectId(project.id);
    const threadId = ThreadId.make(uuidv4());
    void Haptics.selectionAsync();
    void saveCompanionMember(environmentId, {
      type: "members",
      threadId,
      action: "lead",
      companionId,
    })
      .then(
        () => {
          closePhoneDrawer();
          navigation.goBack();
          selectDetail({
            name: "Thread",
            params: {
              draft: {
                requestId: uuidv4(),
                companionThreadId: threadId,
                environmentId: String(project.environmentId),
                projectId: String(project.id),
                title: project.title,
              },
            },
          });
        },
        () => Dialog.alert(gt`Could not load or save changes. Try again.`),
      )
      .finally(() => setBusyProjectId(null));
  };

  return (
    <FitSheet
      header={<SheetHeader title={name} onClose={() => navigation.goBack()} />}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-4 px-4 pt-2"
    >
      <View className="items-center rounded-2xl border border-border bg-subtle/60 px-4 pt-3 pb-3">
        <CompanionPortraitPreview
          environmentId={environmentId}
          author={{ id: companionId, name }}
          height={116}
        />
        <AppText className="mt-1.5 text-base font-t3-semibold text-foreground">{name}</AppText>
      </View>

      {projects.length > 0 ? (
        <View className="gap-2">
          <AppText className="px-1 text-xs font-t3-medium text-foreground-muted">
            {gt`New thread with ${{ name }}`}
          </AppText>
          <View className="overflow-hidden rounded-2xl border border-border bg-card">
            {projects.map((project, index) => {
              const starting = busyProjectId === project.id;
              return (
                <Pressable
                  key={project.id}
                  accessibilityRole="button"
                  disabled={busyProjectId !== null}
                  onPress={() => startWithProject(project)}
                  className={cn(
                    "min-h-12 flex-row items-center gap-3 px-3.5 py-3 active:opacity-70",
                    index < projects.length - 1 && "border-b border-border-subtle",
                  )}
                >
                  {starting ? (
                    <AppActivityIndicator colorClassName="accent-primary" />
                  ) : (
                    <SymbolView
                      name="square.and.pencil"
                      size={17}
                      tintColorClassName="accent-primary"
                    />
                  )}
                  <AppText
                    numberOfLines={1}
                    className="min-w-0 flex-1 text-sm font-t3-medium text-foreground"
                  >
                    {project.title}
                  </AppText>
                  <SymbolView
                    name="chevron.right"
                    size={14}
                    tintColorClassName="accent-foreground-muted"
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View className="overflow-hidden rounded-2xl border border-border bg-card">
        <Pressable
          accessibilityRole="button"
          disabled={busyProjectId !== null}
          onPress={() => {
            closePhoneDrawer();
            navigation.dispatch(
              StackActions.replace("SettingsEnvironmentDetail", { environmentId }),
            );
          }}
          className="min-h-12 flex-row items-center gap-3 px-3.5 py-3 active:opacity-70"
        >
          <SymbolView name="gearshape" size={18} tintColorClassName="accent-foreground-muted" />
          <AppText className="min-w-0 flex-1 text-sm font-t3-medium text-foreground">
            <T>Manage companions</T>
          </AppText>
          <SymbolView name="chevron.right" size={14} tintColorClassName="accent-foreground-muted" />
        </Pressable>
      </View>
    </FitSheet>
  );
}
