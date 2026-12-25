import { useAtomValue } from "@effect/atom-react";
import { companionRoster, ThreadId } from "@t3tools/contracts";
import { msg } from "gt-i18n";
import { useState } from "react";
import { type StackNavigationProp, useNavigation, useRoute } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";

import {
  companionLineup,
  type CompanionLineupEntry,
  type MemberCommand,
} from "../../../../mobile/src/features/threads/companion-members.ts";
import { useMessages } from "../../i18n/messages.ts";
import { openAppLink, openNewChatWithDraft } from "../../navigation/rootNavigation.ts";
import { randomUUID } from "../../platform/native.ts";
import type { DetailRoutes } from "../../routes.ts";
import { beginNewChat, selectNewChatProject } from "../../state/newChat.ts";
import { environmentProjects } from "../../state/threads.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { impactHaptic, showAlert } from "../../ui/uikit.ts";
import { companionDirectoryAtom, saveCompanionMember } from "./CompanionSidebar.tsx";
import { Portrait } from "./CompanionTeamPanel.tsx";

function chunkPairs<T>(items: readonly T[]): ReadonlyArray<readonly [T, T | undefined]> {
  const rows: Array<readonly [T, T | undefined]> = [];
  for (let index = 0; index < items.length; index += 2) {
    rows.push([items[index]!, items[index + 1]]);
  }
  return rows;
}

function NitroLineupCard({
  environmentId,
  entry,
  companionsOff,
  busy,
  onSelectLead,
  onToggleHelper,
}: {
  readonly environmentId: DetailRoutes["ThreadCompanions"]["environmentId"];
  readonly entry: CompanionLineupEntry;
  readonly companionsOff: boolean;
  readonly busy: boolean;
  readonly onSelectLead: (entry: CompanionLineupEntry) => void;
  readonly onToggleHelper: (entry: CompanionLineupEntry) => void;
}) {
  const m = useMessages();
  const theme = useTheme();
  const isHelper = entry.invited || entry.working;

  const helperLabel =
    entry.helperAction === "remove"
      ? entry.working
        ? m(msg("Leave after task"))
        : m(msg("Remove"))
      : entry.working
        ? m(msg("Keep"))
        : m(msg("Invite"));

  return (
    <View
      layout={{ flex: 1, borderWidth: 1, padding: 8, gap: 8 }}
      style={{
        cornerRadius: 16,
        background: entry.isLead ? theme.threadSelected : theme.groupedCard,
        borderColor: entry.isLead ? theme.primary : isHelper ? theme.primary : theme.borderSubtle,
      }}
    >
      <Pressable
        onPress={() => {
          if (!busy && !entry.isLead) onSelectLead(entry);
        }}
        layout={{ alignItems: "center", gap: 6 }}
      >
        <View
          layout={{
            width: "100%",
            height: 92,
            alignItems: "center",
            overflow: "hidden",
            paddingTop: 4,
          }}
          style={{
            cornerRadius: 12,
            background: theme.subtle,
            opacity: companionsOff ? 0.55 : 1,
          }}
        >
          <Portrait
            id={entry.id}
            name={entry.name}
            environmentId={environmentId}
            height={142}
            status={entry.working ? "working" : "waiting"}
          />
        </View>
        <Text fontSize={14} fontWeight="semibold" color={theme.foreground} numberOfLines={1}>
          {entry.name}
        </Text>
      </Pressable>

      <View layout={{ minHeight: 32, alignItems: "center", justifyContent: "center" }}>
        {entry.isLead ? (
          <View layout={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="star.fill" size={12} color={theme.primary} />
            <Text fontSize={12} fontWeight="medium" color={theme.primary}>
              {m(msg("Lead companion"))}
            </Text>
          </View>
        ) : entry.helperAction ? (
          <Pressable
            onPress={() => {
              if (!busy) onToggleHelper(entry);
            }}
            layout={{
              width: "100%",
              minHeight: 32,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              borderWidth: 1,
              paddingLeft: 10,
              paddingRight: 10,
            }}
            style={{
              cornerRadius: 16,
              background: entry.helperAction === "remove" ? theme.subtle : theme.secondaryButton,
              borderColor: theme.borderSubtle,
              opacity: busy ? 0.5 : 1,
            }}
          >
            <Icon
              name={entry.helperAction === "remove" ? "minus" : "plus"}
              size={12}
              color={entry.helperAction === "remove" ? theme.danger : theme.foreground}
            />
            <Text
              fontSize={12}
              fontWeight="medium"
              numberOfLines={1}
              color={entry.helperAction === "remove" ? theme.danger : theme.foreground}
            >
              {helperLabel}
            </Text>
          </Pressable>
        ) : (
          <Text fontSize={12} color={theme.muted}>
            {m(msg("Tap to lead"))}
          </Text>
        )}
      </View>
    </View>
  );
}

export function ThreadCompanionsSheet() {
  const m = useMessages();
  const theme = useTheme();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const { environmentId, threadId } = useRoute().params as DetailRoutes["ThreadCompanions"];
  const data = useAtomValue(companionDirectoryAtom(environmentId));
  const [busy, setBusy] = useState(false);

  const lineup = data ? companionLineup(data.settings, data.team, threadId) : null;
  const leadId = lineup?.leadId ?? null;
  const rows = lineup ? chunkPairs(lineup.entries) : [];

  const runMemberCommand = (command: MemberCommand) => {
    if (busy) return;
    setBusy(true);
    impactHaptic();
    void saveCompanionMember(environmentId, command)
      .catch(() => {
        void showAlert(m(msg("Could not load or save changes. Try again.")), "");
      })
      .finally(() => setBusy(false));
  };

  return (
    <ScrollPage gap={14} paddingTop={12} paddingBottom={28} paddingHorizontal={16}>
      {!lineup ? (
        <View layout={{ alignItems: "center", paddingTop: 24, paddingBottom: 24 }}>
          <Text fontSize={14} color={theme.muted}>
            {m(msg("Connect this environment to manage companions."))}
          </Text>
        </View>
      ) : (
        <>
          {!leadId ? (
            <View
              layout={{ padding: 12, borderWidth: 1 }}
              style={{
                cornerRadius: 14,
                background: theme.subtle,
                borderColor: theme.borderSubtle,
              }}
            >
              <Text fontSize={12} color={theme.muted} numberOfLines={0}>
                {m(
                  msg("Companions are off for this thread. Tap a companion to make them the lead."),
                )}
              </Text>
            </View>
          ) : null}

          <View layout={{ gap: 10 }}>
            {rows.map(([left, right]) => (
              <View key={left.id} layout={{ flexDirection: "row", gap: 10 }}>
                <NitroLineupCard
                  environmentId={environmentId}
                  entry={left}
                  companionsOff={!leadId}
                  busy={busy}
                  onSelectLead={(entry) =>
                    runMemberCommand({
                      type: "members",
                      threadId,
                      action: "lead",
                      companionId: entry.id,
                    })
                  }
                  onToggleHelper={(entry) => {
                    if (!entry.helperAction) return;
                    runMemberCommand({
                      type: "members",
                      threadId,
                      action: entry.helperAction,
                      companionId: entry.id,
                    });
                  }}
                />
                {right ? (
                  <NitroLineupCard
                    environmentId={environmentId}
                    entry={right}
                    companionsOff={!leadId}
                    busy={busy}
                    onSelectLead={(entry) =>
                      runMemberCommand({
                        type: "members",
                        threadId,
                        action: "lead",
                        companionId: entry.id,
                      })
                    }
                    onToggleHelper={(entry) => {
                      if (!entry.helperAction) return;
                      runMemberCommand({
                        type: "members",
                        threadId,
                        action: entry.helperAction,
                        companionId: entry.id,
                      });
                    }}
                  />
                ) : (
                  <View layout={{ flex: 1 }} />
                )}
              </View>
            ))}
          </View>

          <View
            layout={{ borderWidth: 1 }}
            style={{
              cornerRadius: 16,
              background: theme.groupedCard,
              borderColor: theme.borderSubtle,
            }}
          >
            <Pressable
              onPress={() => {
                if (busy) return;
                navigation.goBack();
                openAppLink({ kind: "settings", screen: { name: "Environment", environmentId } });
              }}
              layout={{
                minHeight: 46,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            >
              <Icon name="gearshape" size={17} color={theme.muted} />
              <Text fontSize={14} fontWeight="medium" color={theme.foreground} layout={{ flex: 1 }}>
                {m(msg("Manage companions"))}
              </Text>
              <Icon name="chevron.right" size={14} color={theme.muted} />
            </Pressable>

            {leadId ? (
              <>
                <View
                  layout={{ height: 1, marginLeft: 14, marginRight: 14 }}
                  style={{ background: theme.borderSubtle }}
                />
                <Pressable
                  onPress={() =>
                    runMemberCommand({
                      type: "members",
                      threadId,
                      action: "disable",
                      companionId: leadId,
                    })
                  }
                  layout={{
                    minHeight: 46,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingLeft: 14,
                    paddingRight: 14,
                  }}
                >
                  <Icon name="person.fill.xmark" size={17} color={theme.danger} />
                  <Text fontSize={14} fontWeight="medium" color={theme.danger} layout={{ flex: 1 }}>
                    {m(msg("Turn off companions for this thread"))}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </>
      )}
    </ScrollPage>
  );
}

export function CompanionActionsSheet() {
  const m = useMessages();
  const theme = useTheme();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const { environmentId, companionId, projectIds } = useRoute()
    .params as DetailRoutes["CompanionActions"];
  const data = useAtomValue(companionDirectoryAtom(environmentId));
  const allProjects = useAtomValue(environmentProjects.projectsAtom);
  const [busy, setBusy] = useState(false);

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

  const startWithProject = async (project: (typeof projects)[number]) => {
    if (busy) return;
    setBusy(true);
    impactHaptic();
    const threadId = ThreadId.make(randomUUID());
    try {
      await saveCompanionMember(environmentId, {
        type: "members",
        threadId,
        action: "lead",
        companionId,
      });
      navigation.goBack();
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
    <ScrollPage gap={14} paddingTop={12} paddingBottom={28} paddingHorizontal={16}>
      <View
        layout={{ alignItems: "center", gap: 6, padding: 12, borderWidth: 1 }}
        style={{
          cornerRadius: 16,
          background: theme.subtle,
          borderColor: theme.borderSubtle,
        }}
      >
        <View layout={{ height: 112, alignItems: "center", overflow: "hidden" }}>
          <Portrait
            id={companionId}
            name={name}
            environmentId={environmentId}
            height={168}
            status="waiting"
          />
        </View>
        <Text fontSize={16} fontWeight="semibold" color={theme.foreground}>
          {name}
        </Text>
      </View>

      {projects.length > 0 ? (
        <View layout={{ gap: 8 }}>
          <Text fontSize={12} fontWeight="medium" color={theme.muted}>
            {m(msg`New thread with ${{ name }}`)}
          </Text>
          <View
            layout={{ borderWidth: 1 }}
            style={{
              cornerRadius: 16,
              background: theme.groupedCard,
              borderColor: theme.borderSubtle,
            }}
          >
            {projects.map((project, index) => (
              <View key={project.id}>
                {index > 0 ? (
                  <View
                    layout={{ height: 1, marginLeft: 14, marginRight: 14 }}
                    style={{ background: theme.borderSubtle }}
                  />
                ) : null}
                <Pressable
                  onPress={() => void startWithProject(project)}
                  layout={{
                    minHeight: 46,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingLeft: 14,
                    paddingRight: 14,
                  }}
                >
                  <Icon name="square.and.pencil" size={16} color={theme.primary} />
                  <Text
                    fontSize={14}
                    fontWeight="medium"
                    color={theme.foreground}
                    numberOfLines={1}
                    layout={{ flex: 1 }}
                  >
                    {project.title}
                  </Text>
                  <Icon name="chevron.right" size={14} color={theme.muted} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View
        layout={{ borderWidth: 1 }}
        style={{
          cornerRadius: 16,
          background: theme.groupedCard,
          borderColor: theme.borderSubtle,
        }}
      >
        <Pressable
          onPress={() => {
            if (busy) return;
            navigation.goBack();
            openAppLink({ kind: "settings", screen: { name: "Environment", environmentId } });
          }}
          layout={{
            minHeight: 46,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingLeft: 14,
            paddingRight: 14,
          }}
        >
          <Icon name="gearshape" size={17} color={theme.muted} />
          <Text fontSize={14} fontWeight="medium" color={theme.foreground} layout={{ flex: 1 }}>
            {m(msg("Manage companions"))}
          </Text>
          <Icon name="chevron.right" size={14} color={theme.muted} />
        </Pressable>
      </View>
    </ScrollPage>
  );
}
