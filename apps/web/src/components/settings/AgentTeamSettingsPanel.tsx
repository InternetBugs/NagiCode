import { useAtomValue } from "@effect/atom-react";
import {
  agentTeamForm,
  teamStrategies,
  type AgentTeamDraft,
  type AgentTeamField,
} from "@t3tools/client-runtime/agent-team-settings";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { pickModelSelection } from "@t3tools/shared/model";
import { T, useGT, useMessages } from "gt-react";
import { XIcon } from "lucide-react";
import { useState } from "react";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { useLinkedEnvironments } from "../../state/peerLinks";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import {
  SETTINGS_PICKER_TRIGGER_CLASSNAME,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingsScopeNotice } from "./SettingsScopeNotice";

export function AgentTeamSettingsPanel() {
  const { environment } = useSettingsScope();
  if (!environment) return <SettingsScopeNotice target="environment" />;
  return (
    <SettingsPageContainer>
      <TeamEditor key={environment.environmentId} environmentId={environment.environmentId} />
    </SettingsPageContainer>
  );
}

function TeamEditor({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  const [draft, setDraft] = useState<AgentTeamDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const query = useEnvironmentQuery(
    serverEnvironment.agentTeam({ environmentId, input: { threadId: null } }),
    m,
  );
  const canEdit = useAtomValue(
    serverEnvironment.agentTeamAction.permissionAtom(environmentId, { type: "settings" }),
  );
  const save = useAtomCommand(serverEnvironment.agentTeamAction);
  const links = useLinkedEnvironments(environmentId);
  const settings = useEnvironmentSettings(environmentId);
  const providers = useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? [];
  const instanceEntries = providerInstanceEntriesFor(providers, settings, null);
  const modelOptions = getCustomModelOptionsByInstance(settings, providers);
  if (!query.data) return <p role="status">{query.error ?? gt`Loading…`}</p>;
  const form = agentTeamForm(
    query.data.settings,
    draft,
    (next) => {
      setDraft(next);
      setFailure(null);
    },
    links,
    settings,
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

  function control(field: AgentTeamField) {
    switch (field.kind) {
      case "toggle":
        return (
          <Switch
            aria-label={field.label}
            disabled={disabled}
            checked={field.value}
            onCheckedChange={field.change}
          />
        );
      case "text":
        return (
          <div className={field.numeric ? "w-32" : "w-56 max-w-full"}>
            <Input
              aria-label={field.label}
              disabled={disabled}
              inputMode={field.numeric === "integer" ? "numeric" : field.numeric}
              value={field.value}
              placeholder={field.hint}
              maxLength={field.numeric ? undefined : 500}
              onChange={(event) => field.change(event.currentTarget.value)}
            />
          </div>
        );
      case "strategy":
        return (
          <Select
            disabled={disabled}
            value={field.value}
            onValueChange={(value) => {
              if (value) field.change(value);
            }}
          >
            <SelectTrigger size="sm" aria-label={field.label}>
              <SelectValue>{m(teamStrategies[field.value])}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {Object.entries(teamStrategies).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {m(label)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        );
      case "model": {
        const selected = field.value;
        const activeInstanceId = selected?.instanceId ?? instanceEntries[0]?.instanceId;
        return (
          <div className="flex min-w-0 items-center gap-2">
            {activeInstanceId ? (
              <ProviderModelPicker
                environmentId={environmentId}
                activeInstanceId={activeInstanceId}
                model={selected?.model ?? ""}
                lockedProvider={null}
                instanceEntries={instanceEntries}
                modelOptionsByInstance={modelOptions}
                isComposerOwned={false}
                triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                triggerAriaLabel={field.label}
                {...(selected
                  ? {}
                  : { triggerLabel: field.addFallback ? gt`Add fallback` : gt`Default` })}
                disabled={disabled || instanceEntries.length === 0}
                onInstanceModelChange={(instanceId, model) => {
                  field.change(pickModelSelection(selected, instanceId, model));
                }}
              />
            ) : (
              <span className="text-sm text-muted-foreground">
                <T>No models available</T>
              </span>
            )}
            {selected && (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Clear model`}
                disabled={disabled}
                onClick={() => field.change(null)}
              >
                <XIcon />
              </Button>
            )}
          </div>
        );
      }
      case "action":
        return (
          <Button
            size="sm"
            variant={field.remove ? "destructive" : "outline"}
            disabled={disabled}
            onClick={field.run}
          >
            {field.label}
          </Button>
        );
    }
  }

  return (
    <>
      {!canEdit && (
        <p className="text-sm text-muted-foreground">
          <T>Read only</T>
        </p>
      )}
      {form.sections.map((section) => (
        <SettingsSection key={section.key} id={section.key} title={section.title}>
          {section.fields.length === 0 && <SettingsRow title={gt`No linked environments`} />}
          {section.fields.map((field) =>
            field.kind === "action" ? (
              <div className="p-3 sm:px-4" key={field.key}>
                {control(field)}
              </div>
            ) : (
              <SettingsRow
                key={field.key}
                title={field.kind === "model" && field.addFallback ? gt`Retry model` : field.label}
                control={control(field)}
              />
            ),
          )}
        </SettingsSection>
      ))}
      {(draft || error) && (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3">
          {error && (
            <p role="alert" className="me-auto text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={saving || !draft}
            onClick={() => {
              setDraft(null);
              setFailure(null);
            }}
          >
            <T>Discard changes</T>
          </Button>
          <Button
            size="sm"
            disabled={disabled || !!form.error || !draft}
            onClick={() => void submit()}
          >
            {saving ? gt`Saving…` : gt`Save`}
          </Button>
        </div>
      )}
    </>
  );
}
