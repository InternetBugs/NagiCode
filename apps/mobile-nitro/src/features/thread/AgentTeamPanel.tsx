import { useAtomValue } from "@effect/atom-react";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { createServerEnvironmentAtoms } from "@t3tools/client-runtime/state/server";
import {
  companionRoster,
  type CompanionAuthor,
  type EnvironmentId,
  type AgentTeamAction,
  AgentTeamError,
  type AgentTeamState,
  type ScopedThreadRef,
  type ProjectId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { AsyncResult, type AtomRegistry } from "effect/reactivity";
import { type M, msg } from "gt-i18n";
import { type ComponentType, type ReactNode, useRef, useState } from "react";
import { agentTeamDraftAtom, type AgentTeamDraft } from "./agentTeamDraft.ts";
import { TeamGitSetup, type TeamGit } from "./AgentTeamGitSetup.tsx";
import { TeamDelivery } from "./AgentTeamDelivery.tsx";
import type { TeamReview } from "./AgentTeamChanges.tsx";
import { GoalCard, TaskDetails, TaskSummary, type OpenChild } from "./AgentTeamTasks.tsx";

export type TeamTarget = ScopedThreadRef & {
  draft: boolean;
  cwd: string | null;
  projectId?: ProjectId | null | undefined;
};
export type TeamServer = Pick<
  ReturnType<typeof createServerEnvironmentAtoms>,
  "agentTeam" | "agentTeamAction" | "configValueAtom" | "settingsValueAtom"
>;
type ChatAction = Exclude<AgentTeamAction, { type: "settings" }>;
type Container = ComponentType<{ children: ReactNode }>;

export interface TeamUI {
  Avatar: ComponentType<{
    environmentId: EnvironmentId;
    author: CompanionAuthor;
    status: "idle" | "working" | "waiting" | "completed" | "failed";
  }>;
  Page: Container;
  Card: Container;
  Row: Container;
  Code: ComponentType<{ children: string }>;
  Label: ComponentType<{ children: string; tone?: "title" | "error" | "muted" }>;
  Button: ComponentType<{
    label: string;
    onPress: () => void;
    tone?: "primary" | "secondary" | "danger" | "text";
    disabled?: boolean;
  }>;
  Field: ComponentType<{
    label: string;
    initial: string;
    onChange: (value: string) => void;
    editable: boolean;
  }>;
}

export const agentTeamTitle = msg("Multi-agent");
const stateLabels = {
  off: msg("Off"),
  ready: msg("Ready"),
  running: msg("Running"),
  draining: msg("Finishing active tasks"),
  paused: msg("Paused"),
  stopped: msg("Stopped"),
  blocked: msg("Blocked"),
  completed: msg("Completed"),
} satisfies Record<AgentTeamState["status"], string>;

export function useAgentTeam(server: TeamServer, target: TeamTarget, m: M) {
  const { environmentId, threadId, draft } = target;
  const result = useAtomValue(
    server.agentTeam({
      environmentId,
      input: { threadId: draft ? null : threadId },
    }),
  );
  const state = AsyncResult.isSuccess(result) ? result.value : null;
  const pending = useAtomValue(agentTeamDraftAtom(target));
  const canEdit = useAtomValue(
    server.agentTeamAction.permissionAtom(environmentId, { type: "configure" }),
  );
  const enabled = draft ? pending !== null : state?.enabled === true;
  const status = draft ? (enabled ? "ready" : "off") : state?.status;
  const finished =
    state?.tasks.filter(
      (task) =>
        task.status === "merged" || task.status === "completed" || task.status === "skipped",
    ).length ?? 0;
  const count = state?.tasks.length ?? 0;
  const label = [
    m(agentTeamTitle),
    status && m(stateLabels[status]),
    count > 0 && `${finished}/${count}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const allFinished = count > 0 && finished === count;
  return {
    state,
    pending,
    enabled,
    label,
    canEdit,
    allFinished,
    failed: AsyncResult.isFailure(result),
  };
}

const isTeamError = Schema.is(AgentTeamError);
const include = msg("Include uncommitted changes");
const committed = msg("Use the last commit");
const cancel = msg("Cancel");

function Configuration(props: {
  ui: TeamUI;
  m: M;
  target: TeamTarget;
  state: AgentTeamState;
  config: AgentTeamDraft;
  enabled: boolean;
  dirty: boolean;
  busy: boolean;
  cancelDirty: () => void;
  save: (config: AgentTeamDraft | null) => void;
}) {
  const {
    ui: { Card, Label, Button, Row, Field },
    m,
    state,
    enabled,
    busy,
    config,
    save,
  } = props;
  const [limit, setLimit] = useState(String(config.concurrency));
  const [preset, setPreset] = useState(config.preset);
  const [includeChanges, setIncludeChanges] = useState(config.includeChanges);
  const concurrency = Number(limit.trim());
  const valid = /^\d+$/.test(limit.trim()) && concurrency >= 1 && concurrency <= 100;
  const changed =
    config.concurrency !== concurrency ||
    preset !== config.preset ||
    includeChanges !== config.includeChanges;
  const choose = (changes?: boolean) =>
    save({
      concurrency,
      preset,
      ...(changes === undefined ? {} : { includeChanges: changes }),
    });
  if (props.dirty) {
    return (
      <Card>
        <Label tone="title">{m(msg("This workspace has uncommitted changes."))}</Label>
        <Button label={m(include)} disabled={busy} onPress={() => choose(true)} />
        <Button label={m(committed)} disabled={busy} onPress={() => choose(false)} />
        <Button label={m(cancel)} tone="text" disabled={busy} onPress={props.cancelDirty} />
      </Card>
    );
  }
  const defaults = state.settings;
  return (
    <Card>
      {defaults.presets.length > 0 || preset !== null ? (
        <>
          <Label tone="title">{m(msg("Team preset"))}</Label>
          <Row>
            <Button
              label={m(msg("Default"))}
              disabled={busy}
              tone={preset === null ? "primary" : "secondary"}
              onPress={() => {
                if (preset === null) return;
                setPreset(null);
                setLimit(String(defaults.concurrency));
              }}
            />
            {defaults.presets.map((option) => (
              <Button
                key={option.name}
                label={option.name}
                disabled={busy}
                tone={preset === option.name ? "primary" : "secondary"}
                onPress={() => {
                  if (preset === option.name) return;
                  setPreset(option.name);
                  setLimit(String(option.concurrency));
                }}
              />
            ))}
          </Row>
        </>
      ) : null}
      <Label tone="title">{m(msg("Parallel tasks (1–100)"))}</Label>
      <Field
        key={JSON.stringify(preset)}
        initial={limit}
        label={m(msg("Parallel tasks"))}
        onChange={setLimit}
        editable={!busy}
      />
      {props.target.draft ? (
        <>
          <Label tone="title">{m(msg("Starting point"))}</Label>
          <Button
            label={m(include)}
            disabled={busy}
            tone={includeChanges === true ? "primary" : "secondary"}
            onPress={() => setIncludeChanges(true)}
          />
          <Button
            label={m(committed)}
            disabled={busy}
            tone={includeChanges === false ? "primary" : "secondary"}
            onPress={() => setIncludeChanges(false)}
          />
        </>
      ) : null}
      <Row>
        {!enabled || changed ? (
          <Button
            label={enabled ? m(msg("Save")) : m(msg("Enable multi-agent"))}
            tone="primary"
            disabled={busy || !valid || (props.target.draft && includeChanges === undefined)}
            onPress={() => choose(includeChanges)}
          />
        ) : null}
        {enabled ? (
          <Button label={m(msg("Turn off"))} disabled={busy} onPress={() => save(null)} />
        ) : null}
      </Row>
    </Card>
  );
}

function TeamActivity({
  activity,
  ui: { Button, Card, Label },
  m,
}: {
  activity: NonNullable<AgentTeamState["activity"]>;
  ui: TeamUI;
  m: M;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Button
        label={`${m(msg("Activity"))} · ${activity.length} ${open ? "▴" : "▾"}`}
        tone="text"
        onPress={() => setOpen(!open)}
      />
      {open
        ? activity
            .toReversed()
            .map((event) => (
              <Label key={event.revision}>
                {`${new Date(event.at).toLocaleTimeString()} · ${event.fromTaskId}${event.toTaskId ? " → " + event.toTaskId : ""}\n${event.text}`}
              </Label>
            ))
        : null}
    </Card>
  );
}

export function AgentTeamPanel(props: {
  target: TeamTarget;
  server: TeamServer;
  openChild: OpenChild;
  openPullRequest: (url: string) => void;
  git: TeamGit;
  review: TeamReview | null;
  registry: AtomRegistry.AtomRegistry;
  m: M;
  ui: TeamUI;
}) {
  const {
    target,
    server,
    registry,
    m,
    ui: { Page, Card, Label, Button },
  } = props;
  const { state, pending, enabled, label, canEdit, allFinished, failed } = useAgentTeam(
    server,
    target,
    m,
  );
  const settings = useAtomValue(server.settingsValueAtom(target.environmentId));
  const [saving, setSaving] = useState(false);
  const gitAction = props.git.actions.stateAtom({
    environmentId: target.environmentId,
    cwd: state?.worktreePath ?? null,
  });
  const gitRunning = useAtomValue(gitAction, (action) => action.isRunning);
  const busy = saving || gitRunning;
  const running = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [needsGit, setNeedsGit] = useState(false);
  const [editing, setEditing] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const selectTask = (id: string | null) => {
    setError(null);
    setTaskId(id);
  };
  const runExclusive = async (operation: () => Promise<boolean>) => {
    if (!canEdit || running.current || registry.get(gitAction).isRunning) return false;
    if (allFinished) {
      const latest = registry.get(
        server.agentTeam({
          environmentId: target.environmentId,
          input: { threadId: target.threadId },
        }),
      );
      if (!AsyncResult.isSuccess(latest) || latest.value.revision !== state?.revision) return false;
    }
    running.current = true;
    setSaving(true);
    setError(null);
    try {
      return await operation();
    } finally {
      running.current = false;
      setSaving(false);
    }
  };
  const run = (input: ChatAction) =>
    runExclusive(async () => {
      const result = await runAtomCommand(
        registry,
        server.agentTeamAction,
        {
          environmentId: target.environmentId,
          input,
        },
        { reportFailure: false },
      );
      if (result._tag === "Success") return true;
      const cause = squashAtomCommandFailure(result);
      const reason = isTeamError(cause)
        ? cause.reason
        : cause instanceof Error
          ? cause.message.split("Agent orchestration: ")[1]
          : undefined;
      if (input.type === "configure" && input.enabled && reason === "dirty") {
        setDirty(true);
      } else if (reason === "unsupported_provider") {
        setError(m(msg("Choose a provider with built-in MCP support to coordinate this team.")));
      } else if (input.type === "configure" && reason === "not_git" && target.cwd) {
        setDirty(false);
        setNeedsGit(true);
      } else {
        setError(
          reason === "not_git"
            ? m(msg("Choose a Git repository to use multi-agent."))
            : m(msg("Could not apply this action. Check the task status and try again.")),
        );
      }
      return false;
    });

  if (!state)
    return (
      <Page>
        <Card>
          <Label>
            {failed
              ? m(msg("Multi-agent is unavailable on this environment."))
              : m(msg("Loading…"))}
          </Label>
          {failed ? (
            <Button
              label={m(msg("Retry"))}
              onPress={() =>
                registry.refresh(
                  server.agentTeam({
                    environmentId: target.environmentId,
                    input: { threadId: target.draft ? null : target.threadId },
                  }),
                )
              }
            />
          ) : null}
        </Card>
      </Page>
    );

  const roster =
    settings?.companion?.enabled && settings.companion.subagentPersonaEnabled
      ? companionRoster(settings)
      : null;
  const delivered = state.deliveredToSource === true;
  const controls = { state, target, m, ui: props.ui, canEdit: canEdit && !delivered, busy, run };
  const task = state.tasks.find((item) => item.id === taskId);
  if (task) {
    return (
      <TaskDetails
        key={task.id}
        {...controls}
        server={server}
        task={task}
        openChild={props.openChild}
        error={error}
        onBack={() => selectTask(null)}
      />
    );
  }
  const config =
    target.draft && pending ? pending : { concurrency: state.concurrency, preset: state.preset };
  const save = async (next: AgentTeamDraft | null) => {
    if (!canEdit || busy) return;
    if (target.draft) {
      if (next && target.cwd) {
        if (running.current) return;
        running.current = true;
        setSaving(true);
        try {
          const refs = await runAtomCommand(
            registry,
            props.git.vcs.readRefs,
            {
              environmentId: target.environmentId,
              input: { cwd: target.cwd, limit: 1, refresh: true },
            },
            { reportFailure: false },
          );
          if (refs._tag === "Success" && (!refs.value.isRepo || refs.value.totalCount === 0)) {
            setNeedsGit(true);
            return;
          }
        } finally {
          running.current = false;
          setSaving(false);
        }
      }
      registry.set(agentTeamDraftAtom(target), next);
    } else if (
      !(await run({
        type: "configure",
        threadId: target.threadId,
        enabled: next !== null,
        ...next,
      }))
    )
      return;
    setDirty(false);
    setEditing(false);
  };
  return (
    <Page>
      <Card>
        <Label tone="title">{label}</Label>
        {enabled ? (
          <Label tone="muted">
            {[
              config.preset,
              m(msg`Parallel tasks: ${{ count: config.concurrency }}`),
              target.draft ? m(pending?.includeChanges ? include : committed) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Label>
        ) : null}
        {delivered ? <Label>{m(msg("Merged into target"))}</Label> : null}
        {state.message ? <Label>{state.message}</Label> : null}
        {error ? <Label tone="error">{error}</Label> : null}
        {busy ? <Label tone="muted">{m(msg("Saving…"))}</Label> : null}
        {enabled && canEdit && !dirty ? (
          <Button
            label={editing ? m(cancel) : m(msg("Configure team"))}
            disabled={busy}
            onPress={() => setEditing(!editing)}
          />
        ) : null}
        {!canEdit ? <Label tone="muted">{m(msg("Read only"))}</Label> : null}
      </Card>
      {canEdit && needsGit && target.cwd ? (
        <TeamGitSetup
          git={props.git}
          registry={registry}
          target={target}
          cwd={target.cwd}
          m={m}
          ui={props.ui}
          onClose={() => setNeedsGit(false)}
        />
      ) : null}
      {canEdit && (!enabled || editing || dirty) ? (
        <Configuration
          key={JSON.stringify(config)}
          ui={props.ui}
          m={m}
          target={target}
          state={state}
          config={config}
          enabled={enabled}
          busy={busy || needsGit}
          dirty={dirty}
          cancelDirty={() => setDirty(false)}
          save={(next) => void save(next)}
        />
      ) : null}
      {!target.draft && !dirty && (enabled || state.tasks.length > 0) ? (
        <>
          <GoalCard {...controls} allFinished={allFinished} />
          {allFinished && state.threadId === target.threadId ? (
            <TeamDelivery
              key={JSON.stringify([state.revision, canEdit])}
              git={props.git}
              openPullRequest={props.openPullRequest}
              runExclusive={runExclusive}
              registry={registry}
              review={props.review}
              {...controls}
              finish={(type) => run({ type, threadId: target.threadId })}
            />
          ) : null}
          {state.activity?.length ? (
            <TeamActivity activity={state.activity} ui={props.ui} m={m} />
          ) : null}
          {state.tasks.map((item) => (
            <TaskSummary
              key={item.id}
              task={item}
              environmentId={target.environmentId}
              companionName={item.companionId ? roster?.get(item.companionId)?.name : undefined}
              allFinished={allFinished}
              ui={props.ui}
              m={m}
              onSelect={() => selectTask(item.id)}
            />
          ))}
        </>
      ) : null}
    </Page>
  );
}
