import { T, useGT } from "gt-react";
import { ChevronDownIcon, UsersRoundIcon } from "lucide-react";
import { useState } from "react";
import type { AgentTeamSettings, ScopedThreadRef } from "@t3tools/contracts";
import type { DraftAgentTeam } from "~/composerDraftStore";
import { GitActionsControl } from "../GitActionsControl";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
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
  showBaseline: boolean;
  enabled: boolean;
  onApply: (config: DraftAgentTeam) => void;
}) {
  const gt = useGT();
  const [preset, setPreset] = useState(props.config.preset);
  const [limit, setLimit] = useState<number | null>(props.config.concurrency);
  const [includeChanges, setIncludeChanges] = useState(props.config.includeChanges);
  const presets = props.settings.presets;
  const baseline = [
    { value: "ask", label: gt`Ask if there are changes` },
    { value: "include", label: gt`Include uncommitted changes` },
    { value: "clean", label: gt`Committed files only` },
  ];
  return (
    <div className="grid gap-3 text-xs">
      <PopoverTitle>
        <T>Agent team</T>
      </PopoverTitle>
      {presets.length > 0 || preset ? (
        <div className="grid gap-1.5">
          <span>
            <T>Team preset</T>
          </span>
          <Select
            value={preset ?? ""}
            items={[
              { value: "", label: gt`Default` },
              ...presets.map(({ name }) => ({ value: name, label: name })),
            ]}
            onValueChange={(name) => {
              const selected = presets.find((item) => item.name === name);
              setPreset(selected?.name ?? null);
              setLimit(selected?.concurrency ?? props.settings.concurrency);
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Team preset`}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="">{gt`Default`}</SelectItem>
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
          <T>Parallel agents</T>
        </span>
        <div className="w-28">
          <NumberField size="sm" min={1} max={100} step={1} value={limit} onValueChange={setLimit}>
            <NumberFieldGroup>
              <NumberFieldDecrement aria-label={gt`Decrease`} />
              <NumberFieldInput aria-label={gt`Parallel agents`} />
              <NumberFieldIncrement aria-label={gt`Increase`} />
            </NumberFieldGroup>
          </NumberField>
        </div>
      </div>
      {props.showBaseline ? (
        <Select
          items={baseline}
          value={includeChanges === undefined ? "ask" : includeChanges ? "include" : "clean"}
          onValueChange={(value) =>
            setIncludeChanges(value === "ask" ? undefined : value === "include")
          }
        >
          <SelectTrigger size="sm" aria-label={gt`Starting files`}>
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {baseline.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      ) : null}
      <Button
        size="sm"
        type="button"
        disabled={limit === null || !Number.isInteger(limit) || limit < 1 || limit > 100}
        onClick={() => {
          if (limit !== null)
            props.onApply({
              concurrency: limit,
              preset,
              ...(includeChanges === undefined ? {} : { includeChanges }),
            });
        }}
      >
        {props.enabled ? gt`Apply` : gt`Enable agent team`}
      </Button>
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
  const { state, enabled } = team;
  if ((!state || !team.canEdit) && props.draftConfig) {
    return (
      <ComposerControl
        aria-pressed
        disabled={props.disabled}
        aria-label={gt`Disable agent team`}
        onClick={() => team.configure(null)}
      >
        <ComposerControlIcon icon={UsersRoundIcon} />
        {props.draftConfig.concurrency}
      </ComposerControl>
    );
  }
  if (!state || !team.canEdit) return null;
  const config = props.draftConfig ?? { concurrency: state.concurrency, preset: state.preset };
  const size = props.compact ? "xs" : "sm";
  const label = enabled ? gt`Disable agent team` : gt`Enable agent team`;
  const disabled = props.disabled || team.busy;
  return (
    <div data-agent-team-control className="flex shrink-0 items-center">
      <ComposerControl
        size={size}
        aria-pressed={enabled}
        disabled={disabled}
        title={label}
        aria-label={label}
        className="px-1.5 aria-pressed:bg-primary/10 aria-pressed:text-primary"
        onClick={() => team.configure(enabled ? null : config)}
      >
        <ComposerControlIcon icon={UsersRoundIcon} className="text-current" size={size} />
      </ComposerControl>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <ComposerControl
              size={size}
              className="gap-0.5 px-1 tabular-nums"
              disabled={disabled}
              aria-label={gt`Parallel agents: ${{ count: config.concurrency }}`}
              title={gt`Agent team`}
            />
          }
        >
          {config.concurrency}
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
            showBaseline={props.isDraft || !enabled}
            onApply={(next) => {
              setOpen(false);
              team.configure(next);
            }}
          />
        </PopoverPopup>
      </Popover>
    </div>
  );
}

export function AgentTeamSetupDialog(props: {
  team: ChatAgentTeam;
  thread: ScopedThreadRef;
  cwd: string | null;
}) {
  const gt = useGT();
  const { team } = props;
  const setup = team.setup;
  if (!setup) return null;
  const dirty = setup.reason === "dirty";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) team.dismissSetup();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{dirty ? gt`Include uncommitted changes?` : gt`Initialize Git`}</DialogTitle>
          <DialogDescription>
            {dirty
              ? gt`Choose which files the agent team will start with.`
              : gt`Agent teams need a Git repository with at least one commit. Initialize Git and commit the files you want to start with, then retry.`}
          </DialogDescription>
        </DialogHeader>
        {!dirty && props.cwd ? (
          <div className="px-6 py-2">
            <GitActionsControl
              target={{ key: props.cwd, cwd: props.cwd, name: props.cwd }}
              threadRef={props.thread}
              showChanges={false}
            />
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={team.dismissSetup}>{gt`Cancel`}</Button>
          {dirty ? (
            <>
              <Button
                variant="outline"
                disabled={!team.canEdit}
                onClick={() => team.configure({ ...setup.config, includeChanges: false })}
              >
                {gt`Committed files only`}
              </Button>
              <Button
                disabled={!team.canEdit}
                onClick={() => team.configure({ ...setup.config, includeChanges: true })}
              >
                {gt`Include changes`}
              </Button>
            </>
          ) : (
            <Button
              disabled={!team.canEdit || !props.cwd}
              onClick={() => team.configure(setup.config)}
            >{gt`Retry`}</Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
