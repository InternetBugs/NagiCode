import { useAtomValue } from "@effect/atom-react";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import {
  activeCompanionId,
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  companionRoster,
  threadCompanions,
  type CompanionTeam,
  type EnvironmentId,
  type ServerSettings,
  type ThreadId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { msg } from "gt-react";
import { useState, type DragEvent } from "react";
import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentSummaries } from "~/state/presentation";
import { serverEnvironment } from "~/state/server";
import { environmentSession, sessionHasScope } from "~/state/session";
import { sendTeamCommand } from "../companion/Team";
import { toastManager } from "../ui/toast";

export type CompanionFilter = { environmentId: EnvironmentId; companionId: string };

function buildDirectory(
  environmentId: EnvironmentId,
  settings: ServerSettings,
  team: CompanionTeam,
) {
  const roster = companionRoster(settings);
  const defaultLead = activeCompanionId(settings);
  const fallback = { leadId: defaultLead, ids: [defaultLead], active: [] as readonly string[] };
  // Most threads inherit the environment default. Resolve only overrides and live assignments.
  const threadIds = new Set(Object.keys(team.members ?? {}) as ThreadId[]);
  for (const task of team.assignments) threadIds.add(task.threadId);
  const members = new Map(
    [...threadIds].map((threadId) => {
      const { leadId, active, invited } = threadCompanions(settings, team, threadId);
      const ids = leadId ? [...new Set([leadId, ...active, ...invited])] : active;
      return [threadId, { leadId, ids, active }] as const;
    }),
  );
  return {
    environmentId,
    settings,
    team,
    roster,
    participants: (threadId: ThreadId) => members.get(threadId) ?? fallback,
  };
}

export const sidebarDirectory = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    const settings = get(serverEnvironment.settingsValueAtom(environmentId));
    if (!settings?.companion?.enabled) return null;
    const session = get(environmentSession.sessionStateAtom(environmentId));
    if (
      ![AuthOrchestrationReadScope, AuthSettingsWriteScope, AuthProvidersManageScope].every(
        (scope) => sessionHasScope(session, scope),
      )
    )
      return null;
    const team = AsyncResult.getOrElse(
      get(serverEnvironment.companionDirectory(environmentId)),
      () => null,
    );
    if (!team) return null;
    const previous = Option.getOrNull(get.self<ReturnType<typeof buildDirectory> | null>());
    if (
      previous?.team === team &&
      previous.settings.companion === settings.companion &&
      previous.settings.companionLibrary === settings.companionLibrary
    )
      return previous;
    return buildDirectory(environmentId, settings, team);
  }),
);

export const sidebarDirectories = Atom.make((get) =>
  get(environmentSummaries.connectedEnvironmentIdsAtom).flatMap((id) => {
    const directory = get(sidebarDirectory(id));
    return directory ? [directory] : [];
  }),
);

export function useCompanionFilter() {
  const [selected, setSelected] = useState<CompanionFilter | null>(null);
  const directory = useAtomValue(
    sidebarDirectories,
    (all) =>
      selected &&
      all.find(
        (item) =>
          item.environmentId === selected.environmentId && item.roster.has(selected.companionId),
      ),
  );
  const matches =
    selected && directory
      ? (environmentId: EnvironmentId, threadId: ThreadId) =>
          environmentId === selected.environmentId &&
          directory.participants(threadId).ids.includes(selected.companionId)
      : null;
  return { selected: matches ? selected : null, matches, setSelected };
}

export const companionDragType = "application/x-nagicode-companion";

export function companionDropHandlers(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  setActive: (active: boolean) => void,
) {
  function onDragOverCapture(event: DragEvent) {
    if (!event.dataTransfer.types.includes(companionDragType)) return;
    event.preventDefault();
    const available =
      event.dataTransfer.types.includes(companionDragType + "/" + environmentId.toLowerCase()) &&
      !!appAtomRegistry.get(sidebarDirectory(environmentId))?.participants(threadId).leadId;
    event.dataTransfer.dropEffect = available ? "copy" : "none";
    setActive(available);
  }
  return {
    onDragOverCapture,
    onDragLeaveCapture(event: DragEvent) {
      if (
        event.dataTransfer.types.includes(companionDragType) &&
        !event.currentTarget.contains(event.relatedTarget as Node | null)
      )
        setActive(false);
    },
    onDropCapture(event: DragEvent) {
      if (!event.dataTransfer.types.includes(companionDragType)) return;
      event.preventDefault();
      setActive(false);
      if (event.dataTransfer.getData(companionDragType) !== environmentId) return;
      const companionId = event.dataTransfer.getData(
        companionDragType + "/" + environmentId.toLowerCase(),
      );
      const directory = appAtomRegistry.get(sidebarDirectory(environmentId));
      const lead = directory?.participants(threadId).leadId;
      if (!lead || lead === companionId || !directory?.roster.has(companionId)) return;
      void settlePromise(() =>
        sendTeamCommand(environmentId, {
          type: "members",
          threadId,
          action: "invite",
          companionId,
        }),
      ).then((result) => {
        if (result._tag === "Failure")
          toastManager.add({
            type: "error",
            title: m(msg("Could not save changes. Refresh and try again.")),
          });
      });
    },
  };
}
