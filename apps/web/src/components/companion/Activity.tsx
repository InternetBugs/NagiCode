import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  CalendarClockIcon,
  CheckIcon,
  ChevronRightIcon,
  FilePenLineIcon,
  FolderSearchIcon,
  GlobeIcon,
  MessageCircleIcon,
  TerminalIcon,
} from "lucide-react";
import { ThreadAutomationsPanel } from "../chat/ThreadAutomationsPanel";
import type { Conversation } from "./Journal";
import { actions } from "./portraits";

export type ActivityRows = readonly ThreadStructureVisibleTurnItem[];

export function Activity({
  environmentId,
  conversation,
  items,
}: {
  environmentId: EnvironmentId;
  conversation: Conversation;
  items: ActivityRows;
}) {
  const navigate = useNavigate();
  const gt = useGT();
  const m = useMessages();
  const entries = items
    .slice(-80)
    .flatMap(({ item }) => {
      const options = {
        user_message: [MessageCircleIcon, gt`You`],
        command_execution: [TerminalIcon, m(actions.running)],
        file_change: [FilePenLineIcon, m(actions.coding)],
        file_search: [FolderSearchIcon, m(actions.reading)],
        web_search: [GlobeIcon, m(actions.searching)],
      } as const;
      if (!(item.type in options)) return [];
      const [Icon, label] = options[item.type as keyof typeof options];
      const title = item.type === "user_message" ? item.text.slice(0, 100) : item.title;
      return [{ Icon, label, title, id: item.id, done: item.status === "completed" }];
    })
    .slice(-8)
    .reverse();
  return (
    <div className="space-y-5">
      <button
        type="button"
        data-companion-row=""
        onClick={() =>
          void navigate({ to: "/settings/scheduled-tasks", search: { environmentId } })
        }
      >
        <CalendarClockIcon className="size-4" />
        <T>Manage scheduled tasks</T>
        <ChevronRightIcon className="ms-auto size-4" />
      </button>
      {conversation.threadId && (
        <ThreadAutomationsPanel environmentId={environmentId} threadId={conversation.threadId} />
      )}
      <div>
        <h4 className="mb-2 font-medium">
          <T>Current conversation</T>
        </h4>
        {!entries.length && (
          <p className="text-sm text-muted-foreground">
            <T>No messages yet</T>
          </p>
        )}
        {entries.map(({ id, Icon, label, title, done }) => (
          <div key={id} className="flex items-start gap-3 py-3">
            <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-muted">
              <Icon className="size-4 text-muted-foreground" />
              {done && (
                <CheckIcon className="absolute -end-0.5 bottom-0 size-3.5 rounded-full bg-background text-success" />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{label}</p>
              <p className="line-clamp-2 wrap-anywhere text-xs leading-relaxed text-muted-foreground">
                {title}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
