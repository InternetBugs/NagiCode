import { useAtomValue } from "@effect/atom-react";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { createServerEnvironmentAtoms } from "@t3tools/client-runtime/state/server";
import {
  BUILTIN_WORKGROUP_ROLES,
  companionRoster,
  type CompanionAuthor,
  type EnvironmentId,
  type AgentTeamAction,
  type AgentTeamConflict,
  AgentTeamError,
  type AgentTeamMember,
  type AgentTeamState,
  type ScopedThreadRef,
  type ProjectId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { AsyncResult, type AtomRegistry } from "effect/reactivity";
import { type M, msg } from "gt-i18n";
import { type ComponentType, type ReactNode, useRef, useState } from "react";
import { agentTeamDraftAtom, type AgentTeamDraft } from "./agentTeamDraft.ts";
import type { TeamGit } from "./AgentTeamGitSetup.tsx";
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

export const agentTeamTitle = msg("Workgroup");
const stateLabels = {
  off: msg("Off"),
  ready: msg("Ready"),
  running: msg("Running"),
  draining: msg("Wrapping up"),
  paused: msg("Paused"),
  stopped: msg("Stopped"),
  blocked: msg("Needs decision"),
  completed: msg("Completed"),
} satisfies Record<AgentTeamState["status"], string>;

const QUICK_TEMPLATES: readonly {
  readonly id: string;
  readonly label: string;
  readonly memberIds: readonly string[];
}[] = [
  {
    id: "starter:build-review",
    label: msg("Build + Review"),
    memberIds: ["role:frontend", "role:reviewer"],
  },
  {
    id: "starter:fullstack",
    label: msg("Full-stack Pair"),
    memberIds: ["role:frontend", "role:backend", "role:tester"],
  },
];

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
  const members = draft ? (pending?.members ?? []) : (state?.members ?? []);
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
    count > 0
      ? `${finished}/${count}`
      : members.length > 0
        ? String(members.length)
        : status && status !== "off"
          ? m(stateLabels[status])
          : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const allFinished = count > 0 && finished === count;
  return {
    state,
    pending,
    members,
    enabled,
    label,
    canEdit,
    allFinished,
    failed: AsyncResult.isFailure(result),
  };
}

const isTeamError = Schema.is(AgentTeamError);
const cancel = msg("Cancel");

function Configuration(props: {
  ui: TeamUI;
  m: M;
  state: AgentTeamState;
  config: AgentTeamDraft;
  enabled: boolean;
  busy: boolean;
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
  const concurrency = Number(limit.trim());
  const valid = /^\d+$/.test(limit.trim()) && concurrency >= 1 && concurrency <= 100;
  const changed = config.concurrency !== concurrency || preset !== config.preset;
  const defaults = state.settings;
  return (
    <Card>
      {defaults.presets.length > 0 || preset !== null ? (
        <>
          <Label tone="title">{m(msg("Workgroup template"))}</Label>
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
      <Row>
        {!enabled || changed ? (
          <Button
            label={enabled ? m(msg("Save")) : m(msg("Start workgroup"))}
            tone="primary"
            disabled={busy || !valid}
            onPress={() =>
              save({
                concurrency,
                preset,
                ...(config.members ? { members: config.members } : {}),
              })
            }
          />
        ) : null}
        {enabled ? (
          <Button label={m(msg("Return to 1-on-1"))} disabled={busy} onPress={() => save(null)} />
        ) : null}
      </Row>
    </Card>
  );
}

function MembersCard(props: {
  ui: TeamUI;
  m: M;
  environmentId: EnvironmentId;
  state: AgentTeamState;
  members: readonly AgentTeamMember[];
  roster: ReadonlyMap<string, { name: string; background: string }> | null;
  canEdit: boolean;
  busy: boolean;
  onAddMember: (member: AgentTeamMember) => void;
  onRemoveMember: (memberId: string) => void;
  onApplyPreset: (preset: string, fallbackMembers?: readonly AgentTeamMember[]) => void;
  onClear: () => void;
}) {
  const {
    ui: { Card, Label, Button, Row, Avatar },
    m,
    members,
    roster,
    canEdit,
    busy,
  } = props;
  const isAdded = (id: string) =>
    members.some((member) => member.id === id || member.companionId === id);

  const toggleMember = (candidate: AgentTeamMember) => {
    const existing = members.find(
      (item) => item.id === candidate.id || item.companionId === candidate.id,
    );
    if (existing) {
      props.onRemoveMember(existing.id);
    } else {
      props.onAddMember(candidate);
    }
  };

  return (
    <Card>
      <Row>
        <Label tone="title">{m(msg("Workgroup members"))}</Label>
        {canEdit && members.length > 0 ? (
          <Button
            label={m(msg("Return to 1-on-1"))}
            tone="text"
            disabled={busy}
            onPress={props.onClear}
          />
        ) : null}
      </Row>

      {members.length > 0 ? (
        <Row>
          {members.map((member) => (
            <Row key={member.id}>
              {member.companionId ? (
                <Avatar
                  environmentId={props.environmentId}
                  author={{ id: member.companionId, name: member.name }}
                  status="idle"
                />
              ) : null}
              <Button
                label={canEdit ? `${member.name} ×` : member.name}
                tone="primary"
                disabled={busy || !canEdit}
                onPress={() => toggleMember(member)}
              />
            </Row>
          ))}
        </Row>
      ) : (
        <Label tone="muted">
          {m(msg("Add companions or specialist roles to collaborate in this chat."))}
        </Label>
      )}

      {canEdit && roster && roster.size > 0 ? (
        <>
          <Label tone="muted">{m(msg("Companions"))}</Label>
          <Row>
            {[...roster.entries()].map(([id, profile]) => {
              const added = isAdded(id);
              return (
                <Button
                  key={id}
                  label={added ? `✓ ${profile.name}` : `+ ${profile.name}`}
                  tone={added ? "primary" : "secondary"}
                  disabled={busy}
                  onPress={() =>
                    toggleMember({
                      id,
                      kind: "companion",
                      name: profile.name,
                      role: "implementation",
                      ...(profile.background
                        ? { specialty: profile.background.slice(0, 120) }
                        : {}),
                      model: null,
                      companionId: id,
                    })
                  }
                />
              );
            })}
          </Row>
        </>
      ) : null}

      {canEdit ? (
        <>
          <Label tone="muted">{m(msg("Specialist roles"))}</Label>
          <Row>
            {BUILTIN_WORKGROUP_ROLES.map((roleMember) => {
              const added = isAdded(roleMember.id);
              return (
                <Button
                  key={roleMember.id}
                  label={added ? `✓ ${roleMember.name}` : `+ ${roleMember.name}`}
                  tone={added ? "primary" : "secondary"}
                  disabled={busy}
                  onPress={() => toggleMember(roleMember)}
                />
              );
            })}
          </Row>

          <Label tone="muted">{m(msg("Quick templates"))}</Label>
          <Row>
            {props.state.settings.presets.map((preset) => (
              <Button
                key={preset.name}
                label={preset.name}
                tone={props.state.preset === preset.name ? "primary" : "secondary"}
                disabled={busy}
                onPress={() => props.onApplyPreset(preset.name)}
              />
            ))}
            {QUICK_TEMPLATES.map((template) => {
              const templateMembers = template.memberIds.flatMap((id) => {
                const found = BUILTIN_WORKGROUP_ROLES.find((item) => item.id === id);
                return found ? [found] : [];
              });
              return (
                <Button
                  key={template.id}
                  label={m(template.label)}
                  tone="secondary"
                  disabled={busy}
                  onPress={() => props.onApplyPreset(template.id, templateMembers)}
                />
              );
            })}
          </Row>
        </>
      ) : null}
    </Card>
  );
}

function ConflictCard(props: {
  ui: TeamUI;
  m: M;
  conflict: AgentTeamConflict;
  taskTitle: string | undefined;
  canEdit: boolean;
  busy: boolean;
  onResolve: (resolution: "keep_theirs" | "keep_ours" | "lead_resolve" | "retry" | "skip") => void;
}) {
  const {
    ui: { Card, Label, Row, Button },
    m,
    conflict,
    busy,
  } = props;
  const isMergeConflict = conflict.kind === "merge_conflict" || conflict.kind === "out_of_scope";
  return (
    <Card>
      <Label tone="title">
        {props.taskTitle
          ? m(msg`Decision needed: ${{ title: props.taskTitle }}`)
          : m(msg("Decision needed"))}
      </Label>
      <Label>{conflict.summary}</Label>
      {conflict.paths.length > 0 ? (
        <Label tone="muted">{conflict.paths.slice(0, 6).join(", ")}</Label>
      ) : null}
      {props.canEdit ? (
        <Row>
          {isMergeConflict ? (
            <>
              <Button
                label={m(msg("Keep member changes"))}
                tone="primary"
                disabled={busy}
                onPress={() => props.onResolve("keep_theirs")}
              />
              <Button
                label={m(msg("Keep current"))}
                tone="secondary"
                disabled={busy}
                onPress={() => props.onResolve("keep_ours")}
              />
            </>
          ) : null}
          <Button
            label={m(msg("Ask lead to resolve"))}
            tone="secondary"
            disabled={busy}
            onPress={() => props.onResolve("lead_resolve")}
          />
          <Button
            label={m(msg("Retry"))}
            tone="secondary"
            disabled={busy}
            onPress={() => props.onResolve("retry")}
          />
          <Button
            label={m(msg("Skip"))}
            tone="text"
            disabled={busy}
            onPress={() => props.onResolve("skip")}
          />
        </Row>
      ) : null}
    </Card>
  );
}

function RoundSummaryCard(props: {
  ui: TeamUI;
  m: M;
  summary: NonNullable<AgentTeamState["roundSummary"]>;
  canEdit: boolean;
  busy: boolean;
  onUndoRound: () => Promise<boolean>;
}) {
  const {
    ui: { Card, Label, Row, Button },
    m,
    summary,
    busy,
  } = props;
  const [confirming, setConfirming] = useState(false);
  return (
    <Card>
      <Label tone="title">
        {summary.appliedToWorkspace
          ? m(msg("Changes applied to your workspace"))
          : m(msg("Round summary"))}
      </Label>
      <Label>{summary.note}</Label>
      {summary.changedPaths.length > 0 ? (
        <Label tone="muted">{summary.changedPaths.slice(0, 6).join(", ")}</Label>
      ) : null}
      {props.canEdit && summary.undoable ? (
        confirming ? (
          <>
            <Label>
              {m(
                msg(
                  "Undo all changes from this workgroup round and restore your previous workspace snapshot?",
                ),
              )}
            </Label>
            <Row>
              <Button
                label={m(msg("Confirm"))}
                tone="danger"
                disabled={busy}
                onPress={() => {
                  void props.onUndoRound().then((ok) => {
                    if (ok) setConfirming(false);
                  });
                }}
              />
              <Button label={m(cancel)} disabled={busy} onPress={() => setConfirming(false)} />
            </Row>
          </>
        ) : (
          <Row>
            <Button
              label={m(msg("Undo whole round"))}
              tone="danger"
              disabled={busy}
              onPress={() => setConfirming(true)}
            />
          </Row>
        )
      ) : null}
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
        label={`${m(msg("Group updates"))} · ${activity.length} ${open ? "▴" : "▾"}`}
        tone="text"
        onPress={() => setOpen(!open)}
      />
      {open
        ? activity
            .slice(-15)
            .toReversed()
            .map((event) => (
              <Label
                key={event.revision}
                tone={event.kind === "banter" || event.kind === "claim" ? "muted" : undefined}
              >
                {`${new Date(event.at).toLocaleTimeString()} · ${event.authorName ?? event.fromTaskId}\n${event.text}`}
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
  const { state, pending, members, enabled, label, canEdit, allFinished, failed } = useAgentTeam(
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
  const [editing, setEditing] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const selectTask = (id: string | null) => {
    setError(null);
    setTaskId(id);
  };
  const runExclusive = async (operation: () => Promise<boolean>) => {
    if (!canEdit || running.current || registry.get(gitAction).isRunning) return false;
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
      if (reason === "unsupported_provider") {
        setError(
          m(msg("Choose a provider with built-in MCP support to coordinate this workgroup.")),
        );
      } else {
        setError(m(msg("Could not apply this action. Check the task status and try again.")));
      }
      return false;
    });

  if (!state)
    return (
      <Page>
        <Card>
          <Label>
            {failed ? m(msg("Workgroup is unavailable on this environment.")) : m(msg("Loading…"))}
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

  const roster = settings?.companion?.enabled ? companionRoster(settings) : null;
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
  const config: AgentTeamDraft =
    target.draft && pending
      ? pending
      : {
          concurrency: state.concurrency,
          preset: state.preset,
          ...(state.members ? { members: state.members } : {}),
        };

  const save = async (next: AgentTeamDraft | null) => {
    if (!canEdit || busy) return;
    if (target.draft) {
      registry.set(agentTeamDraftAtom(target), next);
    } else if (
      !(await run({
        type: "configure",
        threadId: target.threadId,
        enabled: next !== null,
        ...(next
          ? {
              concurrency: next.concurrency,
              preset: next.preset,
              ...(next.members ? { members: next.members } : {}),
            }
          : {}),
      }))
    ) {
      return;
    }
    setEditing(false);
  };

  const addMember = (member: AgentTeamMember) => {
    if (target.draft) {
      const current = pending?.members ?? [];
      if (current.some((item) => item.id === member.id)) return;
      registry.set(agentTeamDraftAtom(target), {
        concurrency: pending?.concurrency ?? state.settings.concurrency,
        preset: pending?.preset ?? null,
        members: [...current, member],
      });
      return;
    }
    void run({
      type: "members",
      threadId: target.threadId,
      action: "add",
      member,
    });
  };

  const removeMember = (memberId: string) => {
    if (target.draft) {
      const next = (pending?.members ?? []).filter(
        (item) => item.id !== memberId && item.companionId !== memberId,
      );
      if (next.length === 0) {
        registry.set(agentTeamDraftAtom(target), null);
      } else {
        registry.set(agentTeamDraftAtom(target), {
          concurrency: pending?.concurrency ?? state.settings.concurrency,
          preset: pending?.preset ?? null,
          members: next,
        });
      }
      return;
    }
    void run({
      type: "members",
      threadId: target.threadId,
      action: "remove",
      memberId,
    });
  };

  const clearMembers = () => {
    if (target.draft) {
      registry.set(agentTeamDraftAtom(target), null);
      return;
    }
    void run({
      type: "members",
      threadId: target.threadId,
      action: "clear",
    });
  };

  const applyPreset = (presetName: string, fallbackMembers?: readonly AgentTeamMember[]) => {
    if (fallbackMembers && fallbackMembers.length > 0) {
      const concurrency = pending?.concurrency ?? state.settings.concurrency;
      if (target.draft) {
        registry.set(agentTeamDraftAtom(target), {
          concurrency,
          preset: null,
          members: [...fallbackMembers],
        });
        return;
      }
      void run({
        type: "configure",
        threadId: target.threadId,
        enabled: true,
        concurrency,
        preset: null,
        members: [...fallbackMembers],
      });
      return;
    }
    const presetObj = state.settings.presets.find((item) => item.name === presetName);
    const concurrency = presetObj?.concurrency ?? state.settings.concurrency;
    if (target.draft) {
      registry.set(agentTeamDraftAtom(target), {
        concurrency,
        preset: presetName,
      });
      return;
    }
    void run({
      type: "members",
      threadId: target.threadId,
      action: "apply_preset",
      presetName,
    });
  };

  const openConflicts = (state.conflicts ?? []).filter((item) => !item.resolved);
  const escalatedConflicts = openConflicts.filter((item) => item.leadAttempted);
  const leadHandlingConflicts = openConflicts.filter((item) => !item.leadAttempted);

  return (
    <Page>
      <Card>
        <Label tone="title">{label}</Label>
        {enabled ? (
          <Label tone="muted">
            {[config.preset, m(msg`Parallel tasks: ${{ count: config.concurrency }}`)]
              .filter(Boolean)
              .join(" · ")}
          </Label>
        ) : null}
        {delivered ? <Label>{m(msg("Applied to workspace"))}</Label> : null}
        {leadHandlingConflicts.length > 0 ? (
          <Label tone="muted">
            {m(msg("Lead is resolving a conflict with teammates behind the scenes…"))}
          </Label>
        ) : null}
        {state.message ? <Label>{state.message}</Label> : null}
        {error ? <Label tone="error">{error}</Label> : null}
        {busy ? <Label tone="muted">{m(msg("Saving…"))}</Label> : null}
        {canEdit ? (
          <Button
            label={editing ? m(cancel) : m(msg("Workgroup settings"))}
            disabled={busy}
            onPress={() => setEditing(!editing)}
          />
        ) : null}
        {!canEdit ? <Label tone="muted">{m(msg("Read only"))}</Label> : null}
      </Card>

      <MembersCard
        ui={props.ui}
        m={m}
        environmentId={target.environmentId}
        state={state}
        members={members}
        roster={roster}
        canEdit={canEdit && !delivered}
        busy={busy}
        onAddMember={addMember}
        onRemoveMember={removeMember}
        onApplyPreset={applyPreset}
        onClear={clearMembers}
      />

      {canEdit && editing ? (
        <Configuration
          key={JSON.stringify(config)}
          ui={props.ui}
          m={m}
          state={state}
          config={config}
          enabled={enabled}
          busy={busy}
          save={(next) => void save(next)}
        />
      ) : null}

      {!target.draft &&
      (enabled || state.tasks.length > 0 || openConflicts.length > 0 || state.roundSummary) ? (
        <>
          {escalatedConflicts.map((conflict) => (
            <ConflictCard
              key={conflict.id}
              ui={props.ui}
              m={m}
              conflict={conflict}
              taskTitle={state.tasks.find((item) => item.id === conflict.taskId)?.title}
              canEdit={canEdit}
              busy={busy}
              onResolve={(resolution) =>
                void run({
                  type: "resolve_conflict",
                  threadId: target.threadId,
                  conflictId: conflict.id,
                  resolution,
                })
              }
            />
          ))}
          {state.roundSummary ? (
            <RoundSummaryCard
              ui={props.ui}
              m={m}
              summary={state.roundSummary}
              canEdit={canEdit}
              busy={busy}
              onUndoRound={() => run({ type: "undo_round", threadId: target.threadId })}
            />
          ) : null}
          {state.tasks.length > 0 ? <GoalCard {...controls} allFinished={allFinished} /> : null}
          {allFinished &&
          !state.roundSummary?.appliedToWorkspace &&
          state.threadId === target.threadId ? (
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
