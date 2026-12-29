import {
  agentTeamRevertBlockers,
  type AgentTeamActivityEntry,
  type AgentTeamConflict,
  type AgentTeamMember,
  type AgentTeamState,
  type AgentTeamTask,
  type CompanionAuthor,
  type EnvironmentId,
  type ModelSelection,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  AlertTriangleIcon,
  BotIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  FileDiffIcon,
  PanelRightOpenIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SquareIcon,
  Undo2Icon,
  UsersRoundIcon,
} from "lucide-react";
import { requestConfirmDialog } from "~/confirmDialog";
import { cn } from "~/lib/utils";
import type { getAppModelOptionsForInstance } from "~/modelSelection";
import type { ProviderInstanceEntry } from "~/providerInstances";
import { useLinkedThreadOpener } from "~/state/linkedThreadView";
import { CompanionAvatar } from "../companion/CompanionAvatar";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import type { ChatAgentTeam } from "./useChatAgentTeam";
import { WorkgroupMemberAvatar } from "./WorkgroupMemberBar";

const statuses = {
  off: msg("Off"),
  ready: msg("Ready"),
  running: msg("Running"),
  draining: msg("Wrapping up"),
  paused: msg("Paused"),
  stopped: msg("Stopped"),
  blocked: msg("Needs decision"),
  completed: msg("Completed"),
  queued: msg("Queued"),
  starting: msg("Starting"),
  working: msg("Working"),
  waiting: msg("Waiting"),
  review: msg("In review"),
  merging: msg("Merging"),
  merged: msg("Applied"),
  failed: msg("Failed"),
  cancelled: msg("Cancelled"),
  skipped: msg("Skipped"),
  reverted: msg("Undone"),
} satisfies Record<AgentTeamState["status"] | AgentTeamTask["status"], string>;

interface PanelProps {
  team: ChatAgentTeam;
  thread: ScopedThreadRef;
  companions: readonly CompanionAuthor[];
  providers: readonly ProviderInstanceEntry[];
  settings: Parameters<typeof getAppModelOptionsForInstance>[0];
  defaultModel: ModelSelection;
  onOpenThread: (id: ThreadId, environmentId: EnvironmentId, intent: "primary") => void;
  onInspectTask?: (childThreadId: ThreadId) => void;
  onOpenDiff?: () => void;
  onOpenPanel?: () => void;
}

function taskFinished(task: AgentTeamTask) {
  return task.status === "completed" || task.status === "merged" || task.status === "skipped";
}

function taskStatusBadgeVariant(
  status: AgentTeamTask["status"],
): "success" | "warning" | "error" | "info" | "outline" {
  switch (status) {
    case "working":
    case "starting":
    case "merging":
      return "info";
    case "completed":
    case "merged":
      return "success";
    case "waiting":
    case "review":
    case "paused":
      return "warning";
    case "blocked":
    case "failed":
      return "error";
    default:
      return "outline";
  }
}

function resolveMemberForTask(
  task: AgentTeamTask,
  members: readonly AgentTeamMember[],
  companions: readonly CompanionAuthor[],
): AgentTeamMember {
  const matched = members.find(
    (item) =>
      (task.memberId !== null && task.memberId !== undefined && item.id === task.memberId) ||
      (task.companionId !== null && item.companionId === task.companionId),
  );
  if (matched) return matched;
  const companion = companions.find((item) => item.id === task.companionId);
  if (companion) {
    return {
      id: companion.id,
      kind: "companion",
      name: companion.name,
      role: task.role,
      model: task.model,
      companionId: companion.id,
    };
  }
  return {
    id: task.memberId ?? task.id,
    kind: "role",
    name: task.remoteChild?.label ?? task.role,
    role: task.role,
    model: task.model,
    companionId: null,
  };
}

function avatarStatusForTask(
  status: AgentTeamTask["status"],
): "idle" | "working" | "waiting" | "done" | "conflict" {
  if (status === "working" || status === "starting" || status === "merging") return "working";
  if (status === "waiting" || status === "review") return "waiting";
  if (status === "blocked" || status === "failed") return "conflict";
  if (status === "completed" || status === "merged") return "done";
  return "idle";
}

function ConflictDecisionCard(props: {
  conflict: AgentTeamConflict;
  task: AgentTeamTask | undefined;
  team: ChatAgentTeam;
  onOpenDiff?: () => void;
}) {
  const gt = useGT();
  const { conflict, task, team } = props;
  const isMergeConflict = conflict.kind === "merge_conflict" || conflict.kind === "out_of_scope";
  return (
    <div
      data-workgroup-conflict-card
      className="flex flex-col gap-2 rounded-xl border border-warning/40 bg-warning-surface p-2.5 text-xs"
    >
      <div className="flex items-start gap-2">
        <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">
            {task ? gt`Decision needed: ${{ title: task.title }}` : gt`Decision needed`}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{conflict.summary}</p>
        </div>
      </div>

      {conflict.paths.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {conflict.paths.slice(0, 6).map((filePath) => (
            <Badge key={filePath} size="sm" variant="outline">
              {filePath}
            </Badge>
          ))}
        </div>
      ) : null}

      {team.canEdit ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {props.onOpenDiff ? (
            <Button size="xs" variant="outline" onClick={props.onOpenDiff}>
              <FileDiffIcon aria-hidden />
              <T>View diff</T>
            </Button>
          ) : null}
          {isMergeConflict ? (
            <>
              <Button
                size="xs"
                disabled={team.busy}
                onClick={() => void team.resolveConflict(conflict.id, "keep_theirs")}
              >
                <T>Keep member changes</T>
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={team.busy}
                onClick={() => void team.resolveConflict(conflict.id, "keep_ours")}
              >
                <T>Keep current</T>
              </Button>
            </>
          ) : null}
          <Button
            size="xs"
            variant="outline"
            disabled={team.busy}
            onClick={() => void team.resolveConflict(conflict.id, "lead_resolve")}
          >
            <BotIcon aria-hidden />
            <T>Ask lead to resolve</T>
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={team.busy}
            onClick={() => void team.resolveConflict(conflict.id, "retry")}
          >
            <RotateCcwIcon aria-hidden />
            <T>Retry</T>
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={team.busy}
            onClick={() => void team.resolveConflict(conflict.id, "skip")}
          >
            <T>Skip</T>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function RoundDeliveryCard(props: {
  state: AgentTeamState;
  team: ChatAgentTeam;
  thread: ScopedThreadRef;
  companions: readonly CompanionAuthor[];
  onOpenDiff?: () => void;
}) {
  const gt = useGT();
  const { state, team, thread } = props;
  const summary = state.roundSummary;
  if (!summary) return null;

  const revertableTasks = state.tasks.filter(
    (task) =>
      task.status === "merged" && agentTeamRevertBlockers(state.tasks, task.id).length === 0,
  );

  const handleUndoRound = async () => {
    const confirmed = await requestConfirmDialog(
      gt`Undo all changes from this workgroup round and restore your previous workspace snapshot?`,
      { variant: "destructive" },
    );
    if (confirmed) await team.undoRound();
  };

  const handleRevertMember = async (task: AgentTeamTask) => {
    const confirmed = await requestConfirmDialog(
      gt`Undo the changes made by ${{ task: task.title }}?`,
      { variant: "destructive" },
    );
    if (confirmed) {
      await team.run({
        type: "task",
        threadId: thread.threadId,
        taskId: task.id,
        action: "revert",
      });
    }
  };

  return (
    <div
      data-workgroup-delivery-card
      className="flex flex-col gap-2 rounded-xl border border-success/30 bg-success/8 p-2.5 text-xs"
    >
      <div className="flex items-start gap-2">
        <CheckCircle2Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">
            {summary.appliedToWorkspace ? (
              <T>Changes applied to your workspace</T>
            ) : (
              <T>Round summary</T>
            )}
          </p>
          <p className="mt-0.5 text-muted-foreground">{summary.note}</p>
        </div>
      </div>

      {summary.changedPaths.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {summary.changedPaths.slice(0, 6).map((filePath) => (
            <Badge key={filePath} size="sm" variant="outline">
              {filePath}
            </Badge>
          ))}
          {summary.changedPaths.length > 6 ? (
            <Badge size="sm" variant="outline">
              +{summary.changedPaths.length - 6}
            </Badge>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {props.onOpenDiff ? (
          <Button size="xs" variant="outline" onClick={props.onOpenDiff}>
            <FileDiffIcon aria-hidden />
            <T>View diff</T>
          </Button>
        ) : null}
        {team.canEdit && summary.undoable ? (
          <Button size="xs" variant="outline" disabled={team.busy} onClick={handleUndoRound}>
            <Undo2Icon aria-hidden />
            <T>Undo whole round</T>
          </Button>
        ) : null}
        {team.canEdit &&
          revertableTasks.map((task) => {
            const member = resolveMemberForTask(task, team.members, props.companions);
            return (
              <Button
                key={task.id}
                size="xs"
                variant="ghost"
                disabled={team.busy}
                onClick={() => void handleRevertMember(task)}
              >
                {gt`Undo ${{ name: member.name }}`}
              </Button>
            );
          })}
      </div>
    </div>
  );
}

function LayeredActivityFeed(props: {
  environmentId: EnvironmentId;
  activity: readonly AgentTeamActivityEntry[];
}) {
  const gt = useGT();
  const visible = props.activity.slice(-10).toReversed();
  if (visible.length === 0) return null;
  return (
    <Collapsible defaultOpen={visible.some((entry) => entry.kind === "conflict")}>
      <CollapsibleTrigger render={<Button variant="ghost" size="xs" />}>
        <ChevronDownIcon aria-hidden className="in-data-closed:-rotate-90" />
        {gt`Group updates`} · {props.activity.length}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <ol className="flex max-h-44 flex-col gap-1.5 overflow-y-auto pt-1.5">
          {visible.map((entry) => {
            const isBanter = entry.kind === "banter" || entry.kind === "claim";
            const isConflict = entry.kind === "conflict";
            const isDelivery = entry.kind === "delivery" || entry.kind === "report";
            const authorLabel = entry.authorName ?? entry.fromTaskId;
            return (
              <li
                key={entry.revision}
                className={cn(
                  "flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs",
                  isBanter
                    ? "bg-muted/35 text-muted-foreground"
                    : isConflict
                      ? "border border-warning/30 bg-warning-surface text-foreground"
                      : isDelivery
                        ? "border border-primary/25 bg-primary/5 text-foreground"
                        : "border border-border/50 bg-background/70 text-foreground",
                )}
              >
                {entry.companionId ? (
                  <CompanionAvatar
                    environmentId={props.environmentId}
                    companionId={entry.companionId}
                    name={authorLabel}
                    size={18}
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "truncate font-medium",
                        isBanter ? "text-foreground/80" : "text-foreground",
                      )}
                    >
                      {authorLabel}
                    </span>
                    <span className="ms-auto shrink-0 text-3xs text-muted-foreground tabular-nums">
                      {new Date(entry.at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap wrap-anywhere">{entry.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function CompactTaskCard(props: {
  task: AgentTeamTask;
  team: ChatAgentTeam;
  thread: ScopedThreadRef;
  companions: readonly CompanionAuthor[];
  onInspect: (childThreadId: ThreadId) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { task, team, thread } = props;
  const member = resolveMemberForTask(task, team.members, props.companions);
  const linked = useLinkedThreadOpener(thread, task.remoteChild, task.title);
  const canInspect = Boolean(task.childThreadId || linked);
  const latestLine = task.progress
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1);

  const handleInspect = () => {
    if (task.childThreadId) props.onInspect(task.childThreadId);
    else linked?.open("primary");
  };

  return (
    <div
      data-workgroup-task-card={task.id}
      className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-background/70 p-2 text-xs transition-colors hover:border-border"
    >
      <div className="flex min-w-0 items-center gap-2">
        <WorkgroupMemberAvatar
          environmentId={thread.environmentId}
          member={member}
          status={avatarStatusForTask(task.status)}
          size={22}
        />
        <button
          type="button"
          disabled={!canInspect}
          onClick={handleInspect}
          className="flex min-w-0 flex-1 flex-col text-left enabled:cursor-pointer"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-foreground">{task.title}</span>
            <span className="shrink-0 text-muted-foreground">· {member.name}</span>
          </div>
          {latestLine ? (
            <span className="line-clamp-1 text-muted-foreground">{latestLine}</span>
          ) : null}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {task.changedPaths.length > 0 ? (
            <Badge size="sm" variant="outline">
              {gt`${{ count: task.changedPaths.length }} files`}
            </Badge>
          ) : null}
          <Badge size="sm" variant={taskStatusBadgeVariant(task.status)}>
            {m(statuses[task.status])}
          </Badge>
          {canInspect ? (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Inspect live details for ${{ task: task.title }}`}
              title={gt`Inspect live details`}
              onClick={handleInspect}
            >
              <PanelRightOpenIcon aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function WorkgroupRightPanel(props: PanelProps) {
  const gt = useGT();
  const m = useMessages();
  const { team, thread } = props;
  const { state } = team;
  if (!state) return null;

  const { tasks, status } = state;
  const openConflicts = (state.conflicts ?? []).filter((conflict) => !conflict.resolved);
  const escalatedConflicts = openConflicts.filter((conflict) => conflict.leadAttempted);
  const leadHandlingConflicts = openConflicts.filter((conflict) => !conflict.leadAttempted);
  const hasRoundSummary = state.roundSummary !== null && state.roundSummary !== undefined;
  const hasActivity = (state.activity?.length ?? 0) > 0;
  if (tasks.length === 0 && openConflicts.length === 0 && !hasRoundSummary && !hasActivity) {
    return null;
  }

  const done = tasks.filter(taskFinished).length;
  const running = tasks.filter((task) =>
    ["starting", "working", "waiting"].includes(task.status),
  ).length;
  const finished = tasks.length > 0 && done === tasks.length;
  const canResume = status === "paused" || status === "stopped" || status === "blocked";

  const action = (type: "pause" | "resume" | "stop") =>
    team.run({ type, threadId: thread.threadId });

  const handleInspect = (childThreadId: ThreadId) => {
    if (props.onInspectTask) props.onInspectTask(childThreadId);
    else props.onOpenThread(childThreadId, thread.environmentId, "primary");
  };

  return (
    <section
      data-workgroup-right-panel
      className="flex min-w-0 flex-col gap-2.5 p-3 text-xs wrap-anywhere"
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <UsersRoundIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-semibold text-foreground">
            {state.goal || state.preset || gt`Workgroup`}
          </span>
          <Badge
            size="sm"
            variant={
              escalatedConflicts.length > 0
                ? "warning"
                : running > 0 || leadHandlingConflicts.length > 0
                  ? "info"
                  : finished
                    ? "success"
                    : "outline"
            }
          >
            {m(statuses[status])}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground tabular-nums">
          <span>
            {tasks.length > 0
              ? gt`${{ done }}/${{ total: tasks.length }} done · ${{ running }} active`
              : gt`${{ count: team.members.length }} in workgroup`}
          </span>
          {team.canEdit && !finished && tasks.length > 0 ? (
            <div className="flex items-center gap-1">
              {canResume ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={team.busy}
                  onClick={() => void action("resume")}
                >
                  <PlayIcon aria-hidden />
                  <T>Resume</T>
                </Button>
              ) : (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={team.busy}
                  onClick={() => void action("pause")}
                >
                  <PauseIcon aria-hidden />
                  <T>Pause</T>
                </Button>
              )}
              {status !== "stopped" ? (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={team.busy}
                  onClick={() => void action("stop")}
                >
                  <SquareIcon aria-hidden />
                  <T>Stop</T>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {leadHandlingConflicts.length > 0 ? (
        <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/40 px-2.5 py-1.5 text-muted-foreground">
          <BotIcon aria-hidden className="size-3.5 shrink-0 text-primary" />
          <span>
            <T>Lead is resolving a conflict with teammates behind the scenes…</T>
          </span>
        </div>
      ) : null}

      {escalatedConflicts.map((conflict) => (
        <ConflictDecisionCard
          key={conflict.id}
          conflict={conflict}
          task={tasks.find((item) => item.id === conflict.taskId)}
          team={team}
          {...(props.onOpenDiff ? { onOpenDiff: props.onOpenDiff } : {})}
        />
      ))}

      {hasRoundSummary ? (
        <RoundDeliveryCard
          state={state}
          team={team}
          thread={thread}
          companions={props.companions}
          {...(props.onOpenDiff ? { onOpenDiff: props.onOpenDiff } : {})}
        />
      ) : null}

      {tasks.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          {tasks.map((task) => (
            <CompactTaskCard
              key={task.id}
              task={task}
              team={team}
              thread={thread}
              companions={props.companions}
              onInspect={handleInspect}
            />
          ))}
        </div>
      ) : null}

      {state.activity?.length ? (
        <LayeredActivityFeed environmentId={thread.environmentId} activity={state.activity} />
      ) : null}
    </section>
  );
}

/**
 * Ultra-compact 2-line mini progress strip for the narrow left gutter.
 * Clicking opens the spacious WorkgroupRightPanel inside the right drawer.
 */
export function AgentTeamPanel(props: PanelProps) {
  const gt = useGT();
  const m = useMessages();
  const { team, thread, onOpenPanel } = props;
  const { state } = team;
  if (!state) return null;

  const { tasks, status } = state;
  const openConflicts = (state.conflicts ?? []).filter((conflict) => !conflict.resolved);
  const escalatedConflicts = openConflicts.filter((conflict) => conflict.leadAttempted);
  const leadHandlingConflicts = openConflicts.filter((conflict) => !conflict.leadAttempted);
  const hasRoundSummary = state.roundSummary !== null && state.roundSummary !== undefined;
  const hasActivity = (state.activity?.length ?? 0) > 0;
  if (tasks.length === 0 && openConflicts.length === 0 && !hasRoundSummary && !hasActivity) {
    return null;
  }

  // Fallback for popped-out windows that do not host a right panel.
  if (!onOpenPanel) {
    return (
      <section
        data-agent-team-panel
        className="dropdown-glass @container mx-auto flex w-full max-w-(--chat-content-max-width) flex-col overflow-hidden rounded-2xl"
      >
        <WorkgroupRightPanel {...props} />
      </section>
    );
  }

  const done = tasks.filter(taskFinished).length;
  const total = tasks.length;
  const runningTask = tasks.find((task) =>
    ["starting", "working", "waiting"].includes(task.status),
  );
  const finished = total > 0 && done === total;
  const progressPercent = total > 0 ? Math.round((done / total) * 100) : finished ? 100 : 0;

  const visibleMembers: Array<{
    readonly member: AgentTeamMember;
    readonly status: "idle" | "working" | "waiting" | "done" | "conflict";
  }> = [];
  const seenIds = new Set<string>();
  for (const task of tasks) {
    const member = resolveMemberForTask(task, team.members, props.companions);
    if (seenIds.has(member.id)) continue;
    seenIds.add(member.id);
    visibleMembers.push({ member, status: avatarStatusForTask(task.status) });
    if (visibleMembers.length >= 4) break;
  }
  if (visibleMembers.length === 0) {
    for (const member of team.members.slice(0, 4)) {
      visibleMembers.push({ member, status: "idle" });
    }
  }

  const subtitle =
    escalatedConflicts.length > 0
      ? gt`Lead escalated a decision`
      : leadHandlingConflicts.length > 0
        ? gt`Lead resolving conflict…`
        : hasRoundSummary && state.roundSummary?.appliedToWorkspace
          ? gt`Applied to workspace`
          : runningTask
            ? runningTask.title
            : total > 0
              ? gt`${{ done }}/${{ total }} done`
              : gt`${{ count: team.members.length }} in workgroup`;

  const badgeText =
    escalatedConflicts.length > 0
      ? gt`Decision`
      : total > 0
        ? `${done}/${total}`
        : m(statuses[status]);

  return (
    <section
      data-agent-team-panel
      className={cn(
        "dropdown-glass mx-auto flex w-full max-w-(--chat-content-max-width) flex-col overflow-hidden rounded-xl border text-xs transition-colors",
        escalatedConflicts.length > 0
          ? "border-warning/60"
          : finished && hasRoundSummary
            ? "border-success/40"
            : "border-border/60",
      )}
    >
      <button
        type="button"
        onClick={onOpenPanel}
        aria-label={gt`Open workgroup panel`}
        className="flex w-full cursor-pointer flex-col gap-1.5 px-2.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <UsersRoundIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-medium text-foreground">
            {state.goal || state.preset || gt`Workgroup`}
          </span>
          <Badge
            size="sm"
            variant={
              escalatedConflicts.length > 0
                ? "warning"
                : runningTask || leadHandlingConflicts.length > 0
                  ? "info"
                  : finished
                    ? "success"
                    : "outline"
            }
          >
            {badgeText}
          </Badge>
          <PanelRightOpenIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </div>

        <div className="flex min-w-0 items-center gap-2">
          {visibleMembers.length > 0 ? (
            <div className="flex shrink-0 items-center -space-x-1">
              {visibleMembers.map(({ member, status: memberStatus }) => (
                <WorkgroupMemberAvatar
                  key={member.id}
                  environmentId={thread.environmentId}
                  member={member}
                  status={memberStatus}
                  size={16}
                />
              ))}
            </div>
          ) : null}
          <span className="min-w-0 flex-1 truncate text-2xs text-muted-foreground">{subtitle}</span>
        </div>

        {total > 0 ? (
          <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                escalatedConflicts.length > 0
                  ? "bg-warning"
                  : finished
                    ? "bg-success"
                    : "bg-primary",
              )}
              style={{ width: `${Math.max(progressPercent, runningTask ? 12 : 0)}%` }}
            />
          </div>
        ) : null}
      </button>
    </section>
  );
}
