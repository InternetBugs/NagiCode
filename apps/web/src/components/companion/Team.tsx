import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  companionDialogue,
  AuthOrchestrationReadScope,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  type CompanionAuthor,
  type CompanionTeamCommand,
  type CompanionTeamLine,
  type EnvironmentId,
  type ThreadId,
  type CompanionAssignment,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { cn } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { readPreparedConnection, useEnvironmentScope } from "~/state/session";
import { useChatCanvas } from "../chat/ChatCanvasContext";
import { DETAILS_CARD_CLEARANCE } from "../chat/chatCanvasLayout";
import { forwardWheelToTimeline } from "../chat/timelineMinimapWheel";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Face } from "./Face";
import { PortraitContext, usePortraitLibrary, usePortraits, type Action } from "./portraits";

export function useTeamAccess(environmentId: EnvironmentId) {
  const read = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  return read && write && manage;
}
export async function sendTeamCommand(environmentId: EnvironmentId, command: CompanionTeamCommand) {
  const prepared = readPreparedConnection(environmentId);
  if (!prepared) throw new Error("Unavailable environment");
  return runEnvironmentRequest(companionApi(prepared).team(command));
}
export function TeamFace({
  environmentId,
  author,
  action = "idle",
  height,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  action?: Action;
  height?: number;
}) {
  const portrait = usePortraitLibrary(environmentId, true, author.id);
  return (
    <PortraitContext value={portrait}>
      <Face
        name={author.name}
        action={action}
        size={height ?? 24}
        frameless={!!height}
        animate={!!height}
      />
    </PortraitContext>
  );
}

type ThreadProps = { environmentId: EnvironmentId; threadId: ThreadId };

function forwardHelperWheel(node: HTMLDivElement | null) {
  if (!node) return;
  const canvas = node.closest("[data-chat-canvas]");
  const forward = (event: WheelEvent) => {
    const timeline = canvas?.querySelector<HTMLElement>(".messages-timeline-scroll");
    if (timeline) forwardWheelToTimeline(event, timeline);
  };
  node.addEventListener("wheel", forward, { passive: false });
  return () => node.removeEventListener("wheel", forward);
}

function teamGutters(canvas: ReturnType<typeof useChatCanvas>, size: number) {
  if (!canvas) return null;
  const { container, layout, detailsCardOccupiedBottom = 0, detailsCardTopInset } = canvas;
  const { chat, htmlPreview, frame } = layout;
  // Leave the minimap's hit strip clear on the left and the scrollbar clear on the right.
  const leftEdge = htmlPreview.left - DETAILS_CARD_CLEARANCE;
  const rightEdge = htmlPreview.left + htmlPreview.width + DETAILS_CARD_CLEARANCE;
  const width = Math.floor(Math.min(320, leftEdge - 76, container.width - rightEdge - 16));
  if (width < 156) return null;

  // The task card can occupy the top third. Reserve space for the bubble and name, too.
  const top = Math.max(detailsCardTopInset + container.height / 3, detailsCardOccupiedBottom);
  const reservedHeight = 216;
  const height = Math.floor(
    Math.min(size, ((width - 16) * 544) / 360, container.height - top - reservedHeight),
  );
  if (height < 168) return null;
  if (
    frame &&
    frame.y + frame.height > container.height - height - reservedHeight &&
    ((frame.x < leftEdge && frame.x + frame.width > leftEdge - width) ||
      (frame.x < rightEdge + width && frame.x + frame.width > rightEdge))
  )
    return null;
  return {
    width,
    height,
    left: leftEdge - width - chat.left,
    right: chat.left + chat.width - rightEdge - width,
  };
}

function StageSpeaker({
  environmentId,
  author,
  active,
  speaking,
  action,
  text,
  count,
  height,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  active: boolean;
  speaking: boolean;
  action: Action;
  text?: string | undefined;
  count?: number;
  height: number | undefined;
}) {
  return (
    <span
      className={cn(
        "flex w-full min-w-0 items-center",
        height ? "flex-col-reverse gap-3" : "flex-col gap-1 @2xl/team:flex-row @2xl/team:gap-2",
      )}
      data-speaker={active || undefined}
    >
      <span
        className={cn(
          "flex max-w-full shrink-0 flex-col items-center rounded-2xl px-1 transition-[opacity,transform,background-color] motion-reduce:transition-none",
          active && "motion-safe:-translate-y-1",
          active && !height && "bg-primary/10 ring-1 ring-primary/35",
          !active && speaking && "opacity-70",
        )}
      >
        <TeamFace
          environmentId={environmentId}
          author={author}
          action={action}
          height={height ?? 138}
        />
        <span
          className={cn(
            "truncate font-medium",
            height
              ? "mt-1 max-w-full rounded-full bg-background px-3 py-1 text-sm shadow-xs"
              : "max-w-28 pb-1 text-xs",
            active && height && "bg-primary text-primary-foreground",
          )}
        >
          {author.name}
          {count && count > 1 ? " · " + count : ""}
        </span>
      </span>
      {text && (
        <span
          className={cn(
            "min-w-0 rounded-2xl border text-left wrap-anywhere",
            height
              ? "relative mx-1 bg-background px-4 py-3 text-sm/5 shadow-sm after:absolute after:bottom-0 after:left-1/2 after:size-3 after:-translate-x-1/2 after:translate-y-[55%] after:rotate-45 after:border-r after:border-b after:border-inherit after:bg-inherit"
              : "w-full rounded-tl-sm px-3 py-2 text-xs leading-relaxed @2xl/team:flex-1",
            active ? "border-primary/40 text-foreground" : "border-border text-foreground/85",
            active && (height ? "bg-message" : "bg-primary/10"),
            !active && !height && "bg-muted/50",
          )}
        >
          <span className={height ? "line-clamp-5" : "line-clamp-3 @2xl/team:line-clamp-6"}>
            {text}
          </span>
        </span>
      )}
    </span>
  );
}

function TeamBubble({
  environmentId,
  line,
  active,
}: Pick<ThreadProps, "environmentId"> & {
  line: CompanionTeamLine;
  active: boolean;
}) {
  const user = line.author === null;
  const bubbleLayout = [
    "flex items-end gap-2",
    user ? "justify-end" : "justify-start",
    active ? "opacity-100" : "opacity-75",
  ].join(" ");
  const bubbleSurface = [
    "max-w-[min(90%,42rem)] rounded-2xl border px-3 py-2 text-xs shadow-xs",
    user
      ? "border-border/70 bg-muted/50"
      : active
        ? "border-primary/45 bg-primary/10 ring-1 ring-primary/20"
        : "border-border/60 bg-background/85",
  ].join(" ");
  return (
    <div className={bubbleLayout}>
      {line.author && <TeamFace environmentId={environmentId} author={line.author} />}
      <div className={bubbleSurface}>
        <div className="mb-0.5 font-medium text-foreground/70">
          {line.author?.name ?? <T>You</T>}
        </div>
        <div className="wrap-anywhere text-foreground/90">{line.text}</div>
      </div>
    </div>
  );
}

export function TeamHistory(props: ThreadProps & { taskId: string }) {
  const enabled = useTeamAccess(props.environmentId);
  return enabled ? <TaskDialogue {...props} /> : null;
}
function TaskDialogue({ environmentId, threadId, taskId }: ThreadProps & { taskId: string }) {
  const task = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId), (result) =>
    AsyncResult.getOrElse(result, () => null)?.assignments.find((a) => a.id === taskId),
  );
  if (!task) return null;
  const { lines } = companionDialogue([task]);
  return (
    <div className="my-2 space-y-2 border-l border-border/70 pl-3 text-sm">
      {lines.map((line) => (
        <TeamBubble
          key={line.at + "/" + line.kind + "/" + line.author?.id}
          environmentId={environmentId}
          line={line}
          active={line === lines.at(-1)}
        />
      ))}
    </div>
  );
}
export function TeamStage(props: ThreadProps) {
  const enabled = useTeamAccess(props.environmentId);
  return enabled ? <Stage key={props.threadId} {...props} /> : null;
}
function Stage({ environmentId, threadId }: ThreadProps) {
  const gt = useGT();
  const canvas = useChatCanvas();
  const portraitSize = usePortraits((state) => state.display.size);
  const result = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId));
  const team = AsyncResult.getOrElse(result, () => null);
  const [selected, setSelected] = useState<CompanionAuthor>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const tasks = team?.assignments ?? [];
  const expires =
    tasks.reduce(
      (latest, task) =>
        task.settled ? Math.max(latest, task.lines.at(-1)?.at ?? task.at) : latest,
      0,
    ) + 8000;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Retire completed portraits after their last reply.
  useEffect(() => {
    const delay = expires - Date.now();
    if (expires <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(delay, 0) + 10);
    return () => clearTimeout(timer);
  }, [expires, now]);
  const pinned =
    selected &&
    tasks.findLast((task) => task.helper.id === selected.id && task.status !== "cancelled");
  const visible = tasks.filter(
    (task) =>
      task.status !== "cancelled" &&
      (!task.settled || task === pinned || (task.lines.at(-1)?.at ?? task.at) + 8000 > now),
  );
  const helpers = new Map<string, CompanionAssignment[]>();
  for (const task of visible) {
    const group = helpers.get(task.helper.id) ?? [];
    group.push(task);
    helpers.set(task.helper.id, group);
  }
  if (!helpers.size) return null;
  const gutters = teamGutters(canvas, portraitSize);
  const helperHeight =
    gutters && helpers.size > 1 ? Math.min(gutters.height, 184) : gutters?.height;
  const lead = visible.at(-1)!.lead;
  const { latest, speaker } = companionDialogue(visible);
  const ask = async () => {
    if (!selected || !message.trim() || busy) return;
    setBusy(true);
    setError(false);
    try {
      await sendTeamCommand(environmentId, {
        type: "mention",
        threadId,
        helperId: selected.id,
        text: message,
      });
      setMessage("");
      setSelected(undefined);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div
        data-companion-team={gutters ? "sides" : "inline"}
        className={
          gutters
            ? "pointer-events-none absolute bottom-6 flex items-end justify-between"
            : "@container/team mb-1 flex items-start gap-2 overflow-x-auto rounded-2xl border border-border/60 bg-background/95 px-3 pt-4 pb-3 shadow-xs"
        }
        style={gutters ? { left: gutters.left, right: gutters.right } : undefined}
      >
        <div
          ref={gutters ? forwardHelperWheel : undefined}
          className={
            gutters ? "pointer-events-auto flex items-end gap-2 overflow-x-auto py-1" : "contents"
          }
          style={gutters ? { width: gutters.width } : undefined}
        >
          {[...helpers.values()].map((group) => {
            const task = group.at(-1)!;
            const working = group.some((a) => a.status === "working");
            const last = task.lines.at(-1);
            const action = working
              ? "coding"
              : task.status === "failed"
                ? "failed"
                : task.status === "waiting"
                  ? "waiting"
                  : last?.kind === "reply"
                    ? "happy"
                    : "success";
            return (
              <button
                type="button"
                className={cn(
                  "min-w-36 flex-1 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  gutters ? "hover:bg-accent/40" : "hover:bg-accent",
                )}
                key={task.helper.id}
                onClick={() => setSelected(task.helper)}
                aria-label={task.helper.name + " · " + group.map((a) => a.title).join(" · ")}
              >
                <StageSpeaker
                  environmentId={environmentId}
                  author={task.helper}
                  active={speaker === task.helper.id}
                  speaking={!!speaker}
                  action={action}
                  count={group.length}
                  text={latest.get(task.helper.id)?.text}
                  height={helperHeight}
                />
              </button>
            );
          })}
        </div>
        <div
          className={gutters ? "py-1" : "min-w-36 flex-1"}
          style={gutters ? { width: gutters.width } : undefined}
        >
          <StageSpeaker
            environmentId={environmentId}
            author={lead}
            active={speaker === lead.id}
            speaking={!!speaker}
            action={speaker === lead.id ? "happy" : "thinking"}
            text={latest.get(lead.id)?.text}
            height={gutters?.height}
          />
        </div>
      </div>
      {selected && (
        <form
          className="mb-1 flex items-center gap-2 rounded-xl border bg-background p-2"
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          <span className="max-w-32 shrink-0 truncate text-xs">@{selected.name}</span>
          <Input
            autoFocus
            maxLength={500}
            disabled={busy}
            placeholder={gt`Ask about this task`}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <Button size="sm" disabled={busy || !message.trim()} type="submit">
            <T>Send</T>
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setSelected(undefined)}>
            <T>Cancel</T>
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          <T>Could not reach this companion. Check the connection and daily budget.</T>
        </p>
      )}
    </>
  );
}
