import { threadProjectChoices } from "@t3tools/client-runtime/state/projects";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ProjectId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { XIcon } from "lucide-react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useProjects } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { textDirection } from "~/textDirection";
import { Button } from "../ui/button";
import { ProjectFavicon } from "../ProjectFavicon";
import { ChatProjectPicker } from "./ChatProjectPicker";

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
  const update = useOrchestrationCommand(threadEnvironment.updateMetadata);
  const setDraft = useComposerDraftStore((store) => store.setDraftThreadContext);
  const { environmentId } = primary;
  const choices = threadProjectChoices(projects, primary, additionalProjectIds, scratchRoot);
  if (choices.length === 0) return null;
  const byId = new Map(choices.map((project) => [project.id, project]));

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
    try {
      await update({ environmentId, input: { threadId, projectChange: { projectId, included } } });
    } finally {
      onSavingChange(false);
    }
  };

  return (
    <div
      className="flex max-h-24 min-w-0 flex-wrap items-center gap-1 overflow-y-auto px-1 py-2"
      data-thread-projects
    >
      {additionalProjectIds.length > 0 ? (
        <span className="inline-flex min-w-0 items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground">
          <ProjectFavicon project={primary} className="size-3.5 shrink-0" />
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
        <ChatProjectPicker
          mode="additional"
          environmentId={environmentId}
          choices={choices}
          disabled={disabled}
          onChange={(id, included) => void change(id, included)}
        />
      ) : null}
    </div>
  );
}
