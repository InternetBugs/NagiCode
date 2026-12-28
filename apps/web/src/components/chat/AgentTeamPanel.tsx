import { agentTeamRevertBlockers } from "@t3tools/contracts";
import type {
  AgentTeamAction,
  AgentTeamState,
  AgentTeamTask,
  CompanionAuthor,
  EnvironmentId,
  ModelSelection,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";
import { msg, useGT, useMessages } from "gt-react";
import { ChevronDownIcon, ExternalLinkIcon, UsersRoundIcon } from "lucide-react";
import { useState } from "react";
import { requestConfirmDialog } from "~/confirmDialog";
import { getAppModelOptionsForInstance } from "~/modelSelection";
import type { ProviderInstanceEntry } from "~/providerInstances";
import { useLinkedThreadOpener } from "~/state/linkedThreadView";
import { CompanionAvatar } from "../companion/CompanionAvatar";
import { GitActionsControl } from "../GitActionsControl";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { ProviderModelPicker } from "./ProviderModelPicker";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import type { ChatAgentTeam } from "./useChatAgentTeam";

const statuses = {
  off: msg("Off"),
  ready: msg("Ready"),
  running: msg("Running"),
  draining: msg("Finishing active tasks"),
  paused: msg("Paused"),
  stopped: msg("Stopped"),
  blocked: msg("Blocked"),
  completed: msg("Completed"),
  queued: msg("Queued"),
  starting: msg("Starting"),
  working: msg("Working"),
  waiting: msg("Waiting"),
  review: msg("In review"),
  merging: msg("Merging"),
  merged: msg("Merged"),
  failed: msg("Failed"),
  cancelled: msg("Cancelled"),
  skipped: msg("Skipped"),
  reverted: msg("Reverted"),
} satisfies Record<AgentTeamState["status"] | AgentTeamTask["status"], string>;

const roles = {
  implementation: msg("Implementation"),
  research: msg("Research"),
  review: msg("Review"),
  design: msg("Design"),
  test: msg("Testing"),
  general: msg("General"),
} satisfies Record<AgentTeamTask["role"], string>;

interface PanelProps {
  team: ChatAgentTeam;
  thread: ScopedThreadRef;
  companions: readonly CompanionAuthor[];
  providers: readonly ProviderInstanceEntry[];
  settings: Parameters<typeof getAppModelOptionsForInstance>[0];
  defaultModel: ModelSelection;
  onOpenThread: (id: ThreadId, environmentId: EnvironmentId, intent: "primary") => void;
}

type TaskProps = PanelProps & { task: AgentTeamTask };
type TaskAction = Extract<AgentTeamAction, { type: "task" }>;
type TaskUpdate = Omit<TaskAction, "type" | "threadId" | "taskId">;

function taskFinished(task: AgentTeamTask) {
  return task.status === "completed" || task.status === "merged" || task.status === "skipped";
}

function TaskControls({
  team,
  task,
  thread,
  companions,
  providers,
  settings,
  defaultModel,
}: TaskProps) {
  const gt = useGT();
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<"message" | "reassign" | null>(null);
  const [model, setModel] = useState<ModelSelection | null>(null);
  const [companionId, setCompanionId] = useState<string | null>(null);
  const selected = model ?? task.model ?? defaultModel;
  const run = (update: TaskUpdate) =>
    team.run({
      type: "task",
      threadId: thread.threadId,
      taskId: task.id,
      ...update,
    });
  const sendNote = async () => {
    if (await run({ action: "message", text: note.trim() })) {
      setNote("");
      setEditing(null);
    }
  };
  const reassign = async () => {
    if (
      await run({
        action: "reassign",
        ...(model ? { model } : {}),
        ...(companionId ? { companionId } : {}),
      })
    ) {
      setEditing(null);
      setModel(null);
      setCompanionId(null);
    }
  };
  const revert = async () => {
    if (
      await requestConfirmDialog(gt`Revert the changes from ${{ task: task.title }}?`, {
        variant: "destructive",
      })
    ) {
      await run({ action: "revert" });
    }
  };
  const { status } = task;
  const blockers =
    status === "merged" ? agentTeamRevertBlockers(team.state?.tasks ?? [], task.id) : [];
  if (blockers.length) {
    return (
      <div>
        <p>{gt`Resolve dependent tasks before reverting`}</p>
        <ul>
          {blockers.map((item) => (
            <li key={item.id}>{item.title}</li>
          ))}
        </ul>
      </div>
    );
  }
  const editable = !taskFinished(task) && status !== "merging";
  const canRetry = ["failed", "blocked", "cancelled", "reverted"].includes(status);
  const active = ["starting", "working", "waiting"].includes(status);
  const canMessage = !active || !!task.childThreadId || !!task.remoteChild;
  const chooseCompanion = companions.map(({ id, name }) => ({ value: id, label: name }));
  return (
    <fieldset disabled={team.busy} className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center gap-1">
        {status === "paused" ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => run({ action: "resume" })}
          >{gt`Resume`}</Button>
        ) : status === "queued" || active ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => run({ action: "pause" })}
          >{gt`Pause`}</Button>
        ) : null}
        {canRetry ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => run({ action: "retry" })}
          >{gt`Retry`}</Button>
        ) : null}
        {editable ? (
          <>
            <Button
              size="xs"
              variant="outline"
              onClick={() => run({ action: "priority", priority: task.priority + 1 })}
            >{gt`Raise priority`}</Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => run({ action: "priority", priority: task.priority - 1 })}
            >{gt`Lower priority`}</Button>
            <Button
              size="xs"
              variant="outline"
              aria-pressed={editing === "reassign"}
              onClick={() => setEditing(editing === "reassign" ? null : "reassign")}
            >{gt`Reassign`}</Button>
            <Button
              size="xs"
              variant="outline"
              disabled={!canMessage}
              aria-pressed={editing === "message"}
              onClick={() => setEditing(editing === "message" ? null : "message")}
            >{gt`Add instructions`}</Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => run({ action: "skip" })}
            >{gt`Skip`}</Button>
            {active || status === "paused" ? (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => run({ action: "stop" })}
              >{gt`Stop`}</Button>
            ) : null}
          </>
        ) : null}
        {status === "review" ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => run({ action: "review" })}
          >{gt`Request changes`}</Button>
        ) : null}
        {status === "merged" ? (
          <Button size="xs" variant="outline" onClick={revert}>{gt`Revert`}</Button>
        ) : null}
      </div>
      {editable && canMessage && editing === "message" ? (
        <div className="flex flex-wrap items-end justify-end gap-2">
          <Textarea
            rows={2}
            maxLength={32000}
            value={note}
            aria-label={gt`Add instructions`}
            onChange={(event) => setNote(event.target.value)}
          />
          <Button size="sm" disabled={!note.trim()} onClick={sendNote}>{gt`Send`}</Button>
        </div>
      ) : null}
      {editable && editing === "reassign" ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {chooseCompanion.length > 0 ? (
            <Select
              items={chooseCompanion}
              value={companionId ?? task.companionId}
              onValueChange={setCompanionId}
            >
              <SelectTrigger size="sm" aria-label={gt`Companion`}>
                <SelectValue placeholder={gt`Companion`} />
              </SelectTrigger>
              <SelectPopup>
                {chooseCompanion.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          ) : null}
          <ProviderModelPicker
            environmentId={thread.environmentId}
            activeInstanceId={selected.instanceId}
            model={selected.model}
            lockedProvider={null}
            instanceEntries={providers}
            modelOptionsByInstance={
              new Map(
                providers.map((entry) => [
                  entry.instanceId,
                  getAppModelOptionsForInstance(settings, entry),
                ]),
              )
            }
            onInstanceModelChange={(instanceId, modelName) =>
              setModel(createModelSelection(instanceId, modelName))
            }
            size="xs"
            disabled={team.busy}
          />
          <Button
            size="xs"
            disabled={!model && !companionId}
            onClick={reassign}
          >{gt`Apply`}</Button>
        </div>
      ) : null}
    </fieldset>
  );
}

function TaskRow(props: TaskProps) {
  const gt = useGT();
  const m = useMessages();
  const { task, team, thread } = props;
  const child = task.childThreadId;
  const linked = useLinkedThreadOpener(thread, task.remoteChild, task.title);
  const companion = props.companions.find((item) => item.id === task.companionId);
  const info = [
    [gt`Role`, m(roles[task.role])],
    [gt`Priority`, task.priority.toString()],
    [gt`Attempts`, task.attempts.toString()],
    [gt`Model`, task.model && `${task.model.instanceId} / ${task.model.model}`],
    [gt`Branch`, task.branch],
    [gt`Worktree`, task.worktreePath],
    [gt`Dependencies`, task.dependencies.join(", ")],
    [gt`Scope`, task.paths.join("\n")],
    [gt`Changed files`, task.changedPaths.join("\n")],
    [gt`Commits`, task.commits.join("\n")],
    [gt`Progress`, task.progress],
    [gt`Verification`, task.verification],
  ] as const;
  return (
    <Collapsible>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1 py-1">
        <div className="@container min-w-0 flex-[1_1_8rem]">
          <CollapsibleTrigger render={<Button variant="ghost" size="xs-multiline" />}>
            <ChevronDownIcon aria-hidden className="in-data-closed:-rotate-90" />
            <span className="max-w-[calc(100cqw-2.5rem)] text-start whitespace-normal wrap-anywhere">
              {task.title}
            </span>
          </CollapsibleTrigger>
        </div>
        {child || linked ? (
          <Button
            variant="ghost"
            size="xs"
            aria-label={gt`Open agent for ${{ task: task.title }}`}
            onClick={() =>
              child
                ? props.onOpenThread(child, thread.environmentId, "primary")
                : linked?.open("primary")
            }
          >
            {companion ? (
              <CompanionAvatar
                environmentId={thread.environmentId}
                companionId={companion.id}
                name={companion.name}
                size={18}
              />
            ) : (
              <ExternalLinkIcon aria-hidden />
            )}
            <span className="max-w-[min(6rem,calc(100cqw-3rem))] truncate">
              {companion?.name ?? task.remoteChild?.label ?? gt`Agent`}
            </span>
          </Button>
        ) : null}
        <span className="ms-auto px-1 text-muted-foreground">{m(statuses[task.status])}</span>
      </div>
      <CollapsiblePanel animate={false}>
        <div className="grid min-w-0 grid-cols-1 gap-2 px-1 pb-3 pt-1 wrap-anywhere">
          {task.description ? <p className="whitespace-pre-wrap">{task.description}</p> : null}
          <dl className="grid grid-cols-1 gap-x-3 gap-y-1 @min-[14rem]:grid-cols-[fit-content(40%)_minmax(0,1fr)]">
            {info.map(([label, value]) =>
              value ? (
                <div className="contents" key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="whitespace-pre-wrap">{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
          {team.canEdit && !team.delivered ? <TaskControls {...props} /> : null}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

export function AgentTeamPanel(props: PanelProps) {
  const gt = useGT();
  const m = useMessages();
  const { team, thread } = props;
  const { state } = team;
  if (!state) return null;
  const { tasks, status, branch, worktreePath, sourceBranch } = state;
  const done = tasks.filter(taskFinished).length;
  const running = tasks.filter((task) =>
    ["starting", "working", "waiting"].includes(task.status),
  ).length;
  const finished = tasks.length > 0 && done === tasks.length;
  const { delivered } = team;
  const canResume = status === "paused" || status === "stopped" || status === "blocked";
  const action = (type: "pause" | "resume" | "stop" | "deliver" | "keep") =>
    team.run({ type, threadId: thread.threadId });
  return (
    <section
      data-agent-team-panel
      className="dropdown-glass @container mx-auto flex min-h-16 w-full max-w-(--chat-content-max-width) flex-col overflow-hidden rounded-2xl text-xs"
    >
      <Collapsible
        className="flex min-h-0 flex-col overflow-y-auto overscroll-contain"
        defaultOpen={status !== "completed" && status !== "off"}
      >
        <div className="shrink-0 p-2 pb-1">
          <CollapsibleTrigger render={<ThreadDetailsControl part="row" />}>
            <UsersRoundIcon aria-hidden className="size-4 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{state.preset ?? gt`Agent team`}</span>
            <span className="max-w-1/3 truncate text-xs font-normal text-muted-foreground @max-[13rem]:hidden">
              {m(statuses[status])}
            </span>
            <ChevronDownIcon
              aria-hidden
              className="size-3.5 text-muted-foreground in-data-closed:-rotate-90"
            />
          </CollapsibleTrigger>
          <div className="px-2.5 pb-1 tabular-nums text-muted-foreground">
            <span className="@min-[13rem]:hidden">{m(statuses[status])} </span>
            {tasks.length > 0
              ? gt`${{ done }}/${{ total: tasks.length }} finished · ${{ running }}/${{ limit: state.concurrency }} active`
              : null}
          </div>
        </div>
        <CollapsiblePanel animate={false} className="min-h-10 overflow-y-auto overscroll-contain">
          <div className="grid min-w-0 grid-cols-1 gap-2 px-3 pt-1 pb-3 wrap-anywhere">
            {state.goal ? <p className="font-medium whitespace-pre-wrap">{state.goal}</p> : null}
            {finished ? (
              <dl className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                <div className="flex gap-1">
                  <dt>{gt`Commits`}</dt>
                  <dd>{new Set(tasks.flatMap((task) => task.commits)).size}</dd>
                </div>
                <div className="flex gap-1">
                  <dt>{gt`Changed files`}</dt>
                  <dd>{new Set(tasks.flatMap((task) => task.changedPaths)).size}</dd>
                </div>
                <div className="flex gap-1">
                  <dt>{gt`Verification`}</dt>
                  <dd>
                    {
                      tasks.filter((task) => task.status !== "skipped" && task.verification.trim())
                        .length
                    }
                    /{tasks.filter((task) => task.status !== "skipped").length}
                  </dd>
                </div>
              </dl>
            ) : null}
            {delivered && sourceBranch ? (
              <p className="text-muted-foreground">{gt`Merged into ${{ branch: sourceBranch }}`}</p>
            ) : null}
            {state.message ? (
              <p role="status" className="whitespace-pre-wrap text-muted-foreground">
                {state.message}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-1">
              {branch ? (
                <code className="me-auto">
                  {branch}
                  {sourceBranch ? ` → ${sourceBranch}` : null}
                </code>
              ) : null}
              {team.canEdit &&
              (finished || state.enabled || status === "draining") &&
              !delivered ? (
                <>
                  {canResume ? (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={team.busy}
                      onClick={() => action("resume")}
                    >{gt`Resume`}</Button>
                  ) : !finished ? (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={team.busy}
                      onClick={() => action("pause")}
                    >{gt`Pause`}</Button>
                  ) : null}
                  {status !== "stopped" && !finished ? (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={team.busy}
                      onClick={() => action("stop")}
                    >{gt`Stop`}</Button>
                  ) : null}
                  {finished && branch ? (
                    <div className="flex flex-wrap gap-1">
                      {sourceBranch ? (
                        <Button
                          size="xs-multiline"
                          disabled={team.busy}
                          onClick={() => action("deliver")}
                        >{gt`Merge into ${{ branch: sourceBranch }}`}</Button>
                      ) : null}
                      {status !== "completed" ? (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={team.busy}
                          onClick={() => action("keep")}
                        >{gt`Keep branch`}</Button>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
            {state.activity?.length ? (
              <Collapsible>
                <CollapsibleTrigger render={<Button variant="ghost" size="xs" />}>
                  <ChevronDownIcon aria-hidden className="in-data-closed:-rotate-90" />
                  {gt`Activity`} · {state.activity.length}
                </CollapsibleTrigger>
                <CollapsiblePanel>
                  <ol className="grid gap-2 p-2">
                    {state.activity.toReversed().map((event) => (
                      <li key={event.revision}>
                        <div className="text-muted-foreground">
                          {new Date(event.at).toLocaleTimeString()} · {event.fromTaskId}
                          {event.toTaskId ? ` → ${event.toTaskId}` : null}
                        </div>
                        <p className="whitespace-pre-wrap">{event.text}</p>
                      </li>
                    ))}
                  </ol>
                </CollapsiblePanel>
              </Collapsible>
            ) : null}
            {tasks.length > 0 ? (
              <div className="min-w-0 divide-y">
                {tasks.map((task) => (
                  <TaskRow key={task.id} {...props} task={task} />
                ))}
              </div>
            ) : null}
            {worktreePath && branch && finished && !delivered ? (
              <GitActionsControl
                target={{ key: worktreePath, cwd: worktreePath, name: branch }}
                threadRef={thread}
                owner={{ threadId: thread.threadId }}
                showChanges={false}
              />
            ) : null}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </section>
  );
}
