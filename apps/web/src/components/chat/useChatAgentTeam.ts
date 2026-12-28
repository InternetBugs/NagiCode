import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AgentTeamError, type AgentTeamAction, type ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";
import { type DraftAgentTeam, type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { stackedThreadToast, toastManager } from "../ui/toast";

const isAgentTeamError = Schema.is(AgentTeamError);

type SetupReason = "dirty" | "not_git";
type SetupRequest = { key: string; reason: SetupReason; config: DraftAgentTeam };
export type ChatAgentTeam = ReturnType<typeof useChatAgentTeam>;

export function useChatAgentTeam(input: {
  thread: ScopedThreadRef;
  draftId: DraftId | null;
  draftConfig: DraftAgentTeam | undefined;
  active: boolean;
  isRepo: boolean | undefined;
  dirty: boolean;
}) {
  const { environmentId, threadId } = input.thread;
  const { draftId, draftConfig } = input;
  const key = JSON.stringify([environmentId, draftId ?? threadId]);
  const gt = useGT();
  const m = useMessages();
  const canEdit = useAtomValue(
    serverEnvironment.agentTeamAction.permissionAtom(environmentId, {
      type: "configure",
      threadId,
      enabled: true,
    }),
  );
  const { data } = useEnvironmentQuery(
    input.active
      ? serverEnvironment.agentTeam({
          environmentId,
          input: { threadId: draftId ? null : threadId },
        })
      : null,
    m,
  );
  const action = useAtomCommand(serverEnvironment.agentTeamAction, { reportFailure: false });
  const [pending, setPending] = useState<string | null>(null);
  const [setup, setSetup] = useState<SetupRequest | null>(null);
  const busy = pending === key;
  const state = data?.threadId === (draftId ? null : threadId) ? data : null;
  const enabled = draftId ? draftConfig !== undefined : state?.enabled === true;

  function requestSetup(reason: SetupReason, config: DraftAgentTeam) {
    setSetup({ key, reason, config });
  }

  async function run(command: Exclude<AgentTeamAction, { type: "settings" }>) {
    if (!canEdit || busy || command.threadId !== threadId) return false;
    setPending(key);
    const result = await action({ environmentId, input: command });
    setPending((current) => (current === key ? null : current));
    if (result._tag === "Success") return true;
    if (isAtomCommandInterrupted(result)) return false;
    const failure = squashAtomCommandFailure(result);
    if (
      command.type === "configure" &&
      isAgentTeamError(failure) &&
      (failure.reason === "dirty" || failure.reason === "not_git")
    ) {
      requestSetup(failure.reason, {
        concurrency: command.concurrency ?? state?.concurrency ?? 1,
        preset: command.preset ?? null,
      });
      return false;
    }
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: gt`Could not update agent team`,
        description:
          isAgentTeamError(failure) && failure.reason === "unsupported_provider"
            ? gt`Choose a provider with built-in MCP support to coordinate this team.`
            : (thrownErrorMessage(failure, m) ?? String(failure)),
      }),
    );
    return false;
  }

  function configure(config: DraftAgentTeam | null) {
    if (busy || (!canEdit && !(draftId && !config))) return;
    setSetup(null);
    if (draftId) {
      if (config && input.isRepo === false) return requestSetup("not_git", config);
      if (config && input.dirty && config.includeChanges === undefined)
        return requestSetup("dirty", config);
      useComposerDraftStore.getState().setDraftThreadContext(draftId, { agentTeam: config });
      return;
    }
    void run({ type: "configure", threadId, enabled: config !== null, ...config });
  }

  return {
    state,
    delivered: !!state && "deliveredToSource" in state && state.deliveredToSource === true,
    enabled,
    canEdit,
    busy,
    run,
    configure,
    requestSetup,
    setup: setup?.key === key ? setup : null,
    dismissSetup: () => setSetup(null),
  };
}
