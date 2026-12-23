import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  activeCompanionId,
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
import { AsyncResult } from "effect/reactivity";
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
import { MobileCompanion } from "./MobileCompanion";
type TeamProps = { environmentId: EnvironmentId; threadId: ThreadId | null };
export function CompanionTeamPanel(props: TeamProps) {
  const write = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(props.environmentId, AuthProvidersManageScope);
  const read = useEnvironmentScope(props.environmentId, AuthOrchestrationReadScope);
  return write && manage && read ? <TeamPanel {...props} /> : null;
}
function TeamPanel({ environmentId, threadId }: TeamProps) {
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
  const helper = target ?? (threadId ? helpers.at(-1)?.id : others[0]);
  if (!helper) return null;
  const relationship = companionRelationship(team, lead, helper);
  const relevant = tasks.filter((task) => task.helper.id === helper);
  const lines = relevant.flatMap((task) => task.lines).sort((a, b) => a.at - b.at);
  const warning = error ? (
    <AppText>
      <T>Could not load or save changes. Try again.</T>
    </AppText>
  ) : null;
  if (!threadId)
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
  if (!helpers.length) return null;
  return (
    <View className="gap-1 px-3 py-1">
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {(expanded || tasks.some((a) => !a.settled)) && (
          <MobileCompanion
            author={tasks.at(-1)!.lead}
            environmentId={environmentId}
            height={72}
            action="thinking"
          />
        )}
        {helpers.map((author) => {
          const task =
            tasks.findLast((a) => a.helper.id === author.id && !a.settled) ??
            tasks.findLast((a) => a.helper.id === author.id)!;
          return (
            <Pressable
              key={author.id}
              accessibilityRole="button"
              className="mr-3 flex-row items-center gap-1"
              onPress={() => {
                followDialogue.current = true;
                setExpanded(target !== author.id || !expanded);
                setTarget(author.id);
              }}
            >
              {(!task.settled || expanded) && (
                <MobileCompanion
                  author={author}
                  environmentId={environmentId}
                  height={72}
                  action={
                    task.status === "working"
                      ? "coding"
                      : task.status === "completed"
                        ? "success"
                        : task.status === "failed"
                          ? "failed"
                          : "waiting"
                  }
                />
              )}
              <AppText>@{author.name}</AppText>
            </Pressable>
          );
        })}
      </ScrollView>
      {expanded ? (
        <>
          <ScrollView
            ref={dialogue}
            style={{ maxHeight: 145 }}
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
              <AppText key={line.kind + line.at + line.author?.id}>
                {line.author?.name} {line.text}
              </AppText>
            ))}
          </ScrollView>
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
        </>
      ) : (
        <AppText numberOfLines={2}>{lines.at(-1)?.text ?? relevant.at(-1)?.title}</AppText>
      )}
      {warning}
    </View>
  );
}
