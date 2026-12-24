import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { type EnvironmentId, type ScopedProjectRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { useComposerDraftStore, type DraftId } from "~/composerDraftStore";
import { contextMenuSourceOf } from "~/contextMenuSource";
import type { NewThreadHandler } from "~/hooks/useHandleNewThread";
import { cn, newThreadId } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { CompanionAvatar } from "../companion/CompanionAvatar";
import { sendTeamCommand } from "../companion/Team";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";
import { companionDragType, sidebarDirectories, type CompanionFilter } from "./sidebarCompanions";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

interface BarProps {
  threads: readonly EnvironmentThreadShell[];
  draftIds: readonly DraftId[];
  projects: readonly EnvironmentProject[];
  scopedProjectKeys: ReadonlySet<string> | null;
  currentProject: ScopedProjectRef | null;
  defaultProject: ScopedProjectRef | null;
  environmentLabels: ReadonlyMap<EnvironmentId, string>;
  selected: CompanionFilter | null;
  onSelect: (filter: CompanionFilter | null) => void;
  onNewThread: NewThreadHandler;
  onNavigate: () => void;
}

export function SidebarCompanionBar(props: BarProps) {
  const gt = useGT();
  const navigate = useNavigate();
  const directories = useAtomValue(sidebarDirectories);
  const sessions = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  if (!directories.length) return null;
  const counts = new Map(
    directories.map(({ environmentId, participants }) => [
      environmentId,
      { participants, totals: new Map<string, number>() },
    ]),
  );
  const countThread = (environmentId: EnvironmentId, threadId: EnvironmentThreadShell["id"]) => {
    const directory = counts.get(environmentId);
    if (!directory) return;
    for (const id of directory.participants(threadId).ids) {
      directory.totals.set(id, (directory.totals.get(id) ?? 0) + 1);
    }
  };
  const archivedProjectKeys = new Set(
    props.projects
      .filter((project) => project.archivedAt != null)
      .map((project) => `${project.environmentId}:${project.id}`),
  );
  for (const thread of props.threads) {
    if (
      thread.settledOverride === "settled" ||
      archivedProjectKeys.has(`${thread.environmentId}:${thread.projectId}`)
    )
      continue;
    countThread(thread.environmentId, thread.id);
  }
  for (const id of props.draftIds) {
    const session = sessions[id];
    if (session) countThread(session.environmentId, session.threadId);
  }
  const manage = (environmentId: EnvironmentId) => {
    props.onNavigate();
    void navigate({
      to: "/settings/companion",
      search: { machine: environmentId, tab: "profile" },
    });
  };
  const openMenu = async (event: MouseEvent, filter: CompanionFilter, name: string) => {
    event.preventDefault();
    const api = readLocalApi();
    if (!api) return;
    const { environmentId, companionId } = filter;
    const projects = props.projects.filter(
      (project) =>
        project.environmentId === environmentId &&
        project.archivedAt == null &&
        (!props.scopedProjectKeys || props.scopedProjectKeys.has(`${environmentId}:${project.id}`)),
    );
    const project =
      projects.find(
        (item) =>
          item.id === props.currentProject?.projectId &&
          environmentId === props.currentProject.environmentId,
      ) ??
      projects.find(
        (item) =>
          item.id === props.defaultProject?.projectId &&
          environmentId === props.defaultProject.environmentId,
      ) ??
      projects[0];
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        [
          ...(project
            ? [
                {
                  id: "new-thread",
                  label: gt`New thread with ${{ name }} in ${{ project: project.title }}`,
                },
              ]
            : []),
          { id: "manage", label: gt`Manage companions`, icon: "settings" },
        ],
        { x: event.clientX, y: event.clientY },
        contextMenuSourceOf(event),
      ),
    );
    if (clicked._tag === "Failure") return;
    if (clicked.value === "manage") return manage(environmentId);
    if (!project || clicked.value !== "new-thread") return;
    const reservedThreadId = newThreadId();
    const opened = await settlePromise(async () => {
      await sendTeamCommand(environmentId, {
        type: "members",
        action: "lead",
        threadId: reservedThreadId,
        companionId,
      });
      await props.onNewThread(scopeProjectRef(environmentId, project.id), { reservedThreadId });
    });
    if (opened._tag === "Failure") {
      toastManager.add({ type: "error", title: gt`Could not create thread` });
      return;
    }
    props.onNavigate();
  };
  return (
    <div className="flex min-w-0 items-center gap-3 overflow-x-auto px-1 py-1.5 [scrollbar-width:thin]">
      {directories.map(({ environmentId, roster }) => {
        const label =
          directories.length > 1 ? props.environmentLabels.get(environmentId) : undefined;
        return (
          <div
            key={environmentId}
            className="flex shrink-0 items-center gap-2"
            role="group"
            aria-label={label ?? gt`Companions`}
          >
            {label && (
              <span className="max-w-16 truncate text-xs text-sidebar-muted-foreground">
                {label}
              </span>
            )}
            {[...roster].map(([companionId, { name }]) => {
              const selected =
                props.selected?.environmentId === environmentId &&
                props.selected.companionId === companionId;
              const filter = { environmentId, companionId };
              const count = counts.get(environmentId)?.totals.get(companionId) ?? 0;
              if (count === 0 && !selected) return null;
              return (
                <SharedTooltipTrigger
                  key={companionId}
                  label={name}
                  render={
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={name + " · " + count}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "copy";
                        event.dataTransfer.setData(companionDragType, environmentId);
                        event.dataTransfer.setData(
                          companionDragType + "/" + environmentId.toLowerCase(),
                          companionId,
                        );
                      }}
                      onClick={() => props.onSelect(selected ? null : filter)}
                      onContextMenu={(event) => void openMenu(event, filter, name)}
                      className={cn(
                        "relative flex shrink-0 cursor-grab rounded-full p-0.5 outline-none select-none hover:ring-2 hover:ring-inset hover:ring-primary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing",
                        selected && "ring-2 ring-inset ring-primary",
                      )}
                    />
                  }
                >
                  <CompanionAvatar
                    environmentId={environmentId}
                    companionId={companionId}
                    name={name}
                    size={32}
                  />
                  <span
                    className={cn(
                      "absolute -end-1 -bottom-0.5 min-w-3.5 rounded-full px-0.5 text-center text-3xs leading-3.5 font-medium tabular-nums ring-1 ring-sidebar",
                      selected
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-sidebar-foreground",
                    )}
                  >
                    {count}
                  </span>
                </SharedTooltipTrigger>
              );
            })}
            <SidebarHeaderIconButton
              label={gt`Manage companions`}
              onClick={() => manage(environmentId)}
            >
              <PlusIcon />
            </SidebarHeaderIconButton>
          </div>
        );
      })}
    </div>
  );
}
