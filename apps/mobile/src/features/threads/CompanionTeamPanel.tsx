import { useAtomValue } from "@effect/atom-react";
import { deriveThreadSubagentsOverview } from "@t3tools/client-runtime/state/thread-subagents";
import { environmentThreadDetails, environmentThreadShells } from "../../state/threads";
import { useSubagentStop } from "./useSubagentStop";
import { companionConversation, companionPose } from "./companion-members";
import { useTeamTarget } from "./companion-target";
import {
  companionChatTitle,
  mentionFailureMessage,
  openChatLabel,
  quickQuestionLabel,
  quickQuestionPermission,
  runPanelCommand,
  sideChatAuthor,
} from "../../../../mobile-nitro/src/features/thread/companionChat";
import { useCompanionChat } from "./useCompanionChat";
import {
  companionNameFields,
  companionNicknameFields,
} from "@t3tools/client-runtime/companion-names";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  companionDialogue,
  activeCompanionId,
  companionRelationship,
  companionRoster,
  type EnvironmentId,
  type ThreadId,
  type CompanionTeamCommand,
  type CompanionTeamLine,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { useNavigation } from "@react-navigation/native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { use, useRef, useState } from "react";
import { PhoneWorkspaceContext } from "./PhoneWorkspace";
import { msg, T, useGT, useMessages } from "gt-react-native";
import { View, ScrollView, Pressable } from "react-native";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { Button } from "../../components/ui/Button";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { alert, prompt } from "../../components/ui/Dialog";
import { SettingsRow } from "../settings/components/SettingsRow";
import { SettingsSection } from "../settings/components/SettingsSection";
import { SettingsSwitchRow } from "../settings/components/SettingsSwitchRow";
import {
  MobileCompanion,
  CompanionAvatar,
  MobileCompanionPackButton,
  ThreadCompanion,
  useTeamAccess,
} from "./MobileCompanion";
type TeamProps = { environmentId: EnvironmentId; thread: EnvironmentThreadShell | null };
function MobileTeamBubble({
  line,
  active,
  right,
}: {
  line: CompanionTeamLine;
  active: boolean;
  right: boolean;
}) {
  return (
    <View
      className={[
        "max-w-[92%] rounded-2xl border px-3 py-2",
        right ? "self-end rounded-tr-sm" : "self-start rounded-tl-sm",
        active ? "border-primary/40 bg-primary/10" : "border-border/60 bg-muted/50",
      ].join(" ")}
    >
      <AppText className="text-2xs font-t3-medium text-foreground-muted">
        {line.author?.name ?? <T>You</T>}
      </AppText>
      <AppText className="text-sm leading-snug text-foreground">{line.text}</AppText>
    </View>
  );
}

export function QuickQuestionButton(props: {
  name: string;
  canManage: boolean;
  onPress: () => void;
}) {
  const m = useMessages();
  const label = m(quickQuestionLabel(props.name));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={props.canManage ? props.onPress : () => alert(label, m(quickQuestionPermission))}
      hitSlop={5}
      className="absolute right-0 top-0 size-8 items-center justify-center rounded-full border border-border bg-card active:opacity-70"
    >
      <SymbolView
        name="bubble.left.and.bubble.right"
        size={16}
        tintColorClassName="accent-primary"
      />
    </Pressable>
  );
}
function StopHelper({
  environmentId,
  threadId,
  childThreadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  childThreadId: ThreadId;
}) {
  const ref = { environmentId, threadId };
  const resolve = useMessages();
  const projection = useAtomValue(environmentThreadDetails.subagentsSourceAtom(ref));
  const shells = useAtomValue(environmentThreadShells.descendantSubagentsAtom(ref));
  const overview = deriveThreadSubagentsOverview({
    currentThreadId: threadId,
    projection,
    shells,
    resolve,
  });
  const row = overview.rows.find((item) => item.childThreadId === childThreadId);
  const stop = useSubagentStop({
    environmentId,
    subagent: row?.rawSubagent ?? row?.subagent ?? null,
    stopTarget: row?.stopTarget ?? null,
  });
  const gt = useGT();
  return stop ? (
    <Button
      size="compact"
      label={gt({ context: "verb, confirm button" })`Stop`}
      disabled={stop.disabled}
      onPress={stop.onPress}
    />
  ) : null;
}

export function CompanionTeamPanel(props: TeamProps) {
  const { read, canManage } = useTeamAccess(props.environmentId);
  const phone = use(PhoneWorkspaceContext);
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(props.environmentId));
  if (props.thread?.lineage.sideChat && props.thread.lineage.companionId) {
    const author = sideChatAuthor(props.thread, settings);
    if (phone || !author) return null;
    return (
      <View className="flex-row items-center gap-2 px-3">
        <CompanionAvatar environmentId={props.environmentId} author={author} action="idle" />
        <AppText className="shrink font-t3-medium text-sm text-foreground-muted" numberOfLines={1}>
          {author.name}
        </AppText>
      </View>
    );
  }
  if (!read || (!canManage && (!props.thread || phone || props.thread.lineage.sideChat)))
    return null;
  return <TeamPanel {...props} canManage={canManage} />;
}
function TeamPanel({ environmentId, thread, canManage }: TeamProps & { canManage: boolean }) {
  const threadId = thread?.id ?? null;
  const openChat = useCompanionChat();
  const prepared = useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId));
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const team = useAtomValue(
    canManage
      ? serverEnvironment.companionTeam(environmentId)(threadId)
      : serverEnvironment.companionRoster(environmentId)(threadId),
    (result) => AsyncResult.getOrElse(result, () => null),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string>();
  const { helperId: target, toggle } = useTeamTarget(environmentId, threadId);
  const expanded = canManage && target !== null;
  const dialogue = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const followDialogue = useRef(true);
  const phone = use(PhoneWorkspaceContext);
  const navigation = useNavigation();
  const m = useMessages();
  const gt = useGT();
  const keyboard = useKeyboardState((state) => state.isVisible);
  const [question, setQuestion] = useState("");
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
        if (reason) alert(m(mentionFailureMessage(reason)));
        else if (command.type === "mention")
          setQuestion((previous) => (previous === command.text ? "" : previous));
        setBusy(false);
      },
      () => {
        setBusy(false);
        if (command.type === "mention") alert(m(mentionFailureMessage("failed")));
        else setError(msg("Could not load or save changes. Try again."));
      },
    );
  };
  const revision = team.revision;
  const roster = companionRoster(settings);
  const lead = activeCompanionId(settings);
  const others = [...roster.keys()].filter((id) => id !== lead);
  const conversation = threadId
    ? companionConversation(settings, team, threadId, target ?? undefined)
    : null;
  const friend = others.find((id) => id === chosen) ?? others[0];
  if (!friend) return null;
  const relationship = companionRelationship(team, lead, friend);
  const warning = error ? <AppText className="text-sm text-destructive">{m(error)}</AppText> : null;
  if (!thread || !threadId) {
    const renderName = (field: ReturnType<typeof companionNameFields>[number]) => {
      const label = m(field.title);
      return (
        <SettingsRow
          key={field.key}
          icon="square.and.pencil"
          label={label}
          value={field.value || gt`Default (${{ name: field.fallback }})`}
          disabled={busy}
          onPress={() =>
            prompt({
              title: label,
              placeholder: field.fallback,
              initialValue: field.value,
              confirmText: gt`Save`,
              onConfirm: (value) => run(field.save(value.trim())),
            })
          }
        />
      );
    };
    return (
      <>
        <SettingsSection title={gt`Character profiles`}>
          {companionNicknameFields(team, roster).map(renderName)}
        </SettingsSection>
        <SettingsSection title={gt`Relationships`}>
          <SettingsSwitchRow
            icon="pin"
            label={gt`Allow private conversations`}
            value={team.privateChat}
            onValueChange={(enabled) => run({ type: "privacy", enabled, revision })}
          />
          <View className="gap-2 p-3">
            <AppText>
              {roster.get(lead)?.name} ↔ {roster.get(friend)?.name}
            </AppText>
            <View className="flex-row flex-wrap gap-2">
              {others.map((id) => (
                <Button
                  key={id}
                  size="compact"
                  label={roster.get(id)!.name}
                  onPress={() => setChosen(id)}
                />
              ))}
            </View>
            <View className="flex-row flex-wrap gap-2">
              {(
                [
                  ["friends", gt`Friends`],
                  ["close", gt`More than friends`],
                  ["partners", gt`Partners`],
                ] as const
              ).map(([kind, label]) => (
                <Button
                  key={kind}
                  size="compact"
                  label={(relationship.kind === kind ? "✓ " : "") + label}
                  disabled={busy}
                  onPress={() =>
                    run({ type: "save", relationship: { ...relationship, kind }, revision })
                  }
                />
              ))}
            </View>
            <AppText>{relationship.description}</AppText>
            {warning}
          </View>
          {companionNameFields(team, relationship, roster).map(renderName)}
          <SettingsSwitchRow
            icon="pin"
            label={gt`Natural development`}
            value={relationship.natural}
            onValueChange={(natural) =>
              run({ type: "save", relationship: { ...relationship, natural }, revision })
            }
          />
          {team.privateChat && (
            <SettingsSwitchRow
              icon="pin"
              label={gt`Private conversations for this pair`}
              value={relationship.privateChat}
              onValueChange={(privateChat) =>
                run({ type: "save", relationship: { ...relationship, privateChat }, revision })
              }
            />
          )}
        </SettingsSection>
      </>
    );
  }
  if (!conversation?.leadId) {
    if (!canManage) return null;
    return (
      <View className="items-start px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Turn on companions for this thread`}
          onPress={() => navigation.navigate("ThreadCompanions", { environmentId, threadId })}
          className="min-h-10 flex-row items-center gap-1.5 rounded-full border border-border bg-card px-3 active:opacity-70"
        >
          <SymbolView
            name="person.badge.plus"
            size={15}
            tintColorClassName="accent-foreground-muted"
          />
          <AppText className="font-t3-medium text-xs text-foreground-muted">
            <T>Turn on companions for this thread</T>
          </AppText>
        </Pressable>
        {warning}
      </View>
    );
  }
  const { helper, authors: cast, relevant, tasks, current, invited, leadId } = conversation;
  if (!helper) {
    if (!canManage || phone || keyboard) return null;
    return (
      <View className="flex-row items-center gap-2 px-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Manage companions`}
          onPress={() => navigation.navigate("ThreadCompanions", { environmentId, threadId })}
          className="flex-row items-center gap-2 active:opacity-70"
        >
          <ThreadCompanion thread={thread} author={cast[0]!} height={72} />
          <AppText className="font-t3-medium text-sm text-foreground-muted">
            {cast[0]!.name}
          </AppText>
        </Pressable>
        <MobileCompanionPackButton
          environmentId={environmentId}
          threadId={threadId}
          companionId={cast[0]!.id}
          compact
        />
      </View>
    );
  }
  if (phone && !expanded) return null;
  const { latest, speaker } = companionDialogue(current);
  const { lines } = companionDialogue(relevant);
  const name = roster.get(helper)!.name;
  const chatEnabled = (id: string) => !thread.lineage.sideChat && conversation.canChat(id);
  const working = relevant.findLast(
    (task) => !task.settled && (task.status === "working" || task.status === "waiting"),
  );
  return (
    <View className="gap-2 rounded-2xl border border-border/60 bg-background px-2 py-2">
      {phone && (
        <View className="flex-row items-center justify-between gap-2 px-1">
          <AppText className="text-xs font-t3-medium text-foreground-muted" numberOfLines={1}>
            {"@" + name}
          </AppText>
          <Button size="compact" label={gt`Done`} onPress={() => toggle(helper)} />
        </View>
      )}
      {!phone && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ width: cast.length === 2 ? "100%" : cast.length * 164, gap: 8 }}
        >
          {cast.map((author) => {
            const isLead = author.id === leadId;
            const ask = () => {
              followDialogue.current = true;
              toggle(author.id);
            };
            const active = speaker === author.id;
            const speech = latest.get(author.id)?.text;
            const { action, at } = companionPose(tasks, author.id);
            return (
              <View key={author.id} className="min-w-36 flex-1">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isLead
                      ? gt`Manage companions`
                      : m(
                          chatEnabled(author.id)
                            ? companionChatTitle(author.name)
                            : quickQuestionLabel(author.name),
                        )
                  }
                  className="items-center gap-1"
                  onPress={() => {
                    if (isLead) {
                      if (canManage)
                        navigation.navigate("ThreadCompanions", { environmentId, threadId });
                      else
                        alert(
                          gt`Manage companions`,
                          gt`This connection does not have permission to manage the environment.`,
                        );
                    } else if (chatEnabled(author.id))
                      openChat({ environmentId, threadId }, author);
                    else ask();
                  }}
                >
                  <View
                    className={[
                      "min-h-9 items-center justify-center rounded-2xl border px-3 py-1",
                      active ? "border-primary/40 bg-primary/10" : "border-transparent",
                      !isLead && speaker && !active ? "opacity-65" : "",
                    ].join(" ")}
                  >
                    {!keyboard &&
                      (isLead ? (
                        <ThreadCompanion thread={thread} author={author} height={112} />
                      ) : (
                        <MobileCompanion
                          author={author}
                          environmentId={environmentId}
                          height={112}
                          action={action}
                          completedAt={at}
                        />
                      ))}
                    <AppText
                      className="max-w-28 text-center text-xs font-t3-medium"
                      numberOfLines={1}
                    >
                      {isLead ? author.name : "@" + author.name}
                    </AppText>
                  </View>
                  {!expanded && speech && (
                    <View
                      className={[
                        "self-stretch rounded-2xl border px-2.5 py-2",
                        active ? "border-primary/35 bg-primary/10" : "border-border/70 bg-muted/50",
                      ].join(" ")}
                    >
                      <AppText
                        className="text-sm leading-snug text-foreground"
                        numberOfLines={keyboard ? 1 : 4}
                      >
                        {speech}
                      </AppText>
                    </View>
                  )}
                </Pressable>
                {chatEnabled(author.id) && (
                  <QuickQuestionButton name={author.name} canManage={canManage} onPress={ask} />
                )}
              </View>
            );
          })}
        </ScrollView>
      )}
      {expanded && (
        <View className="flex-row flex-wrap items-center gap-2">
          {chatEnabled(helper) && (
            <Button
              size="compact"
              label={m(openChatLabel)}
              onPress={() => openChat({ environmentId, threadId }, { id: helper, name })}
            />
          )}
          {!invited.includes(helper) && (
            <Button
              size="compact"
              label={gt`Keep ${{ name }} in this thread`}
              disabled={busy}
              onPress={() =>
                run({ type: "members", action: "invite", companionId: helper, threadId })
              }
            />
          )}
          {working?.childThreadId && (
            <StopHelper
              environmentId={environmentId}
              threadId={threadId}
              childThreadId={working.childThreadId}
            />
          )}
        </View>
      )}
      {expanded && lines.length > 0 && (
        <ScrollView
          ref={dialogue}
          style={{ maxHeight: keyboard ? 94 : 168 }}
          contentContainerStyle={{ gap: 6 }}
          nestedScrollEnabled
          scrollEventThrottle={100}
          onScroll={({ nativeEvent: { contentSize, contentOffset, layoutMeasurement } }) => {
            followDialogue.current =
              contentSize.height - contentOffset.y - layoutMeasurement.height < 24;
          }}
          onContentSizeChange={() => {
            if (followDialogue.current) dialogue.current?.scrollToEnd({ animated: false });
          }}
        >
          {lines.map((line) => (
            <MobileTeamBubble
              key={line.kind + line.at + line.author?.id}
              line={line}
              active={line === lines.at(-1)}
              right={line.author?.id !== helper}
            />
          ))}
        </ScrollView>
      )}
      {expanded && (
        <View className="flex-row items-center gap-2">
          <AppTextInput
            className="flex-1"
            maxLength={500}
            placeholder={"@" + name}
            value={question}
            onChangeText={setQuestion}
          />
          <Button
            size="compact"
            label={gt`Send`}
            loading={busy}
            disabled={!question.trim()}
            onPress={() => {
              run({ type: "mention", threadId, helperId: helper, text: question });
            }}
          />
        </View>
      )}
      {warning}
    </View>
  );
}
