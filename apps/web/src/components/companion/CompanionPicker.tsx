import {
  activeCompanionId,
  AuthSettingsWriteScope,
  BUILT_IN_COMPANION_PROFILES,
  DEFAULT_COMPANION_PROFILE,
  isBuiltInCompanionId,
  type EnvironmentId,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useState } from "react";
import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { useEnvironmentScope } from "~/state/session";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Face } from "./Face";
import { PortraitContext } from "./portraits";

export function CompanionPicker({
  environmentId,
  disabled,
}: {
  environmentId: EnvironmentId;
  disabled?: boolean;
}) {
  const gt = useGT();
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const settings = useEnvironmentSettings(environmentId);
  const save = useUpdateEnvironmentSettings(environmentId);
  const [pending, setPending] = useState(false);
  const activeId = activeCompanionId(settings);
  const current = settings.companion ?? DEFAULT_COMPANION_PROFILE;
  const custom = [...(settings.companionLibrary?.inactive ?? [])];
  if (!isBuiltInCompanionId(activeId)) custom.push({ id: activeId, profile: current });
  const options = [
    ...Object.entries(BUILT_IN_COMPANION_PROFILES).map(([id, profile]) => ({ id, profile })),
    ...custom.sort((a, b) => a.profile.name.localeCompare(b.profile.name)),
  ];
  const preset = gt`Preset`;
  const isPreset = isBuiltInCompanionId(activeId);
  const selected = (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate font-semibold text-foreground">{current.name}</span>
      {isPreset && <span className="shrink-0 text-xs text-muted-foreground">{preset}</span>}
    </span>
  );
  if (!canWrite || options.length === 1) return selected;

  return (
    <span className="-ms-2 flex min-w-0">
      <Select
        value={activeId}
        disabled={disabled || pending}
        onValueChange={(id) => {
          if (!id || id === activeId || pending) return;
          setPending(true);
          const finish = () => setPending(false);
          save({ companionLibrary: { type: "select", id } }, { onSaved: finish, onFailed: finish });
        }}
      >
        <SelectTrigger
          size="default"
          variant="ghost"
          className="min-w-40 max-w-full"
          aria-label={gt`Switch companion`}
        >
          <SelectValue>{selected}</SelectValue>
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false} matchTriggerWidth={false} className="min-w-64">
          {options.map(({ id, profile }) => (
            <SelectItem key={id} value={id} label={profile.name} className="min-h-11">
              <span className="flex max-w-72 items-center gap-3">
                <PortraitContext value={{ key: "", id }}>
                  <Face name={profile.name} action="idle" size={40} />
                </PortraitContext>
                <span className="truncate">{profile.name}</span>
                {isBuiltInCompanionId(id) && (
                  <span className="shrink-0 text-xs text-muted-foreground">{preset}</span>
                )}
              </span>
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </span>
  );
}
