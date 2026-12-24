import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { provideAtomRuntime } from "@t3tools/client-runtime/state/runtime";
import {
  companionDialogue,
  activeCompanionId,
  IROHA_COMPANION_ID,
  HARE_COMPANION_ID,
  IBUKI_COMPANION_ID,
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
import { Image, ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import iroha from "../../../../web/src/components/companion/iroha/idle.webp";
import irohaWorking from "../../../../web/src/components/companion/iroha/laptop.webp";
import irohaSuccess from "../../../../web/src/components/companion/iroha/success.webp";
import irohaFailed from "../../../../web/src/components/companion/iroha/failed.webp";
import hare from "../../../../web/src/components/companion/hare/idle.webp";
import hareWorking from "../../../../web/src/components/companion/hare/tablet.webp";
import hareSuccess from "../../../../web/src/components/companion/hare/success.webp";
import hareFailed from "../../../../web/src/components/companion/hare/failed.webp";
import ibuki from "../../../../web/src/components/companion/ibuki/idle.webp";
import ibukiWorking from "../../../../web/src/components/companion/ibuki/board.webp";
import ibukiSuccess from "../../../../web/src/components/companion/ibuki/success.webp";
import ibukiFailed from "../../../../web/src/components/companion/ibuki/failed.webp";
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
  [IBUKI_COMPANION_ID]: {
    idle: ibuki,
    coding: ibukiWorking,
    success: ibukiSuccess,
    failed: ibukiFailed,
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
    : isBuiltInCompanionId(id)
      ? builtIn[id][action]
      : null;
  return source ? (
    <Image image={source} resizeMode="contain" layout={{ width: 74, height: 112 }} />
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
  const helper = threadId
    ? expanded && helpers.some((item) => item.id === target)
      ? target
      : tasks.at(-1)?.helper.id
    : (others.find((id) => id === target) ?? others[0]);
  if (!helper) return null;
  const relationship = companionRelationship(team, lead, helper);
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
    <View
      layout={{ gap: 8, padding: 8 }}
      style={{ background: theme.groupedCard, cornerRadius: 18 }}
    >
      <ScrollView
        showsHorizontalScrollIndicator={false}
        layout={{ flex: undefined, flexDirection: "row", height: expanded ? 140 : 228 }}
      >
        <ScrollViewContent
          layout={{
            flexDirection: "row",
            gap: 8,
            width: cast.length === 2 ? "100%" : cast.length * 164,
          }}
        >
          {cast.map((author) => {
            const isLead = author.id === focused.lead.id;
            const active = speaker === author.id;
            const task = tasks.findLast((task) => task.helper.id === author.id);
            const speech = latest.get(author.id)?.text;
            return (
              <Pressable
                key={author.id}
                layout={{ minWidth: 140, flex: 1, alignItems: "center", gap: 4 }}
                onPress={() => {
                  const next = isLead ? helper : author.id;
                  setExpanded(next !== helper || !expanded);
                  setTarget(next);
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
                    opacity: speaker && !active ? 0.65 : 1,
                    cornerRadius: 14,
                    background: active ? theme.threadSelected : theme.groupedCard,
                    borderColor: active ? theme.primary : theme.groupedCard,
                  }}
                >
                  <Portrait
                    id={author.id}
                    environmentId={environmentId}
                    status={isLead ? "waiting" : (task?.status ?? "waiting")}
                  />
                  <Text fontSize={12} color={theme.foreground} numberOfLines={1}>
                    {isLead ? author.name : "@" + author.name}
                  </Text>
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
            );
          })}
        </ScrollViewContent>
      </ScrollView>
      {expanded && lines.length > 0 && (
        <ScrollView layout={{ flex: undefined, maxHeight: 168 }}>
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
