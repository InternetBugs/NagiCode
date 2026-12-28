import { companionApi } from "@t3tools/client-runtime/companion";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { createServerEnvironmentAtoms } from "@t3tools/client-runtime/state/server";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type {
  createEnvironmentThreadDetailAtoms,
  createEnvironmentThreadShellAtoms,
  createThreadEnvironmentAtoms,
} from "@t3tools/client-runtime/state/threads";
import { sideChatHasStarted } from "@t3tools/client-runtime/unconfirmed-side-chat-fork";
import {
  AuthOrchestrationOperateScope,
  CommandId,
  companionRoster,
  type CompanionAuthor,
  type CompanionMentionFailure,
  type CompanionTeamCommand,
  type EnvironmentId,
  type ScopedThreadRef,
  type ServerSettings,
  ThreadId,
} from "@t3tools/contracts";
import { orchestrationV2WorktreePending } from "@t3tools/shared/orchestrationV2ThreadError";
import * as Effect from "effect/Effect";
import type { AtomRegistry } from "effect/reactivity";
import { type M, msg } from "gt-i18n";

export const companionChatTitle = (name: string) => msg`Chat with ${{ name }}`;
export const openChatLabel = msg("Open chat");
export const viewTaskLabel = msg("View task");
export const quickQuestionLabel = (name: string) => msg`Ask ${{ name }} a quick question`;
export const quickQuestionPermission = msg(
  "Ask the host for permission to manage companions to send quick questions.",
);

const mentionErrors = {
  choose_task: msg("Choose a task for this companion."),
  task_unavailable: msg("This task is no longer available. Choose another task."),
  not_invited: msg("Invite this companion to the thread, then ask again."),
  budget: msg("Quick question limit reached. Open a chat to continue."),
  removed: msg("This companion was removed. Choose another companion."),
  disabled: msg("Turn on companions in Settings, then ask again."),
  timeout: msg("The reply timed out. Try again or open a chat."),
  no_model: msg("Choose an available model for this companion in Settings, then try again."),
  failed: msg("Could not send your question. Try again."),
} satisfies Record<CompanionMentionFailure, string>;

export function mentionFailureMessage(reason: CompanionMentionFailure) {
  return mentionErrors[reason] ?? mentionErrors.failed;
}

export function runPanelCommand(
  prepared: Parameters<typeof companionApi>[0],
  command: CompanionTeamCommand,
) {
  const api = companionApi(prepared);
  if (command.type !== "mention") return api.team(command).pipe(Effect.as(null));
  if (command.assignmentId === undefined) return Effect.succeed("choose_task" as const);
  const { type: _type, ...mention } = command;
  return api
    .mention(mention)
    .pipe(Effect.map((result) => ("reason" in result ? result.reason : null)));
}

export function sideChatAuthor(
  thread: EnvironmentThreadShell,
  settings: ServerSettings | null,
): CompanionAuthor | null {
  const id = thread.lineage.companionId;
  if (!thread.lineage.sideChat || !id || !settings) return null;
  const profile = companionRoster(settings).get(id);
  return profile ? { id, name: profile.name } : null;
}

export function emptyCompanionChat(thread: EnvironmentThreadShell | null) {
  return !!thread?.lineage.sideChat && !!thread.lineage.companionId && !sideChatHasStarted(thread);
}

// Both mobile renderers share the fork, but each owns its registry and navigation stack.
export function createCompanionChatOpener(client: {
  appAtomRegistry: AtomRegistry.AtomRegistry;
  environmentThreadShells: Pick<
    ReturnType<typeof createEnvironmentThreadShellAtoms>,
    "threadShellAtom" | "sideChatsAtom"
  >;
  environmentThreadDetails: Pick<
    ReturnType<typeof createEnvironmentThreadDetailAtoms>,
    "threadAtom"
  >;
  serverEnvironment: Pick<ReturnType<typeof createServerEnvironmentAtoms>, "configValueAtom">;
  threadEnvironment: Pick<ReturnType<typeof createThreadEnvironmentAtoms>, "forkSideChat">;
  readEnvironmentScope: (
    environmentId: EnvironmentId,
    scope: typeof AuthOrchestrationOperateScope,
  ) => boolean;
  randomUUID: () => string;
  waitForThreadShell: (ref: ScopedThreadRef) => Promise<boolean>;
  alert: (title: string, message: string) => void;
  m: M;
}) {
  const { appAtomRegistry: registry, environmentThreadShells: shells, m } = client;
  const opening = new Set<string>();
  return async (
    source: ScopedThreadRef,
    author: CompanionAuthor,
    open: (target: ScopedThreadRef, title: string) => void,
  ) => {
    const { environmentId, threadId } = source;
    const key = JSON.stringify([environmentId, threadId, author.id]);
    if (opening.has(key)) return;
    const parent = registry.get(shells.threadShellAtom(source));
    if (!parent || parent.lineage.sideChat) return;
    const title = m(companionChatTitle(author.name));
    const existing = registry
      .get(shells.sideChatsAtom(source))
      .find((chat) => chat.lineage.companionId === author.id);
    const warn = (message: string) => client.alert(m(msg("Side chat not started")), message);
    opening.add(key);
    try {
      if (existing) return open({ environmentId, threadId: existing.id }, title);
      if (!client.readEnvironmentScope(environmentId, AuthOrchestrationOperateScope)) {
        return warn(
          m(msg("This connection is read-only. Ask the host for permission to start a chat.")),
        );
      }
      if (parent.lineage.relationshipToParent === "subagent") {
        return warn(m(msg("Subagent threads cannot start side chats.")));
      }
      const config = registry.get(client.serverEnvironment.configValueAtom(environmentId));
      if (!config) return warn(m(msg("Side chats are not ready yet. Try again in a moment.")));
      if (!config.environment.capabilities.sideChats) {
        return warn(
          m(msg`Update this environment's ${{ product: "NagiCode" }} server to use side chats.`),
        );
      }
      const detail = registry.get(client.environmentThreadDetails.threadAtom(source));
      if (
        orchestrationV2WorktreePending(parent.worktreePath ?? null, detail?.projection.runs ?? [])
      ) {
        return warn(m(msg("Available once the thread's worktree is set up.")));
      }
      const target = { environmentId, threadId: ThreadId.make(client.randomUUID()) };
      const fork = await runAtomCommand(
        registry,
        client.threadEnvironment.forkSideChat,
        {
          environmentId,
          input: {
            commandId: CommandId.make(client.randomUUID()),
            sourceThreadId: threadId,
            targetThreadId: target.threadId,
            companionId: author.id,
            title,
            creationSource: "mobile",
          },
        },
        { reportFailure: false },
      );
      if (fork._tag === "Failure") {
        if (isAtomCommandInterrupted(fork)) return;
        return warn(
          errorDisplayMessage(squashAtomCommandFailure(fork), m) ??
            m(msg("Could not start a side chat.")),
        );
      }
      if (!(await client.waitForThreadShell(target))) {
        return warn(m(msg("The side chat was created, but it did not reach this device.")));
      }
      open(target, title);
    } finally {
      opening.delete(key);
    }
  };
}
