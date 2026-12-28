import { useAtomValue } from "@effect/atom-react";
import {
  agentTeamForm,
  teamStrategies,
  type AgentTeamDraft,
  type AgentTeamField,
} from "@t3tools/client-runtime/agent-team-settings";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "../../components/ui/AppText";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { buildModelOptions } from "../../lib/modelOptions";
import { useEnvironmentServerConfig } from "../../state/entities";
import { useLinkedEnvironments } from "../../state/peerLinks";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { CatalogPicker } from "./CatalogPicker";
import { useSettingsEnvironmentMenu } from "./components/SettingsEnvironmentFilterHeader";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";
import { useSettingsEnvironmentFilter } from "./settings-environment-filter";

export function SettingsAgentTeamRouteScreen() {
  const gt = useGT();
  const menu = useSettingsEnvironmentMenu();
  const insets = useSafeAreaInsets();
  const { selectedTargets } = useSettingsEnvironmentFilter();
  const [selected, setSelected] = useState<EnvironmentId | null>(null);
  const target =
    selectedTargets.find((item) => item.environmentId === selected) ?? selectedTargets[0];
  return (
    <SettingsScreen title={gt`Agent orchestration`} menus={[menu]}>
      <ScreenScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        {selectedTargets.length > 1 && (
          <SettingsSection title={gt`Environment`}>
            {selectedTargets.map((item) => (
              <ListChoiceRow
                key={item.environmentId}
                label={item.label}
                selected={item === target}
                onPress={() => setSelected(item.environmentId)}
              />
            ))}
          </SettingsSection>
        )}
        {target ? (
          <TeamEditor key={target.environmentId} environmentId={target.environmentId} />
        ) : (
          <AppText className="px-2 text-foreground-muted">
            <T>Select a connected environment.</T>
          </AppText>
        )}
      </ScreenScrollView>
    </SettingsScreen>
  );
}

function TeamEditor({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  const query = useEnvironmentQuery(
    serverEnvironment.agentTeam({ environmentId, input: { threadId: null } }),
  );
  const canEdit = useAtomValue(
    serverEnvironment.agentTeamAction.permissionAtom(environmentId, { type: "settings" }),
  );
  const save = useAtomCommand(serverEnvironment.agentTeamAction);
  const links = useLinkedEnvironments(environmentId);
  const config = useEnvironmentServerConfig(environmentId);
  const [draft, setDraft] = useState<AgentTeamDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (!query.data)
    return <AppText className="px-2 text-foreground-muted">{query.error ?? gt`Loading…`}</AppText>;
  const form = agentTeamForm(
    query.data.settings,
    draft,
    (next) => {
      setDraft(next);
      setFailure(null);
    },
    links,
    config?.settings ?? null,
    m,
  );
  const disabled = !canEdit || saving || !!query.error;
  const error = query.error ?? form.error ?? failure;
  const submit = async () => {
    if (disabled || !draft || form.error) return;
    setSaving(true);
    const result = await save({
      environmentId,
      input: { type: "settings", settings: form.settings },
    });
    setSaving(false);
    if (result._tag === "Failure") setFailure(String(squashAtomCommandFailure(result)));
    else setDraft(null);
  };
  return (
    <>
      {!canEdit && (
        <AppText className="px-2 text-foreground-muted">
          <T>Read only</T>
        </AppText>
      )}
      {form.sections.map((section) => (
        <SettingsSection key={section.key} title={section.title}>
          {section.fields.length === 0 && (
            <AppText className="p-4 text-foreground-muted">
              <T>No linked environments</T>
            </AppText>
          )}
          {section.fields.map((field) => (
            <TeamField
              key={field.key}
              field={field}
              environmentId={environmentId}
              disabled={disabled}
            />
          ))}
        </SettingsSection>
      ))}
      {(draft || error) && (
        <SettingsSection>
          {error && <AppText className="p-4 text-danger-foreground">{error}</AppText>}
          <ListActionRow
            label={gt`Save`}
            loading={saving}
            disabled={disabled || !!form.error || !draft}
            onPress={() => void submit()}
          />
          <ListActionRow
            label={gt`Discard changes`}
            disabled={saving || !draft}
            onPress={() => {
              setDraft(null);
              setFailure(null);
            }}
          />
        </SettingsSection>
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
  switch (field.kind) {
    case "text":
      return (
        <View className="gap-1 px-4 py-3">
          <AppText className="text-sm text-foreground-muted">{field.label}</AppText>
          <TextInput
            accessibilityLabel={field.label}
            className="min-h-10 text-base text-foreground"
            editable={!disabled}
            keyboardType={
              field.numeric === "integer"
                ? "number-pad"
                : field.numeric === "decimal"
                  ? "decimal-pad"
                  : "default"
            }
            value={field.value}
            placeholder={field.hint}
            maxLength={field.numeric ? undefined : 500}
            onChangeText={field.change}
          />
        </View>
      );
    case "strategy":
      return (
        <View>
          <AppText className="px-4 pt-3 text-sm text-foreground-muted">{field.label}</AppText>
          {(["merge", "squash", "rebase"] as const).map((value) => (
            <ListChoiceRow
              key={value}
              label={m(teamStrategies[value])}
              selected={field.value === value}
              disabled={disabled}
              onPress={() => field.change(value)}
            />
          ))}
        </View>
      );
    case "toggle":
      return (
        <SettingsSwitchRow
          label={field.label}
          value={field.value}
          disabled={disabled}
          onValueChange={field.change}
        />
      );
    case "action":
      return (
        <ListActionRow
          label={field.label}
          tone={field.remove ? "danger" : "default"}
          disabled={disabled}
          onPress={field.run}
        />
      );
    case "model":
      return <ModelField field={field} disabled={disabled} environmentId={environmentId} />;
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
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const config = useEnvironmentServerConfig(environmentId);
  const value = field.value;
  const items = open
    ? buildModelOptions(config, value, undefined, null)
        .filter((model) => !model.isUnavailable)
        .map((model) => ({
          id: model.key,
          name: model.label,
          provider: model.providerLabel,
          selection: model.selection,
        }))
    : [];
  const selected = items.find(
    (item) =>
      item.selection.instanceId === value?.instanceId && item.selection.model === value.model,
  );
  return (
    <View>
      <ListActionRow
        label={field.label}
        detail={value ? value.model : field.addFallback ? "+" : gt`Default`}
        disabled={disabled}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <View className="px-3 pb-3">
          <CatalogPicker
            items={items}
            value={selected?.id ?? ""}
            disabled={disabled}
            searchLabel={gt`Search models`}
            placeholder={gt`Search models`}
            empty={gt`No models available`}
            describe={(item) => item.provider}
            showAllLabel={() => gt`Show all`}
            onChange={(item) => {
              if (item !== selected) field.change(item.selection);
              setOpen(false);
            }}
          />
          {value && (
            <ListActionRow
              label={gt`Clear model`}
              disabled={disabled}
              onPress={() => {
                field.change(null);
                setOpen(false);
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}
