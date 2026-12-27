import { useAtomValue } from "@effect/atom-react";
import type { ThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentId, OrchestrationV2AppThreadLineage, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { UserRoundPlusIcon } from "lucide-react";
import { Face } from "../companion/Face";
import { CompanionChatAvatar } from "../companion/Team";
import type { Action } from "../companion/portraits";
import { ThreadCompanionMenu } from "../companion/ThreadCompanionMenu";
import { sidebarDirectory } from "./sidebarCompanions";

const expressions: Partial<Record<ThreadListStatus, Action>> = {
  preparing: "thinking",
  working: "coding",
  approval: "waiting",
  input: "waiting",
  request: "waiting",
  waiting: "waiting",
  limited: "failed",
  failed: "failed",
};

export function SidebarThreadCompanions({
  environmentId,
  threadId,
  lineage,
  status = "ready",
  waiting = false,
  unread = false,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  lineage?: OrchestrationV2AppThreadLineage;
  status?: ThreadListStatus;
  waiting?: boolean;
  unread?: boolean;
}) {
  const gt = useGT();
  const directory = useAtomValue(sidebarDirectory(environmentId));
  if (lineage?.sideChat) {
    return lineage.companionId ? (
      <CompanionChatAvatar environmentId={environmentId} companionId={lineage.companionId} />
    ) : null;
  }
  if (!directory) return null;
  const { leadId, ids, active } = directory.participants(threadId);
  const label = ids.length
    ? ids.map((id) => directory.roster.get(id)?.name).join(" · ")
    : gt`Enable companion`;
  return (
    <ThreadCompanionMenu environmentId={environmentId} threadId={threadId}>
      <button
        type="button"
        className="relative inline-flex h-5 shrink-0 cursor-pointer items-center -space-x-1.5 rounded-full outline-none after:absolute after:inset-0 after:rounded-full hover:after:ring-1 hover:after:ring-inset hover:after:ring-primary focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
        aria-label={label}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        {!leadId && <UserRoundPlusIcon className="mx-0.5 size-4 text-sidebar-muted-foreground" />}
        {ids.slice(0, 3).map((id) => (
          <Face
            key={id}
            identity={{ id, key: JSON.stringify([environmentId, id]) }}
            name={directory.roster.get(id)?.name ?? id}
            size={20}
            action={
              id === leadId
                ? (expressions[status] ?? (waiting ? "waiting" : unread ? "success" : "idle"))
                : active.includes(id)
                  ? "coding"
                  : "idle"
            }
          />
        ))}
        {ids.length > 3 && (
          <span className="relative rounded-full bg-secondary px-1 text-3xs font-medium tabular-nums">
            +{ids.length - 3}
          </span>
        )}
      </button>
    </ThreadCompanionMenu>
  );
}
