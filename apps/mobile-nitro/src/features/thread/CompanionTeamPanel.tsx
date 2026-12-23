import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  activeCompanionId,
  IROHA_COMPANION_ID,
  HARE_COMPANION_ID,
  type CompanionAssignment,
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
import { Image, Text, View } from "nitro-ui-renderer";
import iroha from "../../../../web/src/components/companion/iroha/idle.webp";
import irohaWorking from "../../../../web/src/components/companion/iroha/laptop.webp";
import irohaSuccess from "../../../../web/src/components/companion/iroha/success.webp";
import irohaFailed from "../../../../web/src/components/companion/iroha/failed.webp";
import hare from "../../../../web/src/components/companion/hare/idle.webp";
import hareWorking from "../../../../web/src/components/companion/hare/tablet.webp";
import hareSuccess from "../../../../web/src/components/companion/hare/success.webp";
import hareFailed from "../../../../web/src/components/companion/hare/failed.webp";
import { imageLoaderFor } from "../../ui/RemoteImage.tsx";
import { connectionAtomRuntime } from "../../connection/runtime.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { environmentSession, useEnvironmentScope, serverEnvironment } from "../../state/server.ts";
import { useMessages } from "../../i18n/messages.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { prompt } from "../../ui/uikit.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { ActionRow, ToggleRow, TextBlock } from "../settings/controls.tsx";
type TeamProps = { environmentId: EnvironmentId; threadId: ThreadId | null };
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
    success: irohaSuccess,
    failed: irohaFailed,
  },
  [HARE_COMPANION_ID]: {
    idle: hare,
    coding: hareWorking,
    success: hareSuccess,
    failed: hareFailed,
  },
};
function Portrait({
  id,
  environmentId,
  status,
}: {
  id: string;
  environmentId: EnvironmentId;
  status: CompanionAssignment["status"];
}) {
  const data = useAtomValue(previews(environmentId), (result) =>
    AsyncResult.getOrElse(result, () => null),
  );
  const action =
    status === "working"
      ? "coding"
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
    : id === IROHA_COMPANION_ID || id === HARE_COMPANION_ID
      ? builtIn[id][action]
      : null;
  return source ? (
    <Image image={source} resizeMode="contain" layout={{ width: 44, height: 66 }} />
  ) : null;
}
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
  const m = useMessages();
  const theme = useTheme();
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
  if (!threadId)
    return (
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
            icon={id === helper ? "checkmark" : "person"}
            onPress={() => setTarget(id)}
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
            onPress={() => run({ type: "save", relationship: { ...relationship, kind }, revision })}
          />
        ))}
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
        {error && (
          <TextBlock tone="danger" lines={[m(msg("Could not load or save changes. Try again."))]} />
        )}
      </GroupedSection>
    );
  if (!helpers.length) return null;
  return (
    <View layout={{ gap: 4, paddingLeft: 8, paddingRight: 8 }}>
      <View layout={{ flexDirection: "row", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {(expanded || tasks.some((a) => !a.settled)) && (
          <Portrait id={tasks.at(-1)!.lead.id} environmentId={environmentId} status="waiting" />
        )}
        {helpers.map((person) => (
          <Pressable
            key={person.id}
            onPress={() => {
              setExpanded(target !== person.id || !expanded);
              setTarget(person.id);
            }}
          >
            {(expanded || tasks.some((a) => a.helper.id === person.id && !a.settled)) && (
              <Portrait
                id={person.id}
                environmentId={environmentId}
                status={tasks.findLast((a) => a.helper.id === person.id)!.status}
              />
            )}
            <Text fontSize={14} color={theme.foreground}>
              @{person.name}
            </Text>
          </Pressable>
        ))}
      </View>
      {lines.slice(expanded ? -4 : -1).map((line) => (
        <Text
          key={line.kind + line.at + line.author?.id}
          fontSize={12}
          numberOfLines={2}
          color={theme.secondary}
        >
          {(line.author?.name ?? "") + " " + line.text}
        </Text>
      ))}
      {expanded && (
        <Pressable
          onPress={() => {
            if (!busy)
              void prompt({
                title: m(msg("Ask about this task")),
                initialValue: "",
                confirmText: m(msg("Send")),
              }).then((text) => {
                if (text?.trim())
                  run({ type: "mention", threadId, helperId: helper, text: text.trim() });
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
          {m(msg("Could not load or save changes. Try again."))}
        </Text>
      )}
    </View>
  );
}
