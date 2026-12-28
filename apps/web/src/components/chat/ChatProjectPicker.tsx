import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef, scopedProjectKey } from "@t3tools/client-runtime/environment";
import {
  groupIconFallbacks,
  pickableProjectGroups,
} from "@t3tools/client-runtime/state/project-grouping";
import {
  isScratchProject,
  type threadProjectChoices,
} from "@t3tools/client-runtime/state/projects";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  PROJECT_TRACKED_FOLDERS_MAX,
  resolveEnvironmentMachineKind,
  type EnvironmentId,
  type ProjectId,
  type ScopedProjectRef,
} from "@t3tools/contracts";
import { foldSearchText } from "@t3tools/shared/path";
import { T, useGT } from "gt-react";
import { FolderPlusIcon } from "lucide-react";
import { useId, useState } from "react";

import { useOrderWhileOpen } from "~/hooks/useOrderWhileOpen";
import { useProjectPin } from "~/hooks/useProjectGroupUpdate";
import { shortcutLabelForCommand } from "~/keybindings";
import {
  buildSidebarProjectPickerEntries,
  projectGroupsSpanEnvironments,
  type SidebarProjectSnapshot,
} from "~/sidebarProjectGrouping";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { textDirection } from "~/textDirection";
import { useSortedProjectGroups } from "../CommandPaletteLookups";
import { ProjectScopeRowIcon } from "../ProjectComboboxRow";
import { ProjectEnvironmentBadge } from "../ProjectEnvironmentBadge";
import { ProjectFavicon } from "../ProjectFavicon";
import { isProjectPinShortcut, ProjectPinButton } from "../ProjectPinButton";
import { useVirtualizedCombobox, VirtualizedComboboxList } from "../VirtualizedComboboxList";
import { Button, InlineButton } from "../ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../ui/combobox";
import { Tooltip, TooltipPopup, TooltipScrollDismissArea, TooltipTrigger } from "../ui/tooltip";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useComposerMenuProps } from "./composerEventScope";
import { DraftProjectName } from "./DraftProjectName";

const ADD_PROJECT_VALUE = "add-project";

type ProjectPickerProps =
  | {
      readonly mode: "primary";
      readonly activeProjectRef: ScopedProjectRef | null;
      readonly resolvedProjectTitle: string | null;
      readonly isScratchDraft: boolean;
      readonly scratchWorkspaceRootFor: (environmentId: EnvironmentId) => string | null;
      readonly onSelectProject: (project: EnvironmentProject) => void;
      readonly onOpenAddProject: () => void;
    }
  | {
      readonly mode: "additional";
      readonly environmentId: EnvironmentId;
      readonly choices: ReturnType<typeof threadProjectChoices>;
      readonly disabled: boolean;
      readonly onChange: (id: ProjectId, included: boolean) => void;
    };

function pickerEntries(groups: readonly SidebarProjectSnapshot[], props: ProjectPickerProps) {
  if (props.mode === "primary") {
    return buildSidebarProjectPickerEntries({
      groups: pickableProjectGroups(groups),
      preferredProjectRef: props.activeProjectRef,
    }).filter(
      ({ targetProject }) =>
        !isScratchProject(
          targetProject,
          props.scratchWorkspaceRootFor(targetProject.environmentId),
        ),
    );
  }

  // A logical group may contain multiple eligible folders on the same machine.
  const eligible = new Set(props.choices.map((choice) => choice.id));
  return groups.flatMap((group) =>
    group.memberProjects
      .filter((member) => member.environmentId === props.environmentId && eligible.has(member.id))
      .map((targetProject) => ({ group, targetProject, isPreferred: false })),
  );
}

function identityKey(value: string) {
  return value;
}

export function ChatProjectPicker(props: ProjectPickerProps) {
  const gt = useGT();
  const descriptionId = useId();
  const menuProps = useComposerMenuProps();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popupMounted, setPopupMounted] = useState(false);
  const hasPopupContent = pickerOpen || popupMounted;
  const [pickerQuery, setPickerQuery] = useState("");
  const baseFilter = ComboboxPrimitive.useFilter();
  const combobox = useVirtualizedCombobox();
  const { canPinProjectGroup, toggleProjectGroupPin } = useProjectPin();

  const environmentLabelById = new Map(
    environments.map((environment) => [environment.environmentId, environment.label] as const),
  );
  const projectGroups = useSortedProjectGroups(environmentLabelById, hasPopupContent);
  const showProjectEnvironments =
    props.mode === "primary" && projectGroupsSpanEnvironments(projectGroups);
  const environmentMachineById = new Map(
    environments.map(
      (environment) =>
        [
          environment.environmentId,
          resolveEnvironmentMachineKind(environment.serverConfig),
        ] as const,
    ),
  );
  const entries = hasPopupContent ? pickerEntries(projectGroups, props) : [];
  const projectEntryByKey = new Map(
    entries.map((entry) => {
      const project = entry.targetProject;
      return [scopedProjectKey(scopeProjectRef(project.environmentId, project.id)), entry] as const;
    }),
  );
  const additional = props.mode === "additional";
  const selected = new Set(
    additional ? props.choices.filter((choice) => choice.selected).map((choice) => choice.id) : [],
  );
  const activeProjectKey =
    !additional && props.activeProjectRef ? scopedProjectKey(props.activeProjectRef) : null;
  const baseKeys = hasPopupContent
    ? [...projectEntryByKey.keys()]
    : activeProjectKey
      ? [activeProjectKey]
      : [];
  if (hasPopupContent && !additional) baseKeys.push(ADD_PROJECT_VALUE);

  const orderedKeys = useOrderWhileOpen(baseKeys, identityKey, hasPopupContent);
  const labelForKey = (key: string) => {
    if (key === ADD_PROJECT_VALUE) return gt`Add project`;
    const entry = projectEntryByKey.get(key);
    if (!entry) return key;
    return additional && entry.group.groupedProjectCount > 1
      ? entry.targetProject.title
      : entry.group.displayName;
  };
  const labelCounts = new Map<string, number>();
  if (additional) {
    for (const key of orderedKeys) {
      const label = labelForKey(key);
      labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    }
  }
  const pickerSearch = pickerQuery.trim().normalize("NFC");
  const pathQuery = foldSearchText(pickerSearch);
  const filteredKeys = !pickerSearch
    ? orderedKeys
    : orderedKeys.filter((key) => {
        const entry = projectEntryByKey.get(key);
        return (
          entry &&
          (baseFilter.contains(labelForKey(key).normalize("NFC"), pickerSearch) ||
            (additional &&
              (foldSearchText(entry.targetProject.workspaceRoot).includes(pathQuery) ||
                foldSearchText(entry.targetProject.title).includes(pathQuery))))
        );
      });
  const initialSelectedIndex =
    hasPopupContent && activeProjectKey ? orderedKeys.indexOf(activeProjectKey) : -1;
  const pinShortcutLabel = hasPopupContent
    ? shortcutLabelForCommand(keybindings, "thread.pin")
    : null;
  const atLimit = selected.size >= PROJECT_TRACKED_FOLDERS_MAX;
  const disabled = additional && props.disabled;
  const listExtraData = {
    showProjectEnvironments,
    primaryEnvironmentId,
    environmentMachineById,
    pinShortcutLabel,
    projectEntryByKey,
    selected,
    disabled,
  };
  const triggerLabel = additional
    ? gt`Add project`
    : props.isScratchDraft
      ? gt`No project`
      : (props.resolvedProjectTitle ?? gt`Choose a project`);

  return (
    <Combobox
      items={orderedKeys}
      filteredItems={filteredKeys}
      autoHighlight
      virtualized
      itemToStringLabel={labelForKey}
      open={pickerOpen}
      onItemHighlighted={(key, eventDetails) => {
        combobox.onItemHighlighted(pickerOpen, key, eventDetails);
      }}
      onOpenChange={(open, details) => {
        if (details.isCanceled) return;
        setPickerOpen(open);
        if (open) setPopupMounted(true);
        setPickerQuery("");
        if (!open) combobox.clearHighlight();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setPopupMounted(false);
      }}
      value={activeProjectKey}
      onValueChange={(key, details) => {
        if (!key) return;
        const entry = projectEntryByKey.get(key);
        if (additional) {
          // Keep the popup and its search text while toggling multiple projects.
          details.cancel();
          if (!entry || disabled) return;
          const id = entry.targetProject.id;
          if (selected.has(id) || !atLimit) props.onChange(id, !selected.has(id));
          return;
        }
        setPickerOpen(false);
        setPickerQuery("");
        combobox.clearHighlight();
        if (key === ADD_PROJECT_VALUE) props.onOpenAddProject();
        else if (entry && !entry.isPreferred) props.onSelectProject(entry.targetProject);
      }}
    >
      {additional ? (
        <ComboboxTrigger
          render={<Button size="xs" variant="ghost-muted" />}
          aria-label={triggerLabel}
          aria-describedby={descriptionId}
          disabled={disabled && !pickerOpen}
        >
          <FolderPlusIcon aria-hidden />
          <T>Add project</T>
          <span className="sr-only" id={descriptionId}>
            <T>Projects in this thread</T>
          </span>
        </ComboboxTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <ComboboxTrigger
                render={<InlineButton tone="picker" />}
                // A combobox is named only by attributes, never by the project name inside it.
                aria-label={triggerLabel}
                data-draft-project-trigger=""
                className="pointer-events-auto min-w-0 max-w-full align-baseline"
              />
            }
          >
            <DraftProjectName value={triggerLabel} singleLine />
          </TooltipTrigger>
          {props.resolvedProjectTitle && !props.isScratchDraft ? (
            <TooltipPopup side="top" dir={textDirection(props.resolvedProjectTitle)}>
              {props.resolvedProjectTitle}
            </TooltipPopup>
          ) : null}
        </Tooltip>
      )}
      <ComboboxPopup
        align={additional ? "start" : "center"}
        {...(additional ? { ...menuProps, side: "top" as const } : {})}
        className="w-72 overflow-hidden"
        render={<TooltipScrollDismissArea holdPositionOnExit />}
      >
        <ComboboxSearchInput
          aria-label={gt`Search projects`}
          placeholder={gt`Search projects...`}
          value={pickerQuery}
          onChange={(event) => setPickerQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            const highlighted = combobox.getHighlightedKey();
            const group = highlighted ? projectEntryByKey.get(highlighted)?.group : undefined;
            if (group && canPinProjectGroup(group) && isProjectPinShortcut(event, keybindings)) {
              event.preventDefault();
              event.stopPropagation();
              toggleProjectGroupPin(group);
            }
          }}
        />
        <ComboboxEmpty>
          <T>No matching projects.</T>
        </ComboboxEmpty>
        <VirtualizedComboboxList
          aria-multiselectable={additional}
          items={filteredKeys}
          controller={combobox}
          extraData={listExtraData}
          initialSelectedIndex={initialSelectedIndex}
          searchQuery={pickerQuery}
          renderItem={(key, index) => {
            const label = labelForKey(key);
            const entry = projectEntryByKey.get(key);
            const checked = entry && selected.has(entry.targetProject.id);
            return (
              <ComboboxItem
                key={key}
                index={index}
                aria-posinset={index + 1}
                aria-setsize={filteredKeys.length}
                disabled={disabled || (atLimit && !checked)}
                {...(additional ? { "aria-selected": checked } : {})}
                hideIndicator
                value={key}
              >
                {key === ADD_PROJECT_VALUE ? (
                  <FolderPlusIcon className="size-4 shrink-0" />
                ) : entry ? (
                  <ProjectScopeRowIcon isSelected={!!checked}>
                    <ProjectFavicon
                      project={additional ? entry.targetProject : entry.group}
                      fallbackProjects={groupIconFallbacks(entry.group.memberProjects, entry.group)}
                      className="size-4 shrink-0"
                      defer
                    />
                  </ProjectScopeRowIcon>
                ) : null}
                <SharedTooltipTrigger
                  render={<span className="min-w-0 flex-1 text-sm" />}
                  label={additional && entry ? entry.targetProject.workspaceRoot : label}
                >
                  <DraftProjectName value={label} />
                  {entry && (labelCounts.get(label) ?? 0) > 1 ? (
                    <span className="block truncate text-xs text-muted-foreground" dir="rtl">
                      <bdi>{entry.targetProject.workspaceRoot}</bdi>
                    </span>
                  ) : null}
                </SharedTooltipTrigger>
                {entry && canPinProjectGroup(entry.group) ? (
                  <ProjectPinButton
                    name={entry.group.displayName}
                    pinned={entry.group.pinned}
                    shortcutLabel={pinShortcutLabel}
                    onToggle={() => toggleProjectGroupPin(entry.group)}
                  />
                ) : null}
                {entry && showProjectEnvironments ? (
                  <ProjectEnvironmentBadge
                    group={entry.group}
                    primaryEnvironmentId={primaryEnvironmentId}
                    machineByEnvironmentId={environmentMachineById}
                  />
                ) : null}
              </ComboboxItem>
            );
          }}
        />
      </ComboboxPopup>
    </Combobox>
  );
}
