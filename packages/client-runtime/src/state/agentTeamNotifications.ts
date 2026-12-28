import { isLiveSubagentShell, type AgentTeamState, type ScopedThreadRef } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import { AsyncResult, Atom, type AtomRegistry } from "effect/reactivity";
import { msg } from "gt-i18n";
import { threadKey } from "./entities.ts";
import type { EnvironmentThreadShell } from "./models.ts";
import type { createServerEnvironmentAtoms } from "./server.ts";
import type { createEnvironmentShellAtoms } from "./shell.ts";
import { effectiveSnoozed } from "./threadSettled.ts";
import type { createEnvironmentThreadShellAtoms } from "./threadShell.ts";

export const teamNotificationTitles = {
  completed: msg("Team goal completed"),
  approval: msg("Approval needed"),
  decision: msg("Decision needed"),
  blocked: msg("Agent team blocked"),
  limit: msg("Usage limit reached"),
};

type Kind = keyof typeof teamNotificationTitles;
export interface AgentTeamNotification {
  readonly thread: EnvironmentThreadShell;
  readonly kind: Kind;
  readonly requestKey?: string;
}

interface Observation {
  readonly thread: EnvironmentThreadShell;
  readonly team: Pick<AgentTeamState, "status" | "startedAt" | "revision"> | null;
  readonly enabled: boolean;
  readonly event: Kind | null;
  readonly requests: ReadonlyMap<string, Kind>;
}

function limited(thread: EnvironmentThreadShell | null) {
  return thread?.source.status === "failed" && thread.source.lastErrorClass === "usage_limit";
}

function teamEvent(
  team: AgentTeamState,
  thread: EnvironmentThreadShell,
  childShell: (ref: ScopedThreadRef) => EnvironmentThreadShell | null,
): Kind | null {
  if (team.status === "completed") return "completed";
  // The team stream currently reports exhausted budgets and provider quotas as notices.
  if (
    (team.status === "paused" && team.message.startsWith("Team budget reached.")) ||
    (team.message.startsWith("Team check · ") &&
      team.message.includes(" is waiting for provider quota.")) ||
    limited(thread) ||
    team.tasks.some(
      (task) =>
        task.status === "waiting" &&
        task.childThreadId !== null &&
        limited(
          childShell({
            environmentId: task.environmentId ?? thread.environmentId,
            threadId: task.childThreadId,
          }),
        ),
    )
  )
    return "limit";
  if (
    team.status === "blocked" ||
    team.tasks.some((task) => task.status === "blocked" || task.status === "failed")
  )
    return "blocked";
  return null;
}

function addRequest(requests: Map<string, Kind>, thread: EnvironmentThreadShell) {
  const kind = thread.hasPendingApprovals
    ? "approval"
    : thread.hasPendingUserInput
      ? "decision"
      : null;
  if (!kind) return;
  const id =
    thread.source.pendingRuntimeRequest?.id ??
    thread.pendingUserInputAt ??
    thread.source.latestRunId;
  requests.set(JSON.stringify([thread.environmentId, thread.id, kind, id]), kind);
}

export function startAgentTeamNotifications(input: {
  readonly registry: AtomRegistry.AtomRegistry;
  readonly shells: Pick<
    ReturnType<typeof createEnvironmentThreadShellAtoms>,
    "navigationThreadShellsAtom" | "childThreadInputsAtom" | "quietThreadShellAtom"
  >;
  readonly statusAtom: ReturnType<typeof createEnvironmentShellAtoms>["statusAtom"];
  readonly agentTeam: ReturnType<typeof createServerEnvironmentAtoms>["agentTeam"];
  readonly notify: (event: AgentTeamNotification) => void;
}) {
  const { registry, shells, statusAtom, agentTeam, notify } = input;
  // There is no team index. Discover teams on live parent rows and stay subscribed
  // between coordinator runs, even while only the children are working.
  const observations = Atom.make((get) => {
    const previous = Option.getOrUndefined(get.self<ReadonlyMap<string, Observation>>());
    const next = new Map<string, Observation>();
    const childShell = (ref: ScopedThreadRef) => get(shells.quietThreadShellAtom(ref));
    for (const thread of get(shells.navigationThreadShellsAtom)) {
      const ref = { environmentId: thread.environmentId, threadId: thread.id };
      const key = threadKey(ref);
      const prior = previous?.get(key);
      const plan = thread.interactionMode === "plan" && thread.hasActionableProposedPlan;
      const active =
        isLiveSubagentShell(thread.source) ||
        thread.pendingSubagentRequest ||
        thread.remoteWorking ||
        thread.runningSubagentCount ||
        plan;
      if (!active && !prior?.team) continue;
      if (!active && prior?.team?.status === "completed") {
        if (thread.source.latestRunId === prior.thread.source.latestRunId) next.set(key, prior);
        continue;
      }
      const result = get(
        agentTeam({ environmentId: ref.environmentId, input: { threadId: ref.threadId } }),
      );
      if (get(statusAtom(ref.environmentId)) !== "live" || !AsyncResult.isSuccess(result)) {
        if (prior) next.set(key, prior);
        continue;
      }
      const state = result.value;
      if (
        prior?.team &&
        prior.team.startedAt === state.startedAt &&
        prior.team.revision > state.revision
      ) {
        next.set(key, prior);
        continue;
      }
      const team =
        state.threadId === thread.id &&
        (state.enabled || state.status === "draining") &&
        state.status !== "stopped" &&
        state.status !== "off"
          ? { status: state.status, startedAt: state.startedAt, revision: state.revision }
          : null;
      const requests = new Map<string, Kind>();
      if (team) {
        addRequest(requests, thread);
        if (plan)
          requests.set(JSON.stringify([key, "plan", thread.source.latestRunId]), "decision");
        if (thread.pendingSubagentRequest) {
          for (const child of get(shells.childThreadInputsAtom(ref))) {
            if (!child.hasPendingApprovals && thread.pendingSubagentRequest !== "user_input")
              continue;
            const childRef = { environmentId: child.environmentId, threadId: child.id };
            const live = childShell(childRef);
            if (live) addRequest(requests, live);
          }
        }
      }
      next.set(key, {
        thread,
        team,
        enabled: state.settings.notifications,
        event: team ? teamEvent(state, thread, childShell) : null,
        requests,
      });
    }
    return next;
  });

  let last = new Map<string, Observation>();
  // A remote child's row can briefly disappear while the two environments reconnect.
  const handled = new Set<string>();
  const stop = registry.subscribe(
    observations,
    (current) => {
      const previous = last;
      last = current;
      for (const [key, observation] of current) {
        const prior = previous.get(key);
        const { thread, team, requests, event, enabled } = observation;
        if (!team || prior === observation) continue;
        let request: AgentTeamNotification | undefined;
        for (const [id, kind] of requests) {
          if (handled.has(id) || prior?.requests.has(id)) continue;
          handled.add(id);
          if (handled.size > 512) handled.delete(handled.values().next().value!);
          if (!request || kind === "approval") request = { thread, kind, requestKey: id };
        }
        if (
          !prior ||
          !enabled ||
          effectiveSnoozed(thread, { now: DateTime.formatIso(DateTime.nowUnsafe()) })
        )
          continue;
        if (event && (team.startedAt !== prior.team?.startedAt || event !== prior.event)) {
          notify({ thread, kind: event });
        }
        if (request) notify(request);
      }
    },
    { immediate: true },
  );

  return {
    stop,
    isCurrent({ thread, kind, requestKey }: AgentTeamNotification) {
      const key = threadKey({ environmentId: thread.environmentId, threadId: thread.id });
      const current = registry.get(observations).get(key);
      if (!current?.team || !current.enabled) return false;
      return requestKey === undefined ? current.event === kind : current.requests.has(requestKey);
    },
    manages: (ref: ScopedThreadRef) => registry.get(observations).get(threadKey(ref))?.team != null,
  };
}
