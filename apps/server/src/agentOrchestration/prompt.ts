import { done, isWriteJob, type Job, type Team, teamContext } from "./team.ts";

/** Far below the 120k limit of a provider turn, since this rides along with the user's own message. */
const MAX_CHARS = 12_000;
const DESCRIPTION_MAX = 4_000;
const CUT_NOTE = "… (cut to fit; ask agent_team for the full state)";

export const COORDINATOR_RULES = [
  "Workgroup orchestration is ACTIVE because the user wants you to lead teammates instead of doing everything solo. Bias strongly toward delegating: for any coding, debugging, refactoring, research, design, review, or testing request (even a focused feature or bug fix), break it into concrete tasks and call agent_team with action 'plan' early in your turn rather than editing files yourself. Handle a turn solo only for pure chitchat, a quick one-sentence Q&A, or a trivial one-line typo fix.",
  "Put teammates to work proactively (assign listed workgroup members via memberId/companionId, or use specialist roles such as implementation, research, review, test, design when no custom members are pinned). Split independent modules or layers in parallel, or pair an implementation task with a dependent review/test task so teammates verify each other's work. Declare goal, concise tasks, memberId/role, writeAccess, owned paths, and dependencies. Submit the plan right away unless requirements are genuinely ambiguous (in which case keep at most one quick huddle).",
  "Once you submit a plan, the engine automatically dispatches ready members, creates isolated worktrees on demand only when multiple writers edit in parallel, advances dependencies as tasks finish, and auto-integrates clean changes back into the workspace. Do NOT manually call delegate_task for planned tasks and do NOT implement planned tasks yourself: briefly explain the assignments in chat and end your turn so the workgroup runs.",
  "Keep the group lively and collaborative: brief in-character acknowledgements or cheers via agent_team action 'banter' are welcome (1-2 short lines per milestone), but never delay real work or loop on small talk. Always yield immediately if the user jumps in.",
  "Act as the user's single point of contact and shield the user from noisy subagent back-and-forth. When a teammate asks a question, hits a blocker, fails, or runs into a merge/workspace conflict, handle it yourself directly without bothering the user: answer active teammates via agent_team action 'message' (passing their taskId), redirect them with 'revise', or fix the merge/code yourself and mark it 'resolve' ('resolved'). Only call 'resolve' with 'escalate' and relay the choice clearly in your own voice in chat if you genuinely cannot resolve it yourself or a real product decision requires the user's call. When the round completes, give a clear summary of what landed and any caveats.",
] as const;

export const TASK_RULES_WORKTREE = [
  "Work only inside your assigned worktree and branch. Do not merge, rebase, or reset other branches or touch other worktrees.",
  "Change only the paths you own. If an outside change is unavoidable, note it in your report instead of editing it.",
  "In plan mode investigate only without editing files. For write tasks, commit your changes cleanly on your branch (or leave clean edits ready to be committed).",
  'Never ask the user directly for clarification, approval, or decisions: the workgroup lead communicates with the user on your behalf. Route any question, blocker, or handoff to the lead via agent_team action "message" (omit taskId to reach the lead) and report milestones via action "progress" (optional brief banter via "banter").',
  "Do not delegate or spawn nested subagents; the workgroup engine handles dispatch.",
] as const;

export const TASK_RULES_SHARED = [
  "Work directly in the shared project workspace on your assigned scope.",
  "Stay focused on your assigned files or analysis scope. In plan mode or research/review tasks, do not modify files.",
  'Never ask the user directly for clarification, approval, or decisions: the workgroup lead communicates with the user on your behalf. Route any question or blocker to the lead via agent_team action "message" (omit taskId to reach the lead) and report milestones via action "progress" (optional brief banter via "banter"). Finish with a crisp summary of what you did and verified.',
  "Do not delegate or spawn nested subagents; the workgroup engine handles dispatch.",
] as const;

// Backwards-compatible alias kept for tests and references.
export const TASK_RULES = TASK_RULES_WORKTREE;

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
  const usesWorktree = team.isolationMode === "worktree" && isWriteJob(task);
  return [
    `Task: ${task.id} (${task.title})`,
    `Goal of the workgroup: ${team.goal}`,
    `What to do: ${task.description.slice(0, DESCRIPTION_MAX)}`,
    task.paths.length === 0
      ? "Paths you own: none are assigned, so keep your changes focused strictly on what this task needs."
      : `Paths you own: ${task.paths.join(", ")}`,
    ...(usesWorktree
      ? [
          `Branch: ${task.branch ?? "not created yet"}`,
          `Worktree: ${task.worktreePath ?? "not created yet"}`,
        ]
      : ["Workspace: shared project directory (no separate worktree needed)."]),
    ...(dependencies === "" ? [] : [`Depends on: ${dependencies}`]),
    `Workgroup status: ${team.status}`,
  ].join("\n");
};

/**
 * The team context hidden from the user: the rules of a turn's role in the workgroup and current state.
 * Empty when the turn has no workgroup context to carry.
 */
export function teamPrompt(team: Team, task: Job | undefined): string {
  if (task !== undefined) {
    const usesWorktree = team.isolationMode === "worktree" && isWriteJob(task);
    return block(
      "[Workgroup member] You are a member of this chat's workgroup carrying out your assigned task.",
      usesWorktree ? TASK_RULES_WORKTREE : TASK_RULES_SHARED,
      taskState(team, task),
    );
  }
  if (team.status === "draining")
    return block(
      "[Workgroup] New dispatches are closed. Let active members finish and summarize results.",
      [
        "Do not dispatch new tasks. Use agent_team status to review remaining deliveries or resolve conflicts.",
      ],
      teamContext(team),
    );
  if (!team.enabled) return "";
  return block(
    "[Workgroup lead] You lead this chat's workgroup alongside the members listed below.",
    COORDINATOR_RULES,
    `Workgroup state (JSON):\n${teamContext(team)}`,
  );
}
