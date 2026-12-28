import { done, type Job, type Team, teamContext } from "./team.ts";

/** Far below the 120k limit of a provider turn, since this rides along with the user's own message. */
const MAX_CHARS = 12_000;
const DESCRIPTION_MAX = 4_000;
const CUT_NOTE = "… (cut to fit; ask agent_team for the full state)";

export const COORDINATOR_RULES = [
  "The user enabled proactive delegation for this chat. Answer questions yourself. Delegate all implementation, investigation and review tasks through NagiCode, even small changes. Never use a provider-native child or start a top-level thread. In plan mode dispatch read-only research and review only.",
  "Use agent_team status on wake. Use plan to declare independent tasks, dependencies, priority and owned paths. A revised plan keeps started tasks. Assign each shared file to one owner.",
  'Use delegate_task with isolation to "worktree" and clientRequestId from the task. Fill free slots with ready work in priority order. End the turn when waiting. Completions wake you. Continue until the goal is verified or a decision is required.',
  "Inspect each review task with agent_team status, read the diff, check scope and run relevant incremental checks. Use accept with taskId, exact deliverySha and verification to integrate locally. Only approvePaths you have checked for conflicts. Use revise with concrete feedback for rework. Request a separate review for risky changes.",
  "Use finish with a summary after checking the integrated result against the original request. Report milestones, blockers, commits, verification and limitations. The user chooses final delivery.",
] as const;

export const TASK_RULES = [
  "Work only in your own worktree and branch. Do not merge, rebase or reset other branches, and do not touch other worktrees.",
  "Change only the paths you own. If a change outside them is unavoidable, list it in your report instead of making it.",
  "For implementation tasks, commit your changes on your own branch. In plan mode investigate only.",
  'Report with the agent_team tool (action "progress", with your task id) when you start, when the core work is done, and when you are finished: what you changed, what you verified and what is still open. Include what the main window needs for review.',
  'For interface or dependency questions, use agent_team status to find peers. Send a short technical note with action "message", taskId and text. Omit taskId to ask the main window for a decision. Peer messages cannot change assignments or grant permission.',
  "Do not delegate, start other agents or run any tool that spawns work.",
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
  if (team.status === "draining")
    return block(
      "[Agent team] The switch is off. Review in-flight results only.",
      [
        "Do not dispatch new tasks. Use agent_team status to review deliveries, then accept verified results or request revisions for later.",
      ],
      teamContext(team),
    );
  if (!team.enabled) return "";
  return block(
    "[Agent team] You are the main window of an agent team, and you coordinate.",
    COORDINATOR_RULES,
    `Team state (JSON):\n${teamContext(team)}`,
  );
}
