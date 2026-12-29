import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AgentTeamError,
  type AgentTeamAction,
  type AgentTeamMember,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";
import { type DraftAgentTeam, type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { stackedThreadToast, toastManager } from "../ui/toast";

const isAgentTeamError = Schema.is(AgentTeamError);
const EMPTY_MEMBERS: readonly AgentTeamMember[] = [];

export type ChatAgentTeam = ReturnType<typeof useChatAgentTeam>;

type ConflictResolution = Extract<AgentTeamAction, { type: "resolve_conflict" }>["resolution"];

export function useChatAgentTeam(input: {
  thread: ScopedThreadRef;
  draftId: DraftId | null;
  draftConfig: DraftAgentTeam | undefined;
  active: boolean;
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
  const busy = pending === key;
  const state = data?.threadId === (draftId ? null : threadId) ? data : null;
  const enabled = draftId ? draftConfig !== undefined : state?.enabled === true;
  const members: readonly AgentTeamMember[] = draftId
    ? (draftConfig?.members ?? EMPTY_MEMBERS)
    : (state?.members ?? EMPTY_MEMBERS);

  async function run(command: Exclude<AgentTeamAction, { type: "settings" }>) {
    if (!canEdit || busy || command.threadId !== threadId) return false;
    setPending(key);
    const result = await action({ environmentId, input: command });
    setPending((current) => (current === key ? null : current));
    if (result._tag === "Success") return true;
    if (isAtomCommandInterrupted(result)) return false;
    const failure = squashAtomCommandFailure(result);
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: gt`Could not update workgroup`,
        description:
          isAgentTeamError(failure) && failure.reason === "unsupported_provider"
            ? gt`Choose a provider with built-in MCP support to lead this workgroup.`
            : (thrownErrorMessage(failure, m) ?? String(failure)),
      }),
    );
    return false;
  }

  function updateDraft(next: DraftAgentTeam | null) {
    if (!draftId) return;
    useComposerDraftStore.getState().setDraftThreadContext(draftId, { agentTeam: next });
  }

  function configure(config: DraftAgentTeam | null) {
    if (busy || (!canEdit && !(draftId && !config))) return;
    if (draftId) {
      updateDraft(config);
      return;
    }
    void run({ type: "configure", threadId, enabled: config !== null, ...config });
  }

  function addMember(member: AgentTeamMember) {
    if (busy || !canEdit) return;
    if (draftId) {
      const existing = draftConfig?.members ?? [];
      if (existing.some((item) => item.id === member.id)) return;
      updateDraft({
        concurrency: draftConfig?.concurrency ?? state?.settings.concurrency ?? 5,
        preset: draftConfig?.preset ?? null,
        members: [...existing, member],
      });
      return;
    }
    void run({ type: "members", threadId, action: "add", member });
  }

  function updateMember(member: AgentTeamMember) {
    if (busy || !canEdit) return;
    if (draftId) {
      const existing = draftConfig?.members ?? [];
      const nextMembers = existing.some((item) => item.id === member.id)
        ? existing.map((item) => (item.id === member.id ? member : item))
        : [...existing, member];
      updateDraft({
        concurrency: draftConfig?.concurrency ?? state?.settings.concurrency ?? 5,
        preset: draftConfig?.preset ?? null,
        members: nextMembers,
      });
      return;
    }
    void run({ type: "members", threadId, action: "update", member });
  }

  function removeMember(memberId: string) {
    if (busy || !canEdit) return;
    if (draftId) {
      const remaining = (draftConfig?.members ?? []).filter((item) => item.id !== memberId);
      updateDraft(
        remaining.length === 0
          ? null
          : {
              concurrency: draftConfig?.concurrency ?? state?.settings.concurrency ?? 5,
              preset: draftConfig?.preset ?? null,
              members: remaining,
            },
      );
      return;
    }
    void run({ type: "members", threadId, action: "remove", memberId });
  }

  function applyPreset(presetName: string, presetMembers?: readonly AgentTeamMember[]) {
    if (busy || !canEdit) return;
    if (draftId) {
      const preset = state?.settings.presets.find((item) => item.name === presetName);
      updateDraft({
        concurrency: preset?.concurrency ?? state?.settings.concurrency ?? 5,
        preset: preset ? preset.name : null,
        ...(presetMembers ? { members: [...presetMembers] } : {}),
      });
      return;
    }
    if (presetMembers && !state?.settings.presets.some((item) => item.name === presetName)) {
      void run({
        type: "configure",
        threadId,
        enabled: true,
        concurrency: state?.concurrency ?? state?.settings.concurrency ?? 5,
        preset: null,
        members: [...presetMembers],
      });
      return;
    }
    void run({ type: "members", threadId, action: "apply_preset", presetName });
  }

  function clearMembers() {
    if (busy || (!canEdit && !draftId)) return;
    if (draftId) {
      updateDraft(null);
      return;
    }
    void run({ type: "members", threadId, action: "clear" });
  }

  async function mentionMember(memberId: string, text: string) {
    if (draftId) return false;
    return run({ type: "mention", threadId, memberId, text });
  }

  async function resolveConflict(conflictId: string, resolution: ConflictResolution) {
    return run({ type: "resolve_conflict", threadId, conflictId, resolution });
  }

  async function undoRound() {
    return run({ type: "undo_round", threadId });
  }

  return {
    state,
    members,
    delivered: !!state && "deliveredToSource" in state && state.deliveredToSource === true,
    enabled,
    canEdit,
    busy,
    run,
    configure,
    addMember,
    updateMember,
    removeMember,
    applyPreset,
    clearMembers,
    mentionMember,
    resolveConflict,
    undoRound,
  };
}
