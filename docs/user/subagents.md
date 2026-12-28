# Subagents and delegation

NagiCode supports running parallel agents—either spawned natively by a provider or delegated through NagiCode's orchestration tools—so a parent thread can split up research, implementation, or reviews across models, worktrees, or machines.

## Two kinds of subagents

| Type                         | How it starts                                                                                                                                                        | Interactive?                                | Where approvals go                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------- |
| **T3-delegated subagent**    | Agent calls `delegate_task` (supports choosing another provider/model, an isolated git worktree, or a [linked machine](./remote-access.md#link-another-environment)) | Yes—has its own composer                    | In the child thread (and surfaced via parent)            |
| **Provider-native subagent** | Spawned internally by Claude, Codex, Grok Build, Antigravity, fx, or Pi                                                                                              | Read-only—message the parent thread instead | Bubbles up to the parent thread with the subagent's name |

> Tip: Type `@` and part of a model name (such as `@opus` or `@opus:opencode`) in your prompt to tell the agent which model to delegate to without changing the current thread's model.

## Run an agent team

Turn on **Agent team** in the composer before sending a goal. The switch applies to this chat and starts off in new chats. The main agent plans the work, assigns tasks, reviews results and integrates accepted commits. In Plan mode it can delegate research and review. You can ask for progress or change the goal in the same chat.

Each goal has an integration branch. Each task starts in a separate Git worktree. If your checkout has uncommitted changes, choose whether to include a snapshot of them, use the last commit, or cancel. New tasks start from the latest integrated commit. A linked machine needs the base commit in its copy of the repository.

Use the number beside the switch to set the concurrency limit for this chat. The default is five. Lowering the limit lets active tasks finish. In **Settings → Agent orchestration**, you can save team presets, choose role models and fallbacks, allow linked machines and set budgets. To give a Companion a preferred module, enter its project-relative folder in the member’s preset role. For example, use `apps/mobile` to prefer that member for changes under that folder. With Companion memory enabled, the team can also reuse a previous helper for the same module and role in this project. Closing the app lets work continue on the host while its server runs.

Open the team panel to inspect a task's progress, branch, changed files and verification. If one Companion has several assignments, select the task before sending instructions. You can pause or retry individual tasks. Expand **Activity** to see recent progress reports and technical messages between tasks. The main agent decides who owns each assignment.

- Turn off the switch to finish work already in progress and stop new assignments.
- Pause the team to interrupt work and resume the same goal later.
- Stop the team to end the run and keep the worktrees and task records.

Review the integrated changes before choosing how to deliver them. You can keep the branch for later or merge it into the original branch. To open a pull request, use the Git actions for the integration branch or choose the pull request option in the mobile delivery panel. If the original checkout has changed, review it again before merging.

## Follow and manage subagents

- Expand the work duration and select a subagent to see its timeline. Use **Show more** to reveal the remaining agents in place and **Show less** to shorten the list. On mobile, tap the agent count beside the collapsed duration to open **Agents**.
- **Side panel vs. main view**: On web and desktop, subagents open as a tab in the right panel by default (`Cmd`/`Ctrl`-click or middle-click opens in the main view). Change the default in **Settings → Chat → Open subagents and side chats in**.
- **Stopping & archiving**: Pressing **Stop** on a parent thread also stops its delegated subagents. Wait for or cancel active delegated tasks before archiving the parent thread.
- **Permissions**: A delegated subagent can never exceed its parent thread's [permission mode](./permission-modes.md).
- **PR watching**: Subagents cannot watch pull requests—the parent thread watches PRs instead.
- **Linked machines**: Delegating to a linked machine runs a regular thread on that host and wakes the parent when done; you can watch it live (read-only) without pairing directly ([Read a linked machine's threads](./remote-access.md#read-a-linked-machines-threads)).
