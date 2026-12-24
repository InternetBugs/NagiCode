import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  companionDialogue,
  activeCompanionId,
  companionRelationship,
  companionRoster,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  AuthOrchestrationReadScope,
  type EnvironmentId,
  type CompanionTeamCommand,
  type CompanionTeamLine,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { useKeyboardState } from "react-native-keyboard-controller";
import { useRef, useState } from "react";
import { T, useGT } from "gt-react-native";
import { View, ScrollView, Pressable } from "react-native";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession, useEnvironmentScope } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { Button } from "../../components/ui/Button";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { SettingsSection } from "../settings/components/SettingsSection";
import { SettingsSwitchRow } from "../settings/components/SettingsSwitchRow";
import { MobileCompanion, ThreadCompanion } from "./MobileCompanion";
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

export function useTeamAccess(environmentId: EnvironmentId) {
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const read = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  return write && manage && read;
}
export function CompanionTeamPanel(props: TeamProps) {
  const enabled = useTeamAccess(props.environmentId);
  return enabled ? <TeamPanel {...props} /> : null;
}
function TeamPanel({ environmentId, thread }: TeamProps) {
  const threadId = thread?.id ?? null;
  const prepared = useAtomValue(environmentSession.preparedConnectionValueAtom(environmentId));
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const team = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId), (result) =>
    AsyncResult.getOrElse(result, () => null),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [target, setTarget] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const dialogue = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const followDialogue = useRef(true);
  const gt = useGT();
  const keyboard = useKeyboardState((state) => state.isVisible);
  const [question, setQuestion] = useState("");
  if (!team || !settings?.companion?.enabled || Option.isNone(prepared)) return null;
  const run = (command: CompanionTeamCommand) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    void Effect.runPromise(
      companionApi(prepared.value)
        .team(command)
        .pipe(provideAtomRuntime(appAtomRegistry, connectionAtomRuntime)),
    ).then(
      () => {
        if (command.type === "mention")
          setQuestion((previous) => (previous === command.text ? "" : previous));
        setBusy(false);
      },
      () => {
        setBusy(false);
        setError(true);
      },
    );
  };
  const revision = team.revision;
  const roster = companionRoster(settings);
  const lead = activeCompanionId(settings);
  const others = [...roster.keys()].filter((id) => id !== lead);
  const tasks = team.assignments.filter((task) => task.status !== "cancelled");
  const helpers = [...new Map(tasks.map((task) => [task.helper.id, task.helper])).values()];
  const helper = threadId
    ? expanded && helpers.some((item) => item.id === target)
      ? target
      : tasks.at(-1)?.helper.id
    : (others.find((id) => id === target) ?? others[0]);
  if (!helper) return null;
  const relationship = companionRelationship(team, lead, helper);
  const warning = error ? (
    <AppText>
      <T>Could not load or save changes. Try again.</T>
    </AppText>
  ) : null;
  if (!thread || !threadId)
    return (
      <SettingsSection title={gt`Relationships`}>
        <SettingsSwitchRow
          icon="pin"
          label={gt`Allow private conversations`}
          value={team.privateChat}
          onValueChange={(enabled) => run({ type: "privacy", enabled, revision })}
        />
        <View className="gap-2 p-3">
          <AppText>
            {roster.get(lead)?.name} ↔ {roster.get(helper)?.name}
          </AppText>
          <View className="flex-row flex-wrap gap-2">
            {others.map((id) => (
              <Button
                key={id}
                size="compact"
                label={roster.get(id)!.name}
                onPress={() => setTarget(id)}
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
    );
  const relevant = tasks.filter((task) => task.helper.id === helper);
  const focused = relevant.at(-1);
  if (!focused) return null;
  const current = tasks.filter(
    (task) => task.lead.id === focused.lead.id && task.runId === focused.runId,
  );
  const { latest, speaker } = companionDialogue(current);
  const { lines } = companionDialogue(relevant);
  const cast = [...helpers.filter((author) => author.id !== focused.lead.id), focused.lead];
  return (
    <View className="gap-2 rounded-2xl border border-border/60 bg-background px-2 py-2">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ width: cast.length === 2 ? "100%" : cast.length * 164, gap: 8 }}
      >
        {cast.map((author) => {
          const isLead = author.id === focused.lead.id;
          const active = speaker === author.id;
          const group = tasks.filter((task) => task.helper.id === author.id);
          const task = group.findLast((task) => task.status === "working") ?? group.at(-1);
          const speech = latest.get(author.id)?.text;
          const last = task?.lines.at(-1);
          const action =
            task?.status === "working"
              ? "coding"
              : task?.status === "completed"
                ? last?.kind === "reply"
                  ? "happy"
                  : "success"
                : task?.status === "failed"
                  ? "failed"
                  : "waiting";
          return (
            <Pressable
              key={author.id}
              accessibilityRole="button"
              className="min-w-36 flex-1 items-center gap-1"
              onPress={() => {
                followDialogue.current = true;
                const next = isLead ? helper : author.id;
                setExpanded(next !== helper || !expanded);
                setTarget(next);
              }}
            >
              <View
                className={[
                  "items-center rounded-2xl border px-3 py-1",
                  active ? "border-primary/40 bg-primary/10" : "border-transparent",
                  speaker && !active ? "opacity-65" : "",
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
                      completedAt={last?.at ?? task?.at ?? null}
                    />
                  ))}
                <AppText className="max-w-28 text-center text-xs font-t3-medium" numberOfLines={1}>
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
          );
        })}
      </ScrollView>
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
            placeholder={gt`Ask about this task`}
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
