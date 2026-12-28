import type { DraftId } from "~/composerDraftStore";
import { useComposerDraftStore } from "~/composerDraftStore";
import type { ScopedProjectRef } from "@t3tools/contracts";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { T, useGT, Var } from "gt-react";
import { ListTreeIcon } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { useRef, type ReactNode } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { shortcutLabelForCommand } from "~/keybindings";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { moveDraftToProject } from "~/lib/moveDraftToProject";
import { useScratchProject } from "~/hooks/useScratchProject";
import { useClientSettings } from "~/hooks/useSettings";
import { isTriagePrompt } from "@t3tools/shared/triagePrompt";
import {
  isPickableProjectMember,
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import { useProjects } from "~/state/entities";
import { useEnvironments } from "~/state/environments";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ChatProjectPicker } from "./ChatProjectPicker";
import { InlineButton } from "../ui/button";
import {
  statusIcons as companionStatusIcons,
  useCompanionDraftHeroState,
} from "../companion/Companion";
import { DraftProjectName } from "./DraftProjectName";
import { DraftHeroProjectHeading } from "./DraftHeroProjectHeading";
import { TriageDraftHero } from "./TriageDraftHero";

const PROJECT_PLACEHOLDER = "{project}";
const ADDRESS_PLACEHOLDER = "{address}";

function renderCustomGreeting(
  template: string | undefined,
  addressNode: ReactNode,
  projectControl: ReactNode | null,
): { readonly content: ReactNode; readonly usedProjectControl: boolean } | null {
  const trimmed = template?.trim() ?? "";
  if (!trimmed) return null;
  const renderWithAddress = (text: string, prefix: string): ReactNode[] => {
    if (!text.includes(ADDRESS_PLACEHOLDER)) return [text];
    const parts = text.split(ADDRESS_PLACEHOLDER);
    const nodes: ReactNode[] = [];
    for (const [index, part] of parts.entries()) {
      if (part) nodes.push(part);
      if (index < parts.length - 1 && addressNode) {
        nodes.push(<span key={`${prefix}-${index}`}>{addressNode}</span>);
      }
    }
    return nodes;
  };
  if (projectControl !== null && trimmed.includes(PROJECT_PLACEHOLDER)) {
    const [before = "", ...rest] = trimmed.split(PROJECT_PLACEHOLDER);
    const after = rest.join(PROJECT_PLACEHOLDER);
    return {
      content: (
        <>
          {renderWithAddress(before, "before")}
          {projectControl}
          {renderWithAddress(after, "after")}
        </>
      ),
      usedProjectControl: true,
    };
  }
  return {
    content: renderWithAddress(trimmed, "body"),
    usedProjectControl: false,
  };
}

interface DraftHeroHeadlineProps {
  readonly draftId: DraftId | null;
  readonly activeProjectRef: ScopedProjectRef | null;
  readonly activeProjectTitle: string | null;
}

export function DraftHeroHeadline({
  draftId,
  activeProjectRef,
  activeProjectTitle,
}: DraftHeroHeadlineProps) {
  const gt = useGT();
  const companionHero = useCompanionDraftHeroState();
  const projects = useProjects();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const { environments } = useEnvironments();
  // A boolean, so typing in a draft does not re-render the hero.
  const isTriageDraftPrompt = useComposerDraftStore((store) =>
    draftId ? isTriagePrompt(store.getComposerDraft(draftId)?.prompt ?? "") : false,
  );
  const groupName = useComposerDraftStore((store) =>
    draftId ? (store.getDraftSession(draftId)?.group?.name ?? null) : null,
  );
  // A machine with Thread groups off starts the thread ungrouped, so the draft names no group.
  const sendsToGroup =
    environments.find((entry) => entry.environmentId === activeProjectRef?.environmentId)
      ?.serverConfig?.settings.threadGroupsEnabled === true;
  const openAddProject = () => openCommandPalette({ open: "add-project", draftId });
  const { scratchEnvironmentId, scratchWorkspaceRootFor, openScratchProject } = useScratchProject();
  const openProjectDraft = useNewThreadHandler();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);

  const hasResolvedProject = activeProjectTitle !== null;
  const canChooseProject = projects.some(isPickableProjectMember);
  const activeProject =
    activeProjectRef === null
      ? null
      : (projects.find(
          (project) =>
            project.environmentId === activeProjectRef.environmentId &&
            project.id === activeProjectRef.projectId,
        ) ?? null);
  const resolvedProjectTitle = activeProject
    ? resolveProjectDisplayTitle(activeProject, projects, projectGroupingSettings)
    : activeProjectTitle;
  const scratchTargetEnvironmentId = scratchEnvironmentId(activeProjectRef?.environmentId ?? null);
  const scratchWorkspaceRoot = scratchWorkspaceRootFor(scratchTargetEnvironmentId);
  const isScratchDraft =
    activeProject !== null &&
    isScratchProject(activeProject, scratchWorkspaceRootFor(activeProject.environmentId));

  // The picker can change the draft's target while the no-project home is
  // still being opened; a stale continuation must not retarget it again. Picking
  // a project clears the pending request, and the draft session is compared
  // against the store when the scratch project arrives.
  const pendingScratchRef = useRef<symbol | null>(null);
  const draftTargetKey = () => {
    const session = draftId ? useComposerDraftStore.getState().getDraftSession(draftId) : null;
    return session
      ? `${session.environmentId}:${session.projectId}:${session.logicalProjectKey}`
      : null;
  };
  const selectProject = (project: (typeof projects)[number]) => {
    if (!draftId) {
      return;
    }
    pendingScratchRef.current = null;
    if (!moveDraftToProject(draftId, project)) {
      const projectRef = scopeProjectRef(project.environmentId, project.id);
      const group = useComposerDraftStore.getState().getDraftSession(draftId)?.group;
      return group ? openProjectDraft(projectRef, { group }) : openProjectDraft(projectRef);
    }
  };
  const startScratch = async (): Promise<boolean> => {
    if (scratchTargetEnvironmentId === null || isScratchDraft) {
      return false;
    }
    const request = Symbol("scratch");
    pendingScratchRef.current = request;
    const requestedTarget = draftTargetKey();
    const project = await openScratchProject(scratchTargetEnvironmentId);
    if (!project || pendingScratchRef.current !== request || draftTargetKey() !== requestedTarget) {
      return false;
    }
    pendingScratchRef.current = null;
    await selectProject(project);
    return true;
  };

  const projectSelector = canChooseProject ? (
    <ChatProjectPicker
      mode="primary"
      activeProjectRef={activeProjectRef}
      resolvedProjectTitle={resolvedProjectTitle}
      isScratchDraft={isScratchDraft}
      scratchWorkspaceRootFor={scratchWorkspaceRootFor}
      onSelectProject={selectProject}
      onOpenAddProject={openAddProject}
    />
  ) : (
    <button
      type="button"
      onClick={openAddProject}
      className="pointer-events-auto inline min-w-0 max-w-full cursor-pointer border-muted-foreground/35 border-b border-dotted text-muted-foreground/60 transition-colors hover:border-muted-foreground/60 hover:text-muted-foreground/80 focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <DraftProjectName value={resolvedProjectTitle ?? gt`Add a project`} singleLine />
    </button>
  );

  const noProjectShortcut = shortcutLabelForCommand(keybindings, "chat.newWithoutProject");
  const orStartWithoutProject =
    scratchWorkspaceRoot !== null && !isScratchDraft && (hasResolvedProject || canChooseProject) ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <InlineButton
              tone="muted"
              className="pointer-events-auto"
              onClick={() =>
                void startScratch().then((started) => {
                  if (started) {
                    document.querySelector<HTMLElement>("[data-draft-project-trigger]")?.focus();
                  }
                })
              }
            />
          }
        >
          <T>or start without a project</T>
        </TooltipTrigger>
        {noProjectShortcut ? <TooltipPopup side="bottom">{noProjectShortcut}</TooltipPopup> : null}
      </Tooltip>
    ) : null;

  if (isScratchDraft && isTriageDraftPrompt) {
    const environment = environments.find(
      (entry) => entry.environmentId === activeProject.environmentId,
    );
    return (
      <TriageDraftHero
        machineLabel={environment?.label ?? null}
        serverVersion={environment?.serverConfig?.environment.serverVersion ?? null}
      />
    );
  }

  if (companionHero !== null) {
    const addressNode = companionHero.address ? (
      <span className="inline-block max-w-[10rem] truncate align-bottom">
        {companionHero.address}
      </span>
    ) : null;
    const projectControl = canChooseProject ? (
      <span className="inline-flex max-w-full items-baseline border-b border-dotted border-muted-foreground/45 align-baseline transition-colors hover:border-foreground/60">
        {projectSelector}
      </span>
    ) : (
      projectSelector
    );
    const hasStatusLine =
      companionHero.showReminder ||
      companionHero.action === "sleepy" ||
      companionHero.action === "sleeping";
    const StatusIcon = companionStatusIcons[companionHero.action];
    const bubbleKey = companionHero.showReminder ? "reminder" : companionHero.action;
    const customGreetingKey = companionHero.showReminder
      ? "reminder"
      : companionHero.action === "sleepy"
        ? "sleepy"
        : companionHero.action === "sleeping"
          ? "sleeping"
          : hasResolvedProject && !isScratchDraft
            ? "project"
            : isScratchDraft
              ? "scratch"
              : "noProject";
    const expectsProjectControl =
      customGreetingKey === "project" || customGreetingKey === "noProject";
    const customGreeting = renderCustomGreeting(
      companionHero.greetings?.[customGreetingKey],
      addressNode,
      expectsProjectControl ? projectControl : null,
    );
    const showProjectInSecondary =
      hasStatusLine ||
      isScratchDraft ||
      (customGreeting !== null && expectsProjectControl && !customGreeting.usedProjectControl);
    const bubbleContent =
      customGreeting !== null ? (
        customGreeting.content
      ) : companionHero.showReminder ? (
        addressNode ? (
          <T>
            <Var>{addressNode}</Var>, time to stretch and rest your eyes.
          </T>
        ) : (
          <T>Time to stretch and rest your eyes.</T>
        )
      ) : companionHero.action === "sleepy" ? (
        addressNode ? (
          <T>
            Getting a little sleepy, <Var>{addressNode}</Var>… want to look at something together?
          </T>
        ) : (
          <T>Getting a little sleepy… want to look at something together?</T>
        )
      ) : companionHero.action === "sleeping" ? (
        addressNode ? (
          <T>
            Just resting my eyes, <Var>{addressNode}</Var>. Call me whenever you’re ready.
          </T>
        ) : (
          <T>Just resting my eyes. Call me whenever you’re ready.</T>
        )
      ) : hasResolvedProject && !isScratchDraft ? (
        addressNode ? (
          <T>
            <Var>{addressNode}</Var>, want to work on <Var>{projectControl}</Var> today?
          </T>
        ) : (
          <T>
            Want to work on <Var>{projectControl}</Var> today?
          </T>
        )
      ) : isScratchDraft ? (
        addressNode ? (
          <T>
            Nothing picked yet. What’s on your mind, <Var>{addressNode}</Var>?
          </T>
        ) : (
          <T>Nothing picked yet. What’s on your mind?</T>
        )
      ) : addressNode ? (
        <T>
          <Var>{projectControl}</Var> whenever you’re ready, <Var>{addressNode}</Var>.
        </T>
      ) : (
        <T>
          <Var>{projectControl}</Var> whenever you’re ready.
        </T>
      );
    const secondaryAction = showProjectInSecondary ? (
      <>
        {projectSelector}
        {orStartWithoutProject ? (
          <>
            <span aria-hidden className="text-muted-foreground/60">
              ·
            </span>
            {orStartWithoutProject}
          </>
        ) : null}
      </>
    ) : (
      orStartWithoutProject
    );

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
        <div
          data-companion-hero-bubble=""
          className="pointer-events-auto relative mx-auto max-w-[min(36rem,100%)] rounded-3xl bg-muted px-4 py-2 text-center shadow-xs before:pointer-events-none before:absolute before:-top-1 before:left-1/2 before:size-2.5 before:-translate-x-1/2 before:rotate-45 before:rounded-xs before:bg-muted before:content-[''] sm:px-5 sm:py-2.5"
        >
          <h1
            data-companion-switch=""
            key={bubbleKey}
            className="max-w-full text-balance font-normal text-sm leading-6 text-foreground sm:text-base"
          >
            {hasStatusLine ? (
              <StatusIcon
                aria-hidden
                className="me-1.5 inline size-3.5 align-[-2px] text-muted-foreground"
              />
            ) : null}
            {bubbleContent}
          </h1>
        </div>
        {scratchWorkspaceRoot === null && !showProjectInSecondary ? null : (
          <p className="mt-1.5 flex min-h-6 w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs sm:text-sm">
            {secondaryAction}
          </p>
        )}
        {groupName === null || !sendsToGroup ? null : (
          <p className="mt-1 flex max-w-full items-center justify-center gap-1.5 text-muted-foreground text-xs sm:text-sm">
            <ListTreeIcon aria-hidden className="size-3.5 shrink-0" />
            <span className="min-w-0 truncate">{gt`In group ${{ name: groupName }}`}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
      {hasResolvedProject && !isScratchDraft ? (
        <DraftHeroProjectHeading projectName={resolvedProjectTitle ?? gt`Choose a project`}>
          {projectSelector}
        </DraftHeroProjectHeading>
      ) : (
        <h1 className="w-full text-center font-normal text-2xl text-foreground tracking-tight sm:text-3xl">
          {isScratchDraft ? (
            <T>What should we work on?</T>
          ) : canChooseProject ? (
            <T>
              <Var>{projectSelector}</Var> to start
            </T>
          ) : (
            <T>Add a project to start</T>
          )}
        </h1>
      )}
      {scratchWorkspaceRoot === null ? null : (
        <p className="mt-2 flex h-6 w-full items-center justify-center text-sm">
          {isScratchDraft ? projectSelector : orStartWithoutProject}
        </p>
      )}
      {groupName === null || !sendsToGroup ? null : (
        <p className="mt-2 flex max-w-full items-center justify-center gap-1.5 text-muted-foreground text-sm">
          <ListTreeIcon aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{gt`In group ${{ name: groupName }}`}</span>
        </p>
      )}
    </div>
  );
}
