import type { ThreadId } from "@t3tools/contracts";
import { useSyncExternalStore } from "react";

type TeamTarget = { readonly threadId: ThreadId; readonly helperId: string };

let selected: TeamTarget | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const read = () => selected;

/** The helper a thread shows, shared by the header portraits and the team panel in separate subtrees. */
export function useTeamTarget(threadId: ThreadId | null) {
  const current = useSyncExternalStore(subscribe, read, read);
  const helperId = current !== null && current.threadId === threadId ? current.helperId : null;
  return {
    helperId,
    toggle: (id: string) => {
      if (threadId === null) return;
      selected = helperId === id ? null : { threadId, helperId: id };
      for (const listener of listeners) listener();
    },
  };
}
