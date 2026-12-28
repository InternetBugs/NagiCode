import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useSyncExternalStore } from "react";

import type { CompanionTarget } from "./companion-members";

type TeamTarget = {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly target: CompanionTarget;
};

let selected: TeamTarget | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const read = () => selected;

/** The helper a thread shows, shared by the header portraits and the team panel in separate subtrees. */
export function useTeamTarget(environmentId: EnvironmentId, threadId: ThreadId | null) {
  const current = useSyncExternalStore(subscribe, read, read);
  const target =
    current?.environmentId === environmentId && current.threadId === threadId
      ? current.target
      : null;
  return {
    target,
    select: (next: CompanionTarget | null) => {
      if (threadId === null) return;
      selected = next ? { environmentId, threadId, target: next } : null;
      for (const listener of listeners) listener();
    },
  };
}
