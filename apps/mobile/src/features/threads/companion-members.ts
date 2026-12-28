import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { resolveSubagentStopTarget } from "@t3tools/client-runtime/state/thread-subagents";
import {
  companionRoster,
  companionTaskTarget,
  isActiveCompanionTask,
  NodeId,
  threadCompanions,
  type CompanionAssignment,
  type CompanionPortraitAction,
  type CompanionTeam,
  type CompanionTeamCommand,
  type EnvironmentId,
  type OrchestrationV2Subagent,
  type ServerSettings,
  type ThreadId,
} from "@t3tools/contracts";

type Settings = Pick<ServerSettings, "companion" | "companionLibrary">;
export type MemberCommand = Extract<CompanionTeamCommand, { type: "members" }>;
export type CompanionDirectory = {
  environmentId: EnvironmentId;
  environmentLabel: string;
  canCreate: boolean;
  settings: Settings;
  team: CompanionTeam;
};

export function companionMembers(settings: Settings, team: CompanionTeam, threadId: ThreadId) {
  const { leadId, invited, active } = threadCompanions(settings, team, threadId);
  const roster = companionRoster(settings);
  const ids = new Set(leadId ? [leadId, ...active, ...invited] : []);
  const authors = [...ids].map((id) => ({ id, name: roster.get(id)!.name }));
  return { leadId, invited, active, authors, roster };
}

export type CompanionLineupEntry = {
  readonly id: string;
  readonly name: string;
  readonly isLead: boolean;
  readonly invited: boolean;
  readonly working: boolean;
  readonly helperAction: "invite" | "remove" | null;
};

export function companionLineup(settings: Settings, team: CompanionTeam, threadId: ThreadId) {
  const { leadId, invited, active, roster } = companionMembers(settings, team, threadId);
  const entries: CompanionLineupEntry[] = [];
  for (const [id, { name }] of roster) {
    const isLead = leadId === id;
    const isInvited = invited.includes(id);
    const working = active.includes(id);
    const helperAction: CompanionLineupEntry["helperAction"] = isLead
      ? null
      : isInvited
        ? "remove"
        : leadId
          ? "invite"
          : null;
    entries.push({ id, name, isLead, invited: isInvited, working, helperAction });
  }
  return { leadId, entries, roster };
}

export function memberCommands(settings: Settings, team: CompanionTeam, threadId: ThreadId) {
  const { leadId, invited, active, roster } = companionMembers(settings, team, threadId);
  const entries: { command: MemberCommand; name: string; working: boolean }[] = [];
  for (const [companionId, { name }] of roster) {
    if (companionId === leadId) continue;
    const command = { type: "members", threadId, companionId } as const;
    const working = active.includes(companionId);
    entries.push({ command: { ...command, action: "lead" }, name, working });
    if (leadId) {
      const action = invited.includes(companionId) ? "remove" : "invite";
      entries.push({ command: { ...command, action }, name, working });
    }
  }
  if (leadId)
    entries.push({
      command: { type: "members", threadId, action: "disable", companionId: leadId },
      name: roster.get(leadId)!.name,
      working: false,
    });
  return entries;
}

export function companionSidebar(
  directories: readonly CompanionDirectory[],
  projects: readonly EnvironmentProject[],
  threads: readonly EnvironmentThreadShell[],
  environmentId: EnvironmentId | null,
  projectRefs: readonly { environmentId: EnvironmentId; projectId: string }[] | null,
  filter: string | null,
) {
  const inScope = (env: EnvironmentId, projectId: string) =>
    !projectRefs ||
    projectRefs.some((ref) => ref.environmentId === env && ref.projectId === projectId);
  const archivedProjectKeys = new Set(
    projects
      .filter((project) => project.archivedAt != null)
      .map((project) => `${project.environmentId}:${project.id}`),
  );
  const entries = directories
    .flatMap((directory) => {
      const { environmentId: env, settings, team } = directory;
      if (environmentId && environmentId !== env) return [];
      const available = projects.filter(
        (project) =>
          project.environmentId === env && project.archivedAt == null && inScope(env, project.id),
      );
      if (projectRefs && !available.length) return [];
      const matches = new Map<string, Set<ThreadId>>();
      const activeMatches = new Map<string, Set<ThreadId>>();
      const roster = companionRoster(settings);
      for (const id of roster.keys()) {
        matches.set(id, new Set());
        activeMatches.set(id, new Set());
      }
      for (const thread of threads) {
        if (
          thread.environmentId !== env ||
          thread.archivedAt != null ||
          !inScope(env, thread.projectId)
        )
          continue;
        const { leadId, active, invited } = threadCompanions(settings, team, thread.id);
        if (!leadId) continue;
        const ids = new Set([leadId, ...active, ...invited]);
        for (const id of ids) matches.get(id)?.add(thread.id);
        if (
          thread.settledOverride === "settled" ||
          archivedProjectKeys.has(`${thread.environmentId}:${thread.projectId}`)
        )
          continue;
        for (const id of ids) activeMatches.get(id)?.add(thread.id);
      }
      return [...roster].map(([id, profile]) => ({
        key: env + ":" + id,
        environmentId: env,
        environmentLabel: directory.environmentLabel,
        author: { id, name: profile.name },
        threads: matches.get(id)!,
        count: activeMatches.get(id)!.size,
        projects: directory.canCreate ? available : [],
      }));
    })
    .filter((entry) => entry.count > 0 || entry.key === filter);
  const selected = entries.find((entry) => entry.key === filter);
  return {
    entries,
    selected,
    threads: selected
      ? threads.filter(
          (thread) =>
            thread.environmentId === selected.environmentId && selected.threads.has(thread.id),
        )
      : threads,
  };
}

export type CompanionTarget = {
  readonly leadId: string;
  readonly helperId: string;
  readonly assignmentId: string | null | undefined;
};

export function companionConversation(
  settings: Settings,
  team: CompanionTeam,
  threadId: ThreadId,
  target: CompanionTarget | null,
) {
  const { leadId, invited, active, authors, roster } = companionMembers(settings, team, threadId);
  if (!leadId) return null;
  const tasks = team.assignments.filter(
    (task) => task.threadId === threadId && task.lead.id === leadId && task.status !== "cancelled",
  );
  const recent = tasks.findLast(
    (task) => !task.settled && task.helper.id !== leadId && roster.has(task.helper.id),
  );
  if (recent && !authors.some((author) => author.id === recent.helper.id))
    authors.push(recent.helper);

  const resolve = (helperId: string, assignmentId?: string | null) =>
    companionTaskTarget(tasks, {
      threadId,
      leadId,
      helperId,
      invited: invited.includes(helperId),
      assignmentId,
    });
  const pick = (helperId: string): CompanionTarget => {
    const { task, reason } = resolve(helperId);
    return { leadId, helperId, assignmentId: reason ? undefined : (task?.id ?? null) };
  };
  const helper = target?.helperId ?? active[0] ?? recent?.helper.id ?? invited[0];
  const selected = helper ? resolve(helper, target?.assignmentId) : null;
  const choices = selected?.choices ?? [];
  const validHelper = helper && helper !== leadId && roster.has(helper);
  const choosing = target !== null && target.assignmentId === undefined;
  const unavailable =
    target && (!validHelper || target.leadId !== leadId || (choosing && !choices.length));
  const reason = unavailable
    ? "task_unavailable"
    : choosing
      ? "choose_task"
      : (selected?.reason ?? null);
  const task = reason ? undefined : selected?.task;
  const focused = task ?? recent;
  const current =
    !target && focused ? tasks.filter((item) => item.runId === focused.runId) : task ? [task] : [];
  const options =
    validHelper && target && (choices.length > 1 || choices[0]?.id !== task?.id)
      ? companionTaskOptions(choices)
      : [];
  const canChat = (id: string) => id !== leadId && (invited.includes(id) || active.includes(id));
  const needsChoice = (id: string) => resolve(id).choices.length > 1;
  return {
    leadId,
    invited,
    authors,
    helper,
    tasks,
    current,
    task,
    options,
    reason,
    canChat,
    needsChoice,
    pick,
  };
}

function companionTaskOptions(choices: readonly CompanionAssignment[]) {
  const titles = new Set<string>();
  const repeated = new Set<string>();
  for (const choice of choices) {
    if (titles.has(choice.title)) repeated.add(choice.title);
    titles.add(choice.title);
  }
  return choices.map(({ id, title }) => ({
    id,
    label: title && repeated.has(title) ? id + " · " + title : title || id,
  }));
}

export function companionStopTarget(
  task: CompanionAssignment,
  subagents: readonly OrchestrationV2Subagent[] | undefined,
) {
  const subagent = subagents?.find((item) => item.id === task.id) ?? null;
  if (!isActiveCompanionTask(task)) return { subagent, stopTarget: null };
  // Assignment IDs are the parent's subagent node IDs, including tasks without a child thread.
  const stopTarget = subagent
    ? subagent.threadId === task.threadId &&
      subagent.runId === task.runId &&
      subagent.childThreadId === task.childThreadId
      ? resolveSubagentStopTarget(subagent)
      : null
    : {
        kind: "subagent" as const,
        input: { threadId: task.threadId, subagentId: NodeId.make(task.id) },
      };
  return { subagent, stopTarget };
}

export function companionPose(tasks: readonly CompanionAssignment[], helperId: string) {
  const group = tasks.filter((task) => task.helper.id === helperId);
  const active = group.filter(isActiveCompanionTask);
  const task =
    active.findLast((task) => task.status === "working") ?? active.at(-1) ?? group.at(-1);
  const last = task?.lines.at(-1);
  const action: CompanionPortraitAction =
    task?.status === "working"
      ? "coding"
      : task?.status === "completed"
        ? last?.kind === "reply"
          ? "happy"
          : "success"
        : task?.status === "failed"
          ? "failed"
          : "waiting";
  return { action, at: last?.at ?? task?.at ?? null, count: active.length, status: task?.status };
}
