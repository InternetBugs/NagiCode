import {
  CheckIcon,
  ChevronDownIcon,
  CircleDotIcon,
  CircleIcon,
  CircleXIcon,
  ListChecksIcon,
} from "lucide-react";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { cn } from "../../lib/utils";
import { taskStatusLabels, type ThreadTasks } from "./threadTasks";
import { Button } from "../ui/button";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { ThreadDetailsSection } from "./ThreadDetailsSection";

function revealStep(row: HTMLLIElement | null) {
  const list = row?.parentElement;
  if (!list || !row) return;
  list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
}

export function ThreadDetailsTasks({
  tasks,
  display,
}: {
  readonly tasks: ThreadTasks;
  readonly display: "card" | "full" | "compact";
}) {
  const gt = useGT();
  const m = useMessages();
  const card = display === "card";
  const [expanded, setExpanded] = useState(card);
  const { steps, planned, done, current, notice } = tasks;
  const count = (
    <span className="text-xs font-normal text-muted-foreground tabular-nums">
      {planned ? `${done} / ${steps.length}` : tasks.status}
    </span>
  );

  if (display === "compact") {
    return (
      <ThreadDetailsSection
        headingId="thread-details-tasks-heading"
        title={gt`Tasks`}
        showHeading={false}
        data-thread-details-compact-rows
      >
        <div className="flex h-6 min-w-0 items-center gap-2 px-2.5 text-xs">
          <span className="shrink-0 text-muted-foreground">{gt`Tasks`}</span>
          <span className="min-w-0 flex-1 truncate text-foreground/80">{tasks.summary}</span>
          {count}
        </div>
      </ThreadDetailsSection>
    );
  }

  const toggleLabel = !planned
    ? gt`Tasks`
    : expanded
      ? gt`Collapse tasks, ${{ done }} of ${{ total: steps.length }} completed`
      : gt`Expand tasks, ${{ done }} of ${{ total: steps.length }} completed`;
  const toggle = () => setExpanded(!expanded);
  const chevron = (
    <ChevronDownIcon
      aria-hidden
      className={cn("size-3.5 shrink-0 text-muted-foreground", !expanded && "-rotate-90")}
    />
  );
  const list = (
    <ul
      data-thread-details-task-list
      className={cn(
        "relative min-h-0 overflow-y-auto overscroll-contain",
        card ? "max-h-64 px-2 pb-2 text-sm/5" : "max-h-48 text-xs",
      )}
    >
      {(!expanded || (planned && notice)) && (
        <li className="truncate px-2.5 py-1 text-muted-foreground">{tasks.summary}</li>
      )}
      {expanded &&
        steps.map((step) => {
          const active = step === current;
          const failed = step.status === "failed" || step.status === "stopped";
          const completed = step.status === "completed";
          const Icon = failed
            ? CircleXIcon
            : completed
              ? CheckIcon
              : active
                ? CircleDotIcon
                : CircleIcon;
          return (
            <li
              key={step.id}
              ref={step === (current ?? steps.at(-1)) ? revealStep : undefined}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex min-w-0 items-start gap-2.5 rounded-lg px-2.5 py-1 text-foreground/80",
                card && "py-1.5",
                active && "bg-primary/7 font-medium text-foreground",
                completed && "text-muted-foreground",
              )}
            >
              <Icon
                aria-hidden
                className={cn(
                  "shrink-0 text-muted-foreground/45",
                  card ? "mt-0.5 size-4" : "mt-px size-3.5",
                  completed && "text-muted-foreground",
                  active && "text-primary",
                  failed && "text-destructive",
                )}
              />
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="sr-only">{m(taskStatusLabels[step.status])}: </span>
                {step.text}
              </span>
              {step.durationMs !== undefined && !card ? (
                <span className="shrink-0 text-3xs/4 text-muted-foreground/50 tabular-nums">
                  {formatDuration(step.durationMs, m)}
                </span>
              ) : null}
            </li>
          );
        })}
    </ul>
  );
  if (card) {
    return (
      <>
        <div className="shrink-0 p-2 pb-1">
          <ThreadDetailsControl
            panel
            part="row"
            aria-label={toggleLabel}
            aria-expanded={expanded}
            onClick={toggle}
          >
            <ListChecksIcon aria-hidden className="size-4 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{gt`Tasks`}</span>
            {count}
            {chevron}
          </ThreadDetailsControl>
          {planned && (
            <div className="mx-2.5 my-1.5 h-0.75 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary/75 motion-safe:transition-[width]"
                style={{ width: `${(done / steps.length) * 100}%` }}
              />
            </div>
          )}
        </div>
        {list}
      </>
    );
  }
  return (
    <ThreadDetailsSection
      headingId="thread-details-tasks-heading"
      title={gt`Tasks`}
      actions={
        <Button
          variant="ghost-muted"
          size="micro"
          aria-expanded={expanded}
          aria-label={toggleLabel}
          onClick={toggle}
        >
          {count}
          {chevron}
        </Button>
      }
    >
      {list}
    </ThreadDetailsSection>
  );
}
