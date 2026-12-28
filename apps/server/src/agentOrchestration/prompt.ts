import { done, type Job, type Team, teamContext } from "./team.ts";

/** Far below the 120k limit of a provider turn, since this rides along with the user's own message. */
const MAX_CHARS = 12_000;
const DESCRIPTION_MAX = 4_000;
const CUT_NOTE = "… (cut to fit; ask agent_team for the full state)";

const COORDINATOR_RULES = [
  'Plan the work with the agent_team tool (action "plan"): one task per independent piece of work, each with the paths it owns and the tasks it depends on. A later plan keeps the tasks that already started and replaces the queued ones.',
  'Hand every task to a child agent with delegate_task, and only a task from the plan: set isolation to "worktree" and clientRequestId to the task\'s id. Do not implement the work yourself.',
  'When a task reports that it finished, check what it changed and what it verified before you accept it, and record your verdict on that task with agent_team (action "progress", with the task\'s id).',
  "Tell the user only at milestones, when a decision is needed, and when everything is done. Routine progress stays in the team panel, and the user can ask at any time.",
] as const;

const TASK_RULES = [
  "Work only in your own worktree and branch. Do not merge, rebase or reset other branches, and do not touch other worktrees.",
  "Change only the paths you own. If a change outside them is unavoidable, list it in your report instead of making it.",
  "Commit your work on your branch before you finish.",
  'Report with the agent_team tool (action "progress", with your task id) when you start, when the core work is done, and when you are finished: what you changed, what you verified and what is still open. The main window is woken by your report, so it needs everything it takes to review.',
  "Do not delegate, start other agents or run any tool that spawns work. If you need something outside your task, ask in a report instead.",
] as const;

const block = (header: string, rules: readonly string[], state: string): string => {
  const head = `${header}\n${rules.map((rule) => `- ${rule}`).join("\n")}`;
  const room = Math.max(0, MAX_CHARS - head.length - CUT_NOTE.length - 3);
  return `${head}\n\n${state.length <= room ? state : `${state.slice(0, room)}\n${CUT_NOTE}`}`;
};

const taskState = (team: Team, task: Job): string => {
  const dependencies = task.dependencies
    .map((id) => {
      const dependency = team.tasks.find((job) => job.id === id);
      return dependency === undefined
        ? id
        : `${id} (${done(dependency) ? "done" : dependency.status})`;
    })
    .join(", ");
  return [
    `Task: ${task.id} (${task.title})`,
    `Goal of the team: ${team.goal}`,
    `What to do: ${task.description.slice(0, DESCRIPTION_MAX)}`,
    task.paths.length === 0
      ? "Paths you own: none are assigned, so stay inside your worktree and keep the change to what the task needs."
      : `Paths you own: ${task.paths.join(", ")}`,
    `Branch: ${task.branch ?? "not created yet"}`,
    `Worktree: ${task.worktreePath ?? "not created yet"}`,
    ...(dependencies === "" ? [] : [`Depends on: ${dependencies}`]),
    `Team status: ${team.status}`,
  ].join("\n");
};

/**
 * The team context hidden from the user: the rules of a turn's role in the team and the current state.
 * Empty when the turn has no team context to carry.
 */
export function teamPrompt(team: Team, task: Job | undefined): string {
  if (task !== undefined) {
    return block(
      "[Agent team task] You are one task of an agent team, and the main window dispatches all work.",
      TASK_RULES,
      taskState(team, task),
    );
  }
  if (!team.enabled) return "";
  return block(
    "[Agent team] You are the main window of an agent team, and you coordinate.",
    COORDINATOR_RULES,
    `Team state (JSON):\n${teamContext(team)}`,
  );
}
