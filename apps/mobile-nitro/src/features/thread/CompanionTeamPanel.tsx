import { useAtomValue } from "@effect/atom-react";
import {
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "../../state/threads.ts";
import {
  createCompanionChatOpener,
  mentionFailureMessage,
  openChatLabel,
  viewTaskLabel,
  quickQuestionLabel,
  quickQuestionPermission,
  runPanelCommand,
} from "./companionChat.ts";
import { waitForThreadShell } from "./composerLocalCommands.ts";
import { useOpenSideChat } from "./threadInspectorContext.ts";
import { randomUUID } from "../../platform/native.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useSubagentStop } from "./useSubagentStop.ts";
import {
  companionConversation,
  companionPose,
  companionStopTarget,
  type CompanionTarget,
} from "../../../../mobile/src/features/threads/companion-members.ts";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  companionNameFields,
  companionNicknameFields,
} from "@t3tools/client-runtime/companion-names";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  companionDialogue,
  isActiveCompanionTask,
  activeCompanionId,
  IROHA_COMPANION_ID,
  HARE_COMPANION_ID,
  IBUKI_COMPANION_ID,
  MARI_COMPANION_ID,
  isBuiltInCompanionId,
  type CompanionAssignment,
  type CompanionTeamLine,
  companionRelationship,
  companionRoster,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  AuthOrchestrationReadScope,
  type EnvironmentId,
  type ThreadId,
  type CompanionTeamCommand,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useState } from "react";
import { msg } from "gt-i18n";
import { type StackNavigationProp, useNavigation } from "nitro-ui-navigation";
import { Image, ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import iroha from "../../../../web/src/components/companion/iroha/idle.webp";
import irohaWorking from "../../../../web/src/components/companion/iroha/laptop.webp";
import irohaWaiting from "../../../../web/src/components/companion/iroha/waiting.webp";
import irohaSuccess from "../../../../web/src/components/companion/iroha/success.webp";
import irohaFailed from "../../../../web/src/components/companion/iroha/failed.webp";
import hare from "../../../../web/src/components/companion/hare/idle.webp";
import hareWorking from "../../../../web/src/components/companion/hare/tablet.webp";
import hareWaiting from "../../../../web/src/components/companion/hare/waiting.webp";
import hareSuccess from "../../../../web/src/components/companion/hare/success.webp";
import hareFailed from "../../../../web/src/components/companion/hare/failed.webp";
import ibuki from "../../../../web/src/components/companion/ibuki/idle.webp";
import ibukiWorking from "../../../../web/src/components/companion/ibuki/board.webp";
import ibukiWaiting from "../../../../web/src/components/companion/ibuki/waiting.webp";
import ibukiSuccess from "../../../../web/src/components/companion/ibuki/success.webp";
import ibukiFailed from "../../../../web/src/components/companion/ibuki/failed.webp";
import mari from "../../../../web/src/components/companion/mari/idle.webp";
import mariWorking from "../../../../web/src/components/companion/mari/board.webp";
import mariWaiting from "../../../../web/src/components/companion/mari/waiting.webp";
import mariSuccess from "../../../../web/src/components/companion/mari/success.webp";
import mariFailed from "../../../../web/src/components/companion/mari/failed.webp";
import { imageLoaderFor } from "../../ui/RemoteImage.tsx";
import { connectionAtomRuntime } from "../../connection/runtime.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import {
  environmentSession,
  useEnvironmentScope,
  serverEnvironment,
  readEnvironmentScope,
} from "../../state/server.ts";
import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import type { DetailRoutes } from "../../routes.ts";
import { prompt, showAlert } from "../../ui/uikit.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { ActionRow, ChoiceRow, ToggleRow, TextBlock } from "../settings/controls.tsx";
export type PortraitStatus = CompanionAssignment["status"] | "idle";

const openChat = createCompanionChatOpener({
  appAtomRegistry,
  environmentThreadDetails,
  environmentThreadShells,
  serverEnvironment,
  threadEnvironment,
  readEnvironmentScope,
  randomUUID,
  waitForThreadShell,
  alert: (title, message) => {
    void showAlert(title, message);
  },
  m: mNow,
});

type TeamProps = {
  environmentId: EnvironmentId;
  threadId: ThreadId | null;
  leadStatus?: PortraitStatus;
  draft?: boolean;
  sideChat?: boolean;
};
const previews = Atom.family((environmentId: EnvironmentId) =>
  connectionAtomRuntime
    .atom((get) => {
      const prepared = Option.getOrNull(
        get(environmentSession.preparedConnectionValueAtom(environmentId)),
      );
      return prepared ? companionApi(prepared).portraits() : Effect.never;
    })
    .pipe(Atom.setIdleTTL(60000)),
);
const builtIn = {
  [IROHA_COMPANION_ID]: {
    idle: iroha,
    coding: irohaWorking,
    waiting: irohaWaiting,
    success: irohaSuccess,
    failed: irohaFailed,
  },
  [HARE_COMPANION_ID]: {
    idle: hare,
    coding: hareWorking,
    waiting: hareWaiting,
    success: hareSuccess,
    failed: hareFailed,
  },
  [IBUKI_COMPANION_ID]: {
    idle: ibuki,
    coding: ibukiWorking,
    waiting: ibukiWaiting,
    success: ibukiSuccess,
    failed: ibukiFailed,
  },
  [MARI_COMPANION_ID]: {
    idle: mari,
    coding: mariWorking,
    waiting: mariWaiting,
    success: mariSuccess,
    failed: mariFailed,
  },
};
export function Portrait({
  id,
  name,
  avatar,
  avatarSize = 32,
  height = 112,
  environmentId,
  status,
}: {
  id: string;
  name: string;
  avatar?: boolean;
  avatarSize?: number;
  height?: number;
  environmentId: EnvironmentId;
  status: PortraitStatus;
}) {
  const theme = useTheme();
  const data = useAtomValue(previews(environmentId), (result) =>
    AsyncResult.getOrElse(result, () => null),
  );
  const action =
    status === "working"
      ? "coding"
      : status === "waiting"
        ? "waiting"
        : status === "completed"
          ? "success"
          : status === "failed"
            ? "failed"
            : "idle";
  const items = data?.portraits.filter((item) => item.companionId === id);
  const custom =
    items?.find((item) => item.action === action) ?? items?.find((item) => item.action === "idle");
  const source = custom?.preview.startsWith("data:image/")
    ? imageLoaderFor(custom.preview)
    : isBuiltInCompanionId(id)
      ? builtIn[id][action]
      : null;
  if (avatar)
    return (
      <View
        layout={{
          width: avatarSize,
          height: avatarSize,
          alignItems: "center",
          overflow: "hidden",
          borderWidth: 1,
        }}
        style={{
          cornerRadius: avatarSize / 2,
          background: theme.subtle,
          borderColor: theme.borderSubtle,
        }}
      >
        {source ? (
          <Image
            image={source}
            resizeMode="contain"
            layout={{
              width: (avatarSize * 43) / 32,
              height: (avatarSize * 65) / 32,
              flexShrink: 0,
            }}
          />
        ) : (
          <Text fontSize={avatarSize / 2} color={theme.foreground}>
            {Array.from(name)[0]}
          </Text>
        )}
      </View>
    );
  return source ? (
    <Image image={source} resizeMode="contain" layout={{ width: (height * 360) / 544, height }} />
  ) : null;
}
function NitroTeamBubble({
  line,
  active,
  right,
  theme,
}: {
  line: CompanionTeamLine;
  active: boolean;
  right: boolean;
  theme: ReturnType<typeof useTheme>;
}) {
  const user = line.author === null;
  const m = useMessages();
  return (
    <View
      layout={{
        alignSelf: right ? "flex-end" : "flex-start",
        maxWidth: "90%",
        paddingTop: 7,
        paddingBottom: 7,
        paddingLeft: 11,
        paddingRight: 11,
        borderWidth: 1,
      }}
      style={{
        background: user ? theme.subtle : active ? theme.threadSelected : theme.groupedCard,
        borderColor: active ? theme.primary : theme.borderSubtle,
        cornerRadius: 16,
        opacity: active || user ? 1 : 0.72,
      }}
    >
      <Text fontSize={11} color={theme.muted}>
        {line.author?.name ?? m(msg("You"))}
      </Text>
      <Text fontSize={14} color={theme.foreground}>
        {line.text}
      </Text>
    </View>
  );
}
function StopHelper({
  environmentId,
  task,
}: {
  environmentId: EnvironmentId;
  task: CompanionAssignment;
}) {
  const resolve = useMessages();
  const ref = { environmentId, threadId: task.threadId };
  const projection = useAtomValue(environmentThreadDetails.subagentsSourceAtom(ref));
  const stop = useSubagentStop({
    environmentId,
    ...companionStopTarget(task, projection?.subagents),
  });
  const theme = useTheme();
  return stop ? (
    <Pressable onPress={stop.onPress}>
      <Text fontSize={13} color={theme.foreground}>
        {resolve(msg({ context: "verb, confirm button" })`Stop`)}
      </Text>
    </Pressable>
  ) : null;
}

export function CompanionTeamPanel(props: TeamProps) {
  const write = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(props.environmentId, AuthProvidersManageScope);
  const read = useEnvironmentScope(props.environmentId, AuthOrchestrationReadScope);
  const canManage = write && manage && read;
  if (!read || (!canManage && (!props.threadId || props.draft || props.sideChat))) return null;
  return (
    <TeamPanel
      key={JSON.stringify([props.environmentId, props.threadId])}
      {...props}
      canManage={canManage}
    />
  );
}
function TeamPanel({
  environmentId,
  threadId,
  leadStatus = "idle",
  draft,
  sideChat,
  canManage,
}: TeamProps & { canManage: boolean }) {
  const openSideChat = useOpenSideChat();
  const prepared = useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId));
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const teamAtom = draft
    ? serverEnvironment.companionDirectory(environmentId)
    : canManage
      ? serverEnvironment.companionTeam(environmentId)(threadId)
      : serverEnvironment.companionRoster(environmentId)(threadId);
  const team = useAtomValue(teamAtom, (result) => AsyncResult.getOrElse(result, () => null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [chosen, setChosen] = useState<string>();
  const [target, select] = useState<CompanionTarget | null>(null);
  const expanded = canManage && target !== null;
  const m = useMessages();
  const theme = useTheme();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  if (!team || !settings?.companion?.enabled || Option.isNone(prepared)) return null;
  const run = (command: CompanionTeamCommand) => {
    if (busy || !canManage) return;
    setBusy(true);
    setError(null);
    void Effect.runPromise(
      runPanelCommand(prepared.value, command).pipe(
        provideAtomRuntime(appAtomRegistry, connectionAtomRuntime),
      ),
    ).then(
      (reason) => {
        if (reason) void showAlert(m(msg("Ask about this task")), m(mentionFailureMessage(reason)));
        else if (command.type === "mention") setQuestion("");
        setBusy(false);
      },
      () => {
        setBusy(false);
        if (command.type === "mention")
          void showAlert(m(msg("Ask about this task")), m(mentionFailureMessage("failed")));
        else setError(msg("Could not load or save changes. Try again."));
      },
    );
  };
  const revision = team.revision;
  const roster = companionRoster(settings);
  const lead = activeCompanionId(settings);
  const others = [...roster.keys()].filter((id) => id !== lead);
  const conversation = threadId ? companionConversation(settings, team, threadId, target) : null;
  const friend = others.find((id) => id === chosen) ?? others[0];
  if (!friend) return null;
  const relationship = companionRelationship(team, lead, friend);
  if (!threadId) {
    const renderName = (field: ReturnType<typeof companionNameFields>[number]) => {
      const title = m(field.title);
      return (
        <ChoiceRow
          key={field.key}
          title={title}
          description={field.value || m(msg`Default (${{ name: field.fallback }})`)}
          selected={false}
          disabled={busy}
          onPress={() => {
            void prompt({
              title,
              initialValue: field.value,
              confirmText: m(msg("Save")),
            }).then((value) => {
              if (value !== undefined) run(field.save(value.trim()));
            });
          }}
        />
      );
    };
    return (
      <>
        <GroupedSection title={m(msg("Character profiles"))}>
          {companionNicknameFields(team, roster).map(renderName)}
        </GroupedSection>
        <GroupedSection title={m(msg("Relationships"))}>
          <ToggleRow
            title={m(msg("Allow private conversations"))}
            value={team.privateChat}
            disabled={busy}
            onChange={(enabled) => run({ type: "privacy", enabled, revision })}
          />
          {others.map((id) => (
            <ActionRow
              key={id}
              title={roster.get(lead)!.name + " ↔ " + roster.get(id)!.name}
              icon={id === friend ? "checkmark" : "person"}
              onPress={() => setChosen(id)}
            />
          ))}
          {(
            [
              ["friends", m(msg("Friends"))],
              ["close", m(msg("More than friends"))],
              ["partners", m(msg("Partners"))],
            ] as const
          ).map(([kind, label]) => (
            <ActionRow
              key={kind}
              title={label}
              disabled={busy}
              icon={relationship.kind === kind ? "checkmark" : "circle"}
              onPress={() =>
                run({ type: "save", relationship: { ...relationship, kind }, revision })
              }
            />
          ))}
          {companionNameFields(team, relationship, roster).map(renderName)}
          <ToggleRow
            title={m(msg("Natural development"))}
            value={relationship.natural}
            disabled={busy}
            onChange={(natural) =>
              run({ type: "save", relationship: { ...relationship, natural }, revision })
            }
          />
          {team.privateChat && (
            <ToggleRow
              title={m(msg("Private conversations for this pair"))}
              value={relationship.privateChat}
              disabled={busy}
              onChange={(privateChat) =>
                run({ type: "save", relationship: { ...relationship, privateChat }, revision })
              }
            />
          )}
          {error && <TextBlock tone="danger" lines={[m(error)]} />}
        </GroupedSection>
      </>
    );
  }
  if (!conversation?.leadId) {
    if (!canManage) return null;
    const title = m(msg("Turn on companions for this thread"));
    return (
      <View layout={{ paddingLeft: 10, alignItems: "flex-start" }}>
        <Pressable
          layout={{
            minHeight: 38,
            justifyContent: "center",
            paddingLeft: 12,
            paddingRight: 12,
            borderWidth: 1,
          }}
          style={{
            cornerRadius: 19,
            background: theme.groupedCard,
            borderColor: theme.borderSubtle,
          }}
          onPress={() => navigation.push("ThreadCompanions", { environmentId, threadId })}
        >
          <Text fontSize={13} color={theme.secondary}>
            {title}
          </Text>
        </Pressable>
        {error && <TextBlock tone="danger" lines={[m(error)]} />}
      </View>
    );
  }
  const {
    helper,
    authors: cast,
    tasks,
    current,
    invited,
    leadId,
    task,
    choices,
    reason,
  } = conversation;
  if (!helper) {
    if (!canManage) return null;
    const author = cast[0]!;
    return (
      <Pressable
        onPress={() => navigation.push("ThreadCompanions", { environmentId, threadId })}
        onLongPress={() => navigation.push("ThreadCompanions", { environmentId, threadId })}
        layout={{ flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 10 }}
      >
        <Portrait
          environmentId={environmentId}
          id={author.id}
          name={author.name}
          status={leadStatus}
          height={draft ? 112 : 64}
        />
        <Text fontSize={13} color={theme.secondary}>
          {author.name}
        </Text>
      </Pressable>
    );
  }
  const { latest, speaker, lines } = companionDialogue(current);
  const name = roster.get(helper)?.name ?? helper;
  const chatEnabled = (id: string) => !draft && !sideChat && conversation.canChat(id);
  const childThreadId = task?.childThreadId;
  const showChoices = choices.length > 1 || (choices.length === 1 && choices[0]?.id !== task?.id);
  const choose = (next: CompanionTarget | null) => {
    setQuestion("");
    setError(null);
    select(next);
  };
  return (
    <View
      layout={{ gap: 8, padding: 8 }}
      style={{ background: theme.groupedCard, cornerRadius: 18 }}
    >
      <ScrollView
        showsHorizontalScrollIndicator={false}
        layout={{
          flex: undefined,
          flexDirection: "row",
          height: expanded || !latest.size ? 140 : 228,
        }}
      >
        <ScrollViewContent
          layout={{
            flexDirection: "row",
            gap: 8,
            width: cast.length === 2 ? "100%" : cast.length * 164,
          }}
        >
          {cast.map((author) => {
            const isLead = author.id === leadId;
            const active = speaker === author.id;
            const { count, status } = companionPose(tasks, author.id);
            const directChat =
              chatEnabled(author.id) && !(canManage && conversation.needsChoice(author.id));
            const speech = latest.get(author.id)?.text;
            const ask = () => {
              if (!canManage) {
                void showAlert(m(quickQuestionLabel(author.name)), m(quickQuestionPermission));
                return;
              }
              choose(expanded && author.id === helper ? null : conversation.pick(author.id));
            };
            return (
              <View key={author.id} layout={{ minWidth: 140, flex: 1 }}>
                <Pressable
                  layout={{ alignItems: "center", gap: 4 }}
                  onPress={() => {
                    if (isLead) {
                      if (canManage)
                        navigation.push("ThreadCompanions", { environmentId, threadId });
                      else
                        void showAlert(
                          m(msg("Manage companions")),
                          m(
                            msg(
                              "This connection does not have permission to manage the environment.",
                            ),
                          ),
                        );
                      return;
                    }
                    if (directChat)
                      void openChat({ environmentId, threadId }, author, openSideChat);
                    else ask();
                  }}
                >
                  <View
                    layout={{
                      alignItems: "center",
                      paddingLeft: 10,
                      paddingRight: 10,
                      borderWidth: 1,
                    }}
                    style={{
                      opacity: !isLead && speaker && !active ? 0.65 : 1,
                      cornerRadius: 14,
                      background: active ? theme.threadSelected : theme.groupedCard,
                      borderColor: active ? theme.primary : theme.groupedCard,
                    }}
                  >
                    <Portrait
                      id={author.id}
                      name={author.name}
                      environmentId={environmentId}
                      status={isLead ? leadStatus : (status ?? "idle")}
                    />
                    <Text fontSize={12} color={theme.foreground} numberOfLines={1}>
                      {isLead ? author.name : "@" + author.name}
                    </Text>
                    {count > 1 && (
                      <View
                        layout={{
                          position: "absolute",
                          left: 0,
                          top: 0,
                          minWidth: 24,
                          padding: 4,
                          alignItems: "center",
                        }}
                        style={{ background: theme.threadSelected, cornerRadius: 12 }}
                      >
                        <Text fontSize={13} color={theme.primary}>
                          {String(count)}
                        </Text>
                      </View>
                    )}
                  </View>
                  {!expanded && speech && (
                    <View
                      layout={{ alignSelf: "stretch", padding: 7, borderWidth: 1 }}
                      style={{
                        background: active ? theme.threadSelected : theme.subtle,
                        borderColor: active ? theme.primary : theme.borderSubtle,
                        cornerRadius: 14,
                      }}
                    >
                      <Text fontSize={13} color={theme.foreground} numberOfLines={4}>
                        {speech}
                      </Text>
                    </View>
                  )}
                </Pressable>
                {chatEnabled(author.id) && (
                  <Pressable
                    onPress={ask}
                    layout={{
                      position: "absolute",
                      right: 0,
                      top: 0,
                      width: 36,
                      height: 36,
                      justifyContent: "center",
                      alignItems: "center",
                      borderWidth: 1,
                    }}
                    style={{
                      cornerRadius: 18,
                      background: theme.subtle,
                      borderColor: theme.borderSubtle,
                    }}
                  >
                    <Icon name="bubble.left.and.bubble.right" size={17} color={theme.primary} />
                  </Pressable>
                )}
              </View>
            );
          })}
        </ScrollViewContent>
      </ScrollView>
      {expanded && (
        <View layout={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Text layout={{ flex: 1 }} fontSize={13} color={theme.secondary}>
            {reason ? m(mentionFailureMessage(reason)) : "@" + name}
          </Text>
          <Pressable onPress={() => choose(null)}>
            <Text fontSize={13} color={theme.primary}>
              {m(msg("Done"))}
            </Text>
          </Pressable>
        </View>
      )}
      {expanded && showChoices && (
        <ScrollView layout={{ flex: undefined, maxHeight: 120 }}>
          <ScrollViewContent layout={{ gap: 4 }}>
            {choices.map((choice) => (
              <Pressable
                key={choice.id}
                layout={{ padding: 8 }}
                style={{
                  background: task?.id === choice.id ? theme.threadSelected : theme.subtle,
                  cornerRadius: 10,
                }}
                onPress={() => {
                  if (!busy && task?.id !== choice.id)
                    choose({ leadId, helperId: helper, assignmentId: choice.id });
                }}
              >
                <Text fontSize={13} color={theme.foreground} numberOfLines={2}>
                  {choice.title || choice.id}
                </Text>
              </Pressable>
            ))}
          </ScrollViewContent>
        </ScrollView>
      )}
      {expanded && task && (task.runId || childThreadId) && (
        <View layout={{ gap: 4 }}>
          <Text fontSize={14} color={theme.foreground} numberOfLines={2}>
            {task.title || task.id}
          </Text>
          {!!task.progress && (
            <Text fontSize={13} color={theme.secondary} numberOfLines={3}>
              {task.progress}
            </Text>
          )}
        </View>
      )}
      {expanded && !reason && (
        <View layout={{ flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          {chatEnabled(helper) && choices.length <= 1 && (
            <Pressable
              onPress={() =>
                void openChat({ environmentId, threadId }, { id: helper, name }, openSideChat)
              }
            >
              <Text fontSize={13} color={theme.primary}>
                {m(openChatLabel)}
              </Text>
            </Pressable>
          )}
          {!invited.includes(helper) && (
            <Pressable
              onPress={() =>
                run({ type: "members", action: "invite", companionId: helper, threadId })
              }
            >
              <Text fontSize={13} color={theme.primary}>
                {m(msg`Keep ${{ name }} in this thread`)}
              </Text>
            </Pressable>
          )}
          {task && childThreadId && (
            <Pressable
              onPress={() =>
                openSideChat({ environmentId, threadId: childThreadId }, task.title || task.id)
              }
            >
              <Text fontSize={13} color={theme.primary}>
                {m(viewTaskLabel)}
              </Text>
            </Pressable>
          )}
          {task && isActiveCompanionTask(task) && (
            <StopHelper key={task.id} environmentId={environmentId} task={task} />
          )}
        </View>
      )}
      {expanded && lines.length > 0 && (
        <ScrollView key={task?.id} layout={{ flex: undefined, maxHeight: 168 }}>
          <ScrollViewContent layout={{ gap: 6 }}>
            {lines.map((line) => (
              <NitroTeamBubble
                key={line.kind + line.at + line.author?.id}
                line={line}
                active={line === lines.at(-1)}
                right={line.author?.id !== helper}
                theme={theme}
              />
            ))}
          </ScrollViewContent>
        </ScrollView>
      )}
      {expanded && !reason && (
        <Pressable
          onPress={() => {
            if (!busy)
              void prompt({
                title: "@" + name + (task?.title ? " · " + task.title : ""),
                initialValue: question,
                confirmText: m(msg("Send")),
              }).then((text) => {
                if (!text?.trim()) return;
                setQuestion(text.trim());
                if (text.trim().length > 500) {
                  setError(msg("Shorten your question to 500 characters or fewer."));
                  return;
                }
                // The team can change while the native prompt is open.
                const latestSettings = appAtomRegistry.get(
                  serverEnvironment.settingsValueAtom(environmentId),
                );
                const latestTeam = AsyncResult.getOrElse(appAtomRegistry.get(teamAtom), () => null);
                const latest =
                  latestSettings && latestTeam
                    ? companionConversation(latestSettings, latestTeam, threadId, target)
                    : null;
                if (!latest || latest.reason) {
                  void showAlert(
                    m(msg("Ask about this task")),
                    m(mentionFailureMessage(latest?.reason ?? "task_unavailable")),
                  );
                  return;
                }
                run({
                  type: "mention",
                  threadId,
                  helperId: helper,
                  assignmentId: task?.id ?? null,
                  text: text.trim(),
                });
              });
          }}
        >
          <Text fontSize={14} color={theme.foreground}>
            {m(msg("Ask about this task"))}
          </Text>
        </Pressable>
      )}
      {error && (
        <Text fontSize={12} color={theme.secondary}>
          {m(error)}
        </Text>
      )}
    </View>
  );
}
