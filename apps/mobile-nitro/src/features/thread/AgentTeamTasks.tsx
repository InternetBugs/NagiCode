import { useAtomValue } from "@effect/atom-react";
import {
  type AgentTeamAction,
  type AgentTeamTask,
  type AgentTeamState,
  agentTeamRevertBlockers,
  companionRoster,
  type ModelSelection,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { type M, msg } from "gt-i18n";
import { useState } from "react";
import { buildModelOptions } from "../modelPicker/modelOptions.ts";
import type { TeamUI, TeamServer, TeamTarget } from "./AgentTeamPanel.tsx";

type TaskCommand = Extract<AgentTeamAction, { type: "task" }>;
type GoalCommand = Extract<
  AgentTeamAction,
  { type: "pause" | "resume" | "stop" | "deliver" | "keep" }
>;
export type OpenChild = (ref: ScopedThreadRef, title: string) => void;
interface Controls {
  ui: TeamUI;
  m: M;
  state: AgentTeamState;
  target: TeamTarget;
  canEdit: boolean;
  busy: boolean;
  run: (command: TaskCommand | GoalCommand) => Promise<boolean>;
}

const status = {
  queued: msg("Queued"),
  starting: msg("Starting"),
  working: msg("Working"),
  waiting: msg("Waiting"),
  review: msg("In review"),
  merging: msg("Merging"),
  merged: msg("Merged"),
  completed: msg("Completed"),
  paused: msg("Paused"),
  blocked: msg("Blocked"),
  failed: msg("Failed"),
  cancelled: msg("Cancelled"),
  skipped: msg("Skipped"),
  reverted: msg("Reverted"),
} satisfies Record<AgentTeamTask["status"], string>;
const roles = {
  implementation: msg("Implementation"),
  research: msg("Research"),
  review: msg("Review"),
  design: msg("Design"),
  test: msg("Testing"),
  general: msg("General"),
} satisfies Record<AgentTeamTask["role"], string>;

const pause = msg("Pause");
const resume = msg("Resume");
const stop = msg("Stop");
const cancel = msg("Cancel");
const confirm = msg("Confirm");
const priority = msg("Priority");
const reassign = msg("Reassign");
const sendBack = msg("Send back for changes");
const instructions = msg("Add instructions");

export function GoalCard(props: Controls & { allFinished: boolean }) {
  const {
    ui: { Card, Label, Button, Row },
    state,
    m,
    busy,
    allFinished,
  } = props;
  const [confirming, setConfirming] = useState(false);
  const act = async (type: GoalCommand["type"]) => {
    if (await props.run({ type, threadId: props.target.threadId })) setConfirming(false);
  };
  const resumable =
    state.status === "paused" || state.status === "stopped" || state.status === "blocked";
  const active = state.status === "running" || state.status === "ready";
  return (
    <Card>
      <Label tone="title">{state.goal || m(msg("Overall goal"))}</Label>
      {!allFinished && state.branch ? (
        <Label>{[state.branch, state.sourceBranch].filter(Boolean).join(" → ")}</Label>
      ) : null}
      {!allFinished && state.worktreePath ? <Label tone="muted">{state.worktreePath}</Label> : null}
      {state.tokens > 0 || state.cost !== null ? (
        <Label tone="muted">
          {[
            m(msg`Tokens: ${{ count: state.tokens }}`),
            state.cost === null ? null : m(msg`Cost: ${{ amount: state.cost }}`),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Label>
      ) : null}
      {props.canEdit && state.enabled && !allFinished ? (
        confirming ? (
          <>
            <Label>{m(msg("Stop all tasks for this goal?"))}</Label>
            <Row>
              <Button
                disabled={busy}
                label={m(confirm)}
                tone="danger"
                onPress={() => void act("stop")}
              />
              <Button disabled={busy} label={m(cancel)} onPress={() => setConfirming(false)} />
            </Row>
          </>
        ) : (
          <Row>
            {active ? (
              <Button disabled={busy} label={m(pause)} onPress={() => void act("pause")} />
            ) : null}
            {resumable ? (
              <Button
                disabled={busy}
                tone="primary"
                label={m(resume)}
                onPress={() => void act("resume")}
              />
            ) : null}
            {active || state.status === "blocked" || state.status === "paused" ? (
              <Button
                disabled={busy}
                tone="danger"
                label={m(stop)}
                onPress={() => setConfirming(true)}
              />
            ) : null}
          </Row>
        )
      ) : null}
    </Card>
  );
}

function avatarStatus(status: AgentTeamTask["status"]) {
  if (status === "completed" || status === "merged") return "completed";
  if (status === "working" || status === "starting") return "working";
  if (status === "waiting" || status === "paused" || status === "blocked") return "waiting";
  if (status === "failed") return "failed";
  return "idle";
}

export function TaskSummary({
  task,
  environmentId,
  companionName,
  allFinished,
  ui: { Card, Label, Button, Row, Avatar },
  m,
  onSelect,
}: {
  task: AgentTeamTask;
  environmentId: TeamTarget["environmentId"];
  companionName: string | undefined;
  allFinished: boolean;
  ui: TeamUI;
  m: M;
  onSelect: () => void;
}) {
  return (
    <Card>
      {task.companionId && companionName ? (
        <Row>
          <Avatar
            environmentId={environmentId}
            author={{ id: task.companionId, name: companionName }}
            status={avatarStatus(task.status)}
          />
          <Label>{companionName}</Label>
        </Row>
      ) : null}
      <Label tone="title">{task.title}</Label>
      <Label tone="muted">
        {[m(status[task.status]), m(roles[task.role]), task.model?.model]
          .filter(Boolean)
          .join(" · ")}
      </Label>
      {allFinished && task.commits.length > 0 ? (
        <Label tone="muted">
          {[
            m(msg("Commits")),
            ...task.commits.slice(0, 3).map((sha) => sha.slice(0, 8)),
            task.commits.length > 3 ? "…" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Label>
      ) : null}
      {allFinished && task.verification ? (
        <Label>
          {[
            m(msg("Verification")),
            task.verification.length > 140
              ? task.verification.slice(0, 140) + "…"
              : task.verification,
          ].join(" · ")}
        </Label>
      ) : task.progress ? (
        <Label>
          {task.progress.length > 140 ? task.progress.slice(0, 140) + "…" : task.progress}
        </Label>
      ) : null}
      <Button tone="text" label={m(msg("Task details"))} onPress={onSelect} />
    </Card>
  );
}

type TaskChange = Omit<TaskCommand, "threadId" | "type" | "taskId">;

function Reassignment(props: {
  server: TeamServer;
  target: TeamTarget;
  task: AgentTeamTask;
  m: M;
  ui: TeamUI;
  busy: boolean;
  submit: (change: TaskChange) => void;
}) {
  const {
    server,
    target,
    task,
    m,
    ui: { Label, Row, Button, Field },
    busy,
  } = props;
  const config = useAtomValue(server.configValueAtom(target.environmentId));
  const settings = useAtomValue(server.settingsValueAtom(target.environmentId));
  const roster = settings ? [...companionRoster(settings).entries()] : [];
  const [companionId, setCompanionId] = useState(task.companionId);
  const [model, setModel] = useState<ModelSelection | null>(task.model);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const options = buildModelOptions(config, task.model, target.projectId ?? null).filter((option) =>
    [option.providerLabel, option.label, option.selection.model]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      {roster.length > 0 ? (
        <>
          <Label tone="title">{m(msg("Companion"))}</Label>
          <Row>
            {roster.map(([id, profile]) => (
              <Button
                key={id}
                label={profile.name}
                disabled={busy}
                tone={id === companionId ? "primary" : "secondary"}
                onPress={() => setCompanionId(id)}
              />
            ))}
          </Row>
        </>
      ) : null}
      <Label tone="title">{m(msg("Model"))}</Label>
      {model ? <Label>{[model.instanceId, model.model].join(" · ")}</Label> : null}
      <Field
        label={m(msg("Search models"))}
        initial=""
        editable={!busy}
        onChange={(value) => {
          setLimit(8);
          setQuery(value);
        }}
      />
      {options.slice(0, limit).map((option) => (
        <Button
          key={option.key}
          disabled={busy}
          label={[option.providerLabel, option.label].join(" · ")}
          tone={
            option.selection.instanceId === model?.instanceId &&
            option.selection.model === model.model
              ? "primary"
              : "secondary"
          }
          onPress={() => setModel(option.selection)}
        />
      ))}
      {options.length > limit ? (
        <Button label={m(msg("Show more"))} tone="text" onPress={() => setLimit(limit + 8)} />
      ) : null}
      <Button
        label={m(reassign)}
        tone="primary"
        disabled={busy || (companionId === task.companionId && model === task.model)}
        onPress={() =>
          props.submit({
            action: "reassign",
            ...(companionId && companionId !== task.companionId ? { companionId } : {}),
            ...(model && model !== task.model ? { model } : {}),
          })
        }
      />
    </>
  );
}

const taskOperations = {
  pause,
  resume,
  stop,
  retry: msg("Retry"),
  skip: msg("Skip"),
  review: sendBack,
  revert: msg("Revert merge"),
  message: instructions,
  priority,
  reassign,
} satisfies Record<TaskCommand["action"], string>;

function actionsFor(task: AgentTeamTask): TaskCommand["action"][] {
  switch (task.status) {
    case "merged":
      return ["revert"];
    case "review":
      return ["review", "message", "reassign"];
    case "merging":
    case "completed":
    case "skipped":
      return [];
    case "reverted":
    case "cancelled":
    case "failed":
      return ["retry", "reassign", "priority", "message"];
    case "paused":
    case "blocked":
      return ["resume", "priority", "message", "reassign", "skip", "stop"];
    case "queued":
      return ["priority", "message", "reassign", "pause", "skip", "stop"];
    case "starting":
    case "working":
    case "waiting":
      return ["pause", "message", "priority", "reassign", "stop"];
  }
}

function TaskControls(props: Controls & { task: AgentTeamTask; server: TeamServer }) {
  const {
    task,
    busy,
    ui: { Card, Label, Row, Button, Field },
    m,
    target,
  } = props;
  const [selected, setSelected] = useState<TaskCommand["action"] | null>(null);
  const [text, setText] = useState("");
  const submit = async (change: TaskChange) => {
    if (await props.run({ type: "task", taskId: task.id, threadId: target.threadId, ...change })) {
      setSelected(null);
      setText("");
    }
  };
  const actions = actionsFor(task);
  if (!actions.length) return null;
  const blockers =
    task.status === "merged" ? agentTeamRevertBlockers(props.state.tasks, task.id) : [];
  if (blockers.length) {
    return (
      <Card>
        <Label tone="title">{m(msg("Resolve dependent tasks before reverting"))}</Label>
        {blockers.map((item) => (
          <Label key={item.id}>{`${item.title} · ${m(status[item.status])}`}</Label>
        ))}
      </Card>
    );
  }
  const action = selected && actions.includes(selected) ? selected : null;
  if (!action)
    return (
      <Card>
        <Row>
          {actions.map((key) => (
            <Button
              key={key}
              label={m(taskOperations[key])}
              disabled={busy}
              tone={key === "stop" || key === "revert" ? "danger" : "secondary"}
              onPress={() => {
                if (key === "pause" || key === "resume" || key === "retry") {
                  void submit({ action: key });
                  return;
                }
                setText(key === "priority" ? String(task.priority) : "");
                setSelected(key);
              }}
            />
          ))}
        </Row>
      </Card>
    );
  const input = action === "message" || action === "priority" || action === "review";
  const invalid =
    action === "priority"
      ? !/^-?\d+$/.test(text.trim()) || !Number.isSafeInteger(Number(text))
      : (action === "message" && !text.trim()) || text.trim().length > 32000;
  return (
    <Card>
      <Row>
        <Label tone="title">{m(taskOperations[action])}</Label>
        <Button label={m(cancel)} disabled={busy} tone="text" onPress={() => setSelected(null)} />
      </Row>
      {action === "reassign" ? (
        <Reassignment {...props} submit={(change) => void submit(change)} />
      ) : (
        <>
          {input ? (
            <Field
              label={m(taskOperations[action])}
              initial={action === "priority" ? String(task.priority) : ""}
              onChange={setText}
              editable={!busy}
            />
          ) : null}
          <Button
            label={m(confirm)}
            tone={input ? "primary" : "danger"}
            disabled={busy || invalid}
            onPress={() =>
              void submit({
                action,
                ...(action === "priority"
                  ? { priority: Number(text) }
                  : text.trim()
                    ? { text: text.trim() }
                    : {}),
              })
            }
          />
        </>
      )}
    </Card>
  );
}

export function TaskDetails(
  props: Controls & {
    task: AgentTeamTask;
    server: TeamServer;
    openChild: OpenChild;
    onBack: () => void;
    error: string | null;
  },
) {
  const {
    task,
    ui: { Page, Card, Label, Row, Button },
    m,
    target,
  } = props;
  const settings = useAtomValue(props.server.settingsValueAtom(target.environmentId));
  const companion =
    task.companionId && settings ? companionRoster(settings).get(task.companionId)?.name : null;
  const childThreadId = task.remoteChild?.threadId ?? task.childThreadId;
  const details = [
    [m(msg("Progress")), task.progress],
    [m(msg("Verification")), task.verification],
    [m(msg("Branch")), task.branch],
    [m(msg("Worktree")), task.worktreePath],
    [m(msg("Commits")), task.commits.join("\n")],
    [m(msg("Changed files")), task.changedPaths.join("\n")],
    [m(msg("Scope")), task.paths.join("\n")],
    [
      m(msg("Dependencies")),
      task.dependencies
        .map((id) => props.state.tasks.find((t) => t.id === id)?.title ?? id)
        .join("\n"),
    ],
  ] as const;
  return (
    <Page>
      <Card>
        <Row>
          <Button label={m(msg("All tasks"))} tone="text" onPress={props.onBack} />
          {childThreadId ? (
            <Button
              label={m(msg("Open chat"))}
              onPress={() =>
                props.openChild(
                  {
                    threadId: childThreadId,
                    environmentId:
                      task.remoteChild?.environmentId ?? task.environmentId ?? target.environmentId,
                  },
                  task.title,
                )
              }
            />
          ) : null}
        </Row>
        <Label tone="title">{task.title}</Label>
        <Label>
          {[m(status[task.status]), m(roles[task.role]), companion ?? task.companionId]
            .filter(Boolean)
            .join(" · ")}
        </Label>
        {task.model ? <Label>{[task.model.instanceId, task.model.model].join(" · ")}</Label> : null}
        {task.environmentId ? <Label tone="muted">{task.environmentId}</Label> : null}
        <Label tone="muted">
          {m(msg`Priority ${{ value: task.priority }} · Attempts ${{ count: task.attempts }}`)}
        </Label>
        {task.description ? <Label>{task.description}</Label> : null}
        {props.error ? <Label tone="error">{props.error}</Label> : null}
      </Card>
      {props.canEdit ? <TaskControls {...props} /> : null}
      {details.map(([name, value]) =>
        value ? (
          <Card key={name}>
            <Label tone="title">{name}</Label>
            <Label>{value}</Label>
          </Card>
        ) : null,
      )}
    </Page>
  );
}
