import { T, useGT } from "gt-react";
import { ChevronDownIcon, UsersRoundIcon } from "lucide-react";
import { useState } from "react";
import type { AgentTeamSettings } from "@t3tools/contracts";
import type { DraftAgentTeam } from "~/composerDraftStore";
import { Button } from "../ui/button";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../ui/number-field";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";
import type { ChatAgentTeam } from "./useChatAgentTeam";
import { useComposerMenuState } from "./useComposerMenuState";

function TeamOptions(props: {
  config: DraftAgentTeam;
  settings: AgentTeamSettings;
  enabled: boolean;
  onApply: (config: DraftAgentTeam) => void;
  onDisable: () => void;
}) {
  const gt = useGT();
  const [preset, setPreset] = useState(props.config.preset);
  const [limit, setLimit] = useState<number | null>(props.config.concurrency);
  const presets = props.settings.presets;
  return (
    <div className="grid gap-3 text-xs">
      <PopoverTitle>
        <T>Workgroup settings</T>
      </PopoverTitle>
      {presets.length > 0 || preset ? (
        <div className="grid gap-1.5">
          <span>
            <T>Group template</T>
          </span>
          <Select
            value={preset ?? ""}
            items={[
              { value: "", label: gt`Custom` },
              ...presets.map(({ name }) => ({ value: name, label: name })),
            ]}
            onValueChange={(name) => {
              const selected = presets.find((item) => item.name === name);
              setPreset(selected?.name ?? null);
              setLimit(selected?.concurrency ?? props.settings.concurrency);
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Group template`}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="">{gt`Custom`}</SelectItem>
              {presets.map(({ name }) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <span>
          <T>Max parallel tasks</T>
        </span>
        <div className="w-28">
          <NumberField size="sm" min={1} max={100} step={1} value={limit} onValueChange={setLimit}>
            <NumberFieldGroup>
              <NumberFieldDecrement aria-label={gt`Decrease`} />
              <NumberFieldInput aria-label={gt`Max parallel tasks`} />
              <NumberFieldIncrement aria-label={gt`Increase`} />
            </NumberFieldGroup>
          </NumberField>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        {props.enabled ? (
          <Button size="sm" variant="ghost" type="button" onClick={props.onDisable}>
            <T>Turn off</T>
          </Button>
        ) : (
          <span />
        )}
        <Button
          size="sm"
          type="button"
          disabled={limit === null || !Number.isInteger(limit) || limit < 1 || limit > 100}
          onClick={() => {
            if (limit !== null) {
              props.onApply({
                concurrency: limit,
                preset,
                ...(props.config.members ? { members: props.config.members } : {}),
              });
            }
          }}
        >
          {props.enabled ? gt`Apply` : gt`Enable workgroup`}
        </Button>
      </div>
    </div>
  );
}

export function AgentTeamControl(props: {
  team: ChatAgentTeam;
  draftConfig: DraftAgentTeam | undefined;
  isDraft: boolean;
  disabled: boolean;
  hidden: boolean;
  compact: boolean;
}) {
  const gt = useGT();
  const { team } = props;
  const [open, setOpen] = useComposerMenuState(props.hidden || props.disabled || team.busy);
  const floating = useComposerMenuProps();
  const { state, enabled, members } = team;
  if (!state || !team.canEdit) return null;

  const config: DraftAgentTeam = props.draftConfig ?? {
    concurrency: state.concurrency,
    preset: state.preset,
    ...(members.length > 0 ? { members: [...members] } : {}),
  };
  const size = props.compact ? "xs" : "sm";
  const disabled = props.disabled || team.busy;
  const runningCount = state.tasks.filter((task) =>
    ["starting", "working", "waiting"].includes(task.status),
  ).length;
  const badgeText = !enabled
    ? null
    : runningCount > 0
      ? `${runningCount}/${config.concurrency}`
      : `${members.length || config.concurrency}`;

  return (
    <div data-agent-team-control className="flex shrink-0 items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <ComposerControl
              size={size}
              aria-pressed={enabled}
              className="gap-1 px-1.5 tabular-nums aria-pressed:bg-primary/10 aria-pressed:text-primary"
              disabled={disabled}
              aria-label={gt`Workgroup settings`}
              title={gt`Workgroup`}
            />
          }
        >
          <ComposerControlIcon icon={UsersRoundIcon} className="text-current" size={size} />
          {badgeText}
          <ChevronDownIcon className="size-3" aria-hidden />
        </PopoverTrigger>
        <PopoverPopup
          side="top"
          align="start"
          width="sm"
          {...floating}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.stopPropagation();
          }}
        >
          <TeamOptions
            config={config}
            settings={state.settings}
            enabled={enabled}
            onApply={(next) => {
              setOpen(false);
              team.configure(next);
            }}
            onDisable={() => {
              setOpen(false);
              team.clearMembers();
            }}
          />
        </PopoverPopup>
      </Popover>
    </div>
  );
}
