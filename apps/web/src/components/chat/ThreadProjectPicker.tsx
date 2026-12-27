import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { isPickableProjectMember } from "@t3tools/client-runtime/state/project-grouping";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { PROJECT_TRACKED_FOLDERS_MAX, type ProjectId, type ThreadId } from "@t3tools/contracts";
import {
  foldSearchText,
  isSameOrInsideProjectPath,
  normalizeProjectPathForComparison,
} from "@t3tools/shared/path";
import { T, useGT } from "gt-react";
import { FolderIcon, FolderPlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useProjects } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { textDirection } from "~/textDirection";
import { Button } from "../ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemDetail,
  MenuItemLabel,
  MenuPopup,
  MenuSearchInput,
  MenuTrigger,
} from "../ui/menu";
import { useComposerMenuProps } from "./composerEventScope";

export function ThreadProjectPicker({
  primary,
  draftId,
  threadId,
  additionalProjectIds = [],
  scratchRoot,
  disabled,
  worktree,
  onSavingChange,
}: {
  primary: EnvironmentProject;
  draftId: DraftId | null;
  threadId: ThreadId;
  additionalProjectIds: ReadonlyArray<ProjectId> | undefined;
  scratchRoot: string | null;
  disabled: boolean;
  worktree: boolean;
  onSavingChange: (saving: boolean) => void;
}) {
  const gt = useGT();
  const projects = useProjects();
  const menuProps = useComposerMenuProps();
  const update = useOrchestrationCommand(threadEnvironment.updateMetadata);
  const setDraft = useComposerDraftStore((store) => store.setDraftThreadContext);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(false);
  const { environmentId } = primary;
  const selected = new Set(additionalProjectIds);
  const local = projects.filter((project) => project.environmentId === environmentId);
  const byId = new Map(local.map((project) => [project.id, project]));
  const tracked = new Set(
    primary.trackedFolders?.map((folder) => normalizeProjectPathForComparison(folder.path)),
  );
  const query = foldSearchText(filter.trim());
  const choices = open
    ? local.filter((project) => {
        if (
          !selected.has(project.id) &&
          (!isPickableProjectMember(project) ||
            isScratchProject(project, scratchRoot) ||
            isSameOrInsideProjectPath(project.workspaceRoot, primary.workspaceRoot) ||
            tracked.has(normalizeProjectPathForComparison(project.workspaceRoot)))
        )
          return false;
        return (
          !query ||
          foldSearchText(project.title).includes(query) ||
          foldSearchText(project.workspaceRoot).includes(query)
        );
      })
    : [];

  const change = async (projectId: ProjectId, included: boolean) => {
    if (disabled || worktree) return;
    if (draftId !== null) {
      const draft = useComposerDraftStore.getState().getDraftSession(draftId);
      if (
        !draft ||
        draft.environmentId !== environmentId ||
        draft.projectId !== primary.id ||
        draft.promotedTo
      )
        return;
      const ids = new Set(draft.additionalProjectIds);
      if (included) ids.add(projectId);
      else ids.delete(projectId);
      setDraft(draftId, { additionalProjectIds: [...ids], environmentSelection: "manual" });
      return;
    }
    onSavingChange(true);
    await update({ environmentId, input: { threadId, projectChange: { projectId, included } } });
    onSavingChange(false);
  };

  return (
    <div
      className="flex max-h-24 min-w-0 flex-wrap items-center gap-1 overflow-y-auto px-1 pb-2"
      data-thread-projects
    >
      {selected.size > 0 ? (
        <span className="inline-flex min-w-0 items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground">
          <FolderIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="max-w-40 truncate" dir={textDirection(primary.title)}>
            {primary.title}
          </span>
        </span>
      ) : null}
      {additionalProjectIds.map((id) => {
        const project = byId.get(id);
        const name = project?.title ?? id;
        return worktree ? (
          <span
            key={id}
            className="max-w-44 truncate rounded-md bg-muted px-2 py-1 text-xs"
            dir={textDirection(name)}
          >
            {name}
          </span>
        ) : (
          <Button
            key={id}
            variant="outline"
            size="xs"
            disabled={disabled}
            aria-label={gt`Remove ${{ name }} from this thread`}
            onClick={() => void change(id, false)}
          >
            <span className="max-w-40 truncate" dir={textDirection(name)}>
              {name}
            </span>
            <XIcon aria-hidden />
          </Button>
        );
      })}
      {!worktree ? (
        <MenuPrimitive.FilterProvider filter={null}>
          <Menu
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              if (!next) setFilter("");
            }}
          >
            <MenuTrigger
              render={<Button size="xs" variant="ghost-muted" />}
              disabled={disabled && !open}
            >
              <FolderPlusIcon aria-hidden />
              <T>Add project</T>
            </MenuTrigger>
            <MenuPopup side="top" align="start" {...menuProps}>
              <div className="w-80 max-w-[calc(100vw-3rem)]">
                <MenuSearchInput
                  autoFocus
                  render={<MenuPrimitive.Input />}
                  value={filter}
                  onChange={(event) => setFilter(event.currentTarget.value)}
                  placeholder={gt`Search projects...`}
                  aria-label={gt`Search projects`}
                />
                <MenuPrimitive.List>
                  <MenuGroup>
                    <MenuGroupLabel>
                      <T>Projects in this thread</T>
                    </MenuGroupLabel>
                    {choices.length === 0 ? (
                      <MenuItem disabled>
                        <T>No matching projects.</T>
                      </MenuItem>
                    ) : null}
                    {choices.map((project) => (
                      <MenuCheckboxItem
                        key={project.id}
                        checked={selected.has(project.id)}
                        disabled={
                          disabled ||
                          (!selected.has(project.id) &&
                            selected.size >= PROJECT_TRACKED_FOLDERS_MAX)
                        }
                        closeOnClick={false}
                        onCheckedChange={(checked) => void change(project.id, checked)}
                      >
                        <span className="flex min-w-0 flex-col">
                          <MenuItemLabel dir={textDirection(project.title)}>
                            {project.title}
                          </MenuItemLabel>
                          <MenuItemDetail>{project.workspaceRoot}</MenuItemDetail>
                        </span>
                      </MenuCheckboxItem>
                    ))}
                  </MenuGroup>
                </MenuPrimitive.List>
              </div>
            </MenuPopup>
          </Menu>
        </MenuPrimitive.FilterProvider>
      ) : null}
    </div>
  );
}
