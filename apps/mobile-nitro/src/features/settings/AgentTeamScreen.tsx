import { useAtomValue } from "@effect/atom-react";
import {
  agentTeamForm,
  teamStrategies,
  type AgentTeamDraft,
  type AgentTeamField,
} from "@t3tools/client-runtime/agent-team-settings";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Hash from "effect/Hash";
import { AsyncResult } from "effect/reactivity";
import { msg } from "gt-i18n";
import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";

import { useMessages } from "../../i18n/messages.ts";
import { peerLinkEnvironment } from "../../state/peerLinks.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment } from "../../state/server.ts";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { useTheme } from "../../ui/theme.ts";
import { buildModelOptions, findModelOption } from "../modelPicker/modelOptions.ts";
import {
  ActionRow,
  ChoiceRow,
  FieldRow,
  Note,
  SettingsPage,
  TextBlock,
  ToggleRow,
} from "./controls.tsx";
import { EnvironmentPicker, useSettingsTarget } from "./EnvironmentPicker.tsx";

export function AgentTeamScreen() {
  const m = useMessages();
  const { targets, target } = useSettingsTarget();
  return (
    <SettingsPage>
      <EnvironmentPicker targets={targets} selected={target} />
      {target ? (
        <TeamEditor key={target.environmentId} environmentId={target.environmentId} />
      ) : (
        <Note>{m(msg("Select a connected environment."))}</Note>
      )}
    </SettingsPage>
  );
}

function TeamEditor({ environmentId }: { environmentId: EnvironmentId }) {
  const m = useMessages();
  const query = useAtomValue(
    serverEnvironment.agentTeam({ environmentId, input: { threadId: null } }),
  );
  const canEdit = useAtomValue(
    serverEnvironment.agentTeamAction.permissionAtom(environmentId, { type: "settings" }),
  );
  const names = useAtomValue(peerLinkEnvironment.names({ environmentId, input: {} }));
  const server = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const [draft, setDraft] = useState<AgentTeamDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const live = AsyncResult.getOrElse(query, () => null);
  const loadError =
    query._tag === "Failure" ? m(msg("Could not load agent orchestration settings.")) : null;
  if (!live) return <Note>{loadError ?? m(msg("Loading…"))}</Note>;
  const links = AsyncResult.getOrElse(names, () => null)?.links ?? [];
  const form = agentTeamForm(
    live.settings,
    draft,
    (next) => {
      setDraft(next);
      setFailure(null);
    },
    new Map(links.map((item) => [item.environmentId, item.label])),
    server,
    m,
  );
  const disabled = !canEdit || saving || !!loadError;
  const error = loadError ?? form.error ?? failure;
  const discard = () => {
    setDraft(null);
    setFailure(null);
    setGeneration((current) => current + 1);
  };
  const submit = async () => {
    if (disabled || !draft || form.error) return;
    setSaving(true);
    const result = await runAtomCommand(appAtomRegistry, serverEnvironment.agentTeamAction, {
      environmentId,
      input: { type: "settings", settings: form.settings },
    });
    setSaving(false);
    if (result._tag === "Failure") setFailure(String(squashAtomCommandFailure(result)));
    else discard();
  };
  // FieldRow reads defaultValue only on mount. Reset it on discard, external updates and preset deletion.
  const version = [
    generation,
    Hash.hash(draft?.base ?? live.settings),
    form.settings.presets.length,
  ].join("-");
  return (
    <>
      {!canEdit && <Note>{m(msg("Read only"))}</Note>}
      {form.sections.map((section) => (
        <GroupedSection key={section.key + version} title={section.title}>
          {section.fields.length === 0 && <TextBlock lines={[m(msg("No linked environments"))]} />}
          {section.fields.map((field) => (
            <TeamField
              key={field.key}
              field={field}
              environmentId={environmentId}
              disabled={disabled}
            />
          ))}
        </GroupedSection>
      ))}
      {(draft || error) && (
        <GroupedSection>
          {error && <TextBlock tone="danger" lines={[error]} />}
          <ActionRow
            title={m(msg("Save"))}
            icon="checkmark"
            busy={saving}
            disabled={disabled || !!form.error || !draft}
            onPress={() => void submit()}
          />
          <ActionRow
            title={m(msg("Discard changes"))}
            icon="arrow.uturn.backward"
            disabled={saving || !draft}
            onPress={discard}
          />
        </GroupedSection>
      )}
    </>
  );
}

function TeamField({
  field,
  disabled,
  environmentId,
}: {
  field: AgentTeamField;
  disabled: boolean;
  environmentId: EnvironmentId;
}) {
  const m = useMessages();
  const theme = useTheme();
  switch (field.kind) {
    case "text":
      return disabled ? (
        <TextBlock title={field.label} lines={[field.value || field.hint]} />
      ) : (
        <View layout={{ paddingTop: 12 }}>
          <Text fontSize={14} color={theme.secondary} layout={{ paddingLeft: 18 }}>
            {field.label}
          </Text>
          <FieldRow
            defaultValue={field.value}
            placeholder={field.hint ?? field.label}
            onChange={field.change}
          />
        </View>
      );
    case "strategy":
      return (
        <View layout={{ paddingTop: 12 }}>
          <Text fontSize={14} color={theme.secondary} layout={{ paddingLeft: 18 }}>
            {field.label}
          </Text>
          {(["merge", "squash", "rebase"] as const).map((value) => (
            <ChoiceRow
              key={value}
              title={m(teamStrategies[value])}
              selected={field.value === value}
              disabled={disabled}
              onPress={() => field.change(value)}
            />
          ))}
        </View>
      );
    case "toggle":
      return (
        <ToggleRow
          title={field.label}
          value={field.value}
          disabled={disabled}
          onChange={field.change}
        />
      );
    case "action":
      return (
        <ActionRow
          title={field.label}
          icon={field.remove ? "trash" : "plus"}
          disabled={disabled}
          onPress={field.run}
        />
      );
    case "model":
      return <ModelField field={field} environmentId={environmentId} disabled={disabled} />;
  }
}

function ModelField({
  field,
  disabled,
  environmentId,
}: {
  field: Extract<AgentTeamField, { kind: "model" }>;
  disabled: boolean;
  environmentId: EnvironmentId;
}) {
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const options = open ? buildModelOptions(config, field.value, null) : [];
  const selected = findModelOption(config, options, field.value);
  const matches = options.filter((option) =>
    [option.label, option.providerLabel, option.selection.model]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  return (
    <View>
      <GroupedRow
        title={field.label}
        detail={field.value?.model ?? (field.addFallback ? "+" : m(msg("Default")))}
        disabled={disabled}
        onPress={() => (open ? close() : setOpen(true))}
      />
      {open && !disabled && (
        <>
          <FieldRow defaultValue="" placeholder={m(msg("Search models"))} onChange={setQuery} />
          {field.value && (
            <ActionRow
              title={m(msg("Clear model"))}
              icon="xmark"
              onPress={() => {
                field.change(null);
                close();
              }}
            />
          )}
          {matches.length === 0 && <TextBlock lines={[m(msg("No models available"))]} />}
          {matches.map((option) => (
            <ChoiceRow
              key={option.key}
              title={option.label}
              description={option.providerLabel}
              selected={option === selected}
              onPress={() => {
                if (option !== selected) field.change(option.selection);
                close();
              }}
            />
          ))}
        </>
      )}
    </View>
  );
}
