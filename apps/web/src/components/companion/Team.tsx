import { useAtomValue } from "@effect/atom-react";
import { companionApi } from "@t3tools/client-runtime/companion";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import {
  companionDialogue,
  companionRoster,
  threadCompanions,
  AuthOrchestrationReadScope,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  type CompanionAuthor,
  type CompanionTeamCommand,
  type CompanionTeamLine,
  type EnvironmentId,
  type ServerSettings,
  type ThreadId,
  type CompanionAssignment,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { useEnvironmentQuerySelector } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { readPreparedConnection, useEnvironmentScope } from "~/state/session";
import { useChatCanvas } from "../chat/ChatCanvasContext";
import { DETAILS_CARD_CLEARANCE } from "../chat/chatCanvasLayout";
import { forwardWheelToTimeline } from "../chat/timelineMinimapWheel";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { Face } from "./Face";
import { PortraitContext, usePortraitLibrary, usePortraits, type Action } from "./portraits";

export function useTeamAccess(environmentId: EnvironmentId) {
  const read = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  return read && write && manage;
}

export function useChatCompanions(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  settings: Pick<ServerSettings, "companion" | "companionLibrary">,
  enabled: boolean,
) {
  const canManage = useTeamAccess(environmentId);
  const available = enabled && settings.companion?.enabled;
  const team = useEnvironmentQuerySelector(
    available && canManage ? serverEnvironment.companionDirectory(environmentId) : null,
    (result) => AsyncResult.getOrElse(result, () => null),
  );
  if (!available) return null;
  const members = threadCompanions(settings, team, threadId);
  const roster = companionRoster(settings);
  const helpers = [...new Set([...members.invited, ...members.active])].map((id) => ({
    id,
    name: roster.get(id)!.name,
  }));
  const invited = helpers.filter(({ id }) => members.invited.includes(id));
  return { leadId: members.leadId, profile: members.profile, canManage, helpers, invited };
}

export type ChatCompanions = NonNullable<ReturnType<typeof useChatCompanions>>;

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
  };
}

function StageSpeaker({
  environmentId,
  author,
  active,
  dimmed,
  action,
  text,
  count,
  height,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  active: boolean;
  dimmed?: boolean;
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
          dimmed && "opacity-70",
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
      {task.settled && task.status !== "cancelled" && (
        <KeepHelper environmentId={environmentId} threadId={threadId} helper={task.helper} />
      )}
    </div>
  );
}

function KeepHelper({
  environmentId,
  threadId,
  helper,
}: ThreadProps & { helper: CompanionAuthor }) {
  const gt = useGT();
  const settings = useEnvironmentSettings(environmentId);
  const [pending, setPending] = useState(false);
  const canInvite = useAtomValue(
    serverEnvironment.companionTeam(environmentId)(threadId),
    (result) => {
      const team = AsyncResult.getOrElse(result, () => null);
      const { leadId, invited, active } = threadCompanions(settings, team, threadId);
      return (
        !!team &&
        !!leadId &&
        leadId !== helper.id &&
        !invited.includes(helper.id) &&
        !active.includes(helper.id)
      );
    },
  );
  const profile = companionRoster(settings).get(helper.id);
  if (!canInvite || !profile) return null;
  const invite = async () => {
    setPending(true);
    const saved = await settlePromise(() =>
      sendTeamCommand(environmentId, {
        type: "members",
        action: "invite",
        threadId,
        companionId: helper.id,
      }),
    );
    setPending(false);
    if (saved._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: gt`Could not save changes. Refresh and try again.`,
      });
    }
  };
  return (
    <Button variant="outline" size="sm-pill" disabled={pending} onClick={() => void invite()}>
      <span className="max-w-48 truncate">{gt`Keep ${{ name: profile.name }} here`}</span>
    </Button>
  );
}

type StageProps = ThreadProps & {
  lead: CompanionAuthor;
  invited: readonly CompanionAuthor[];
  draft: boolean;
};

export function TeamStage(props: StageProps) {
  return <Stage key={JSON.stringify([props.environmentId, props.threadId])} {...props} />;
}

function Stage({ environmentId, threadId, lead, invited, draft }: StageProps) {
  const canvas = useChatCanvas();
  const portraitSize = usePortraits((state) => state.display.size);
  const result = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId));
  const team = AsyncResult.getOrElse(result, () => null);
  const [selectedId, setSelectedId] = useState<string>();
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
  const member = invited.find((helper) => helper.id === selectedId);
  const visible = tasks.filter((task) => {
    if (task.status === "cancelled" || task.helper.id === lead.id) return false;
    if (!task.settled) return true;
    if (task.lead.id !== lead.id) return false;
    const last = task.lines.at(-1);
    if (last?.kind === "answer" && !invited.some(({ id }) => id === task.helper.id)) return false;
    return (!member && task.helper.id === selectedId) || (last?.at ?? task.at) + 8000 > now;
  });
  const helpers = new Map<string, CompanionAssignment[]>();
  for (const task of visible) {
    const group = helpers.get(task.helper.id) ?? [];
    group.push(task);
    helpers.set(task.helper.id, group);
  }
  const selected = member ?? (selectedId ? helpers.get(selectedId)?.at(-1)?.helper : undefined);
  if (selectedId && !selected) setSelectedId(undefined);
  if (!helpers.size && !invited.length) return null;
  const finished = [...helpers.values()].flatMap((group) => {
    const helper = group.at(-1)!.helper;
    return group.every((task) => task.settled) && !invited.some((member) => member.id === helper.id)
      ? [helper]
      : [];
  });
  const gutters = teamGutters(canvas, portraitSize);
  const helperHeight =
    gutters && helpers.size > 1 ? Math.min(gutters.height, 184) : gutters?.height;
  const { latest, speaker } = companionDialogue(visible);
  const showStage =
    !draft && visible.some((task) => !task.settled || task.lines.at(-1)?.kind !== "answer");
  const reply = !showStage && !selected && speaker ? latest.get(speaker) : null;
  return (
    <>
      {reply && (
        <div className="mb-1 max-h-36 overflow-y-auto" role="status">
          <TeamBubble environmentId={environmentId} line={reply} active />
        </div>
      )}
      {showStage && (
        <div
          data-companion-team={gutters ? "sides" : "inline"}
          className={
            gutters
              ? "pointer-events-none absolute bottom-6 flex items-end"
              : "@container/team mb-1 flex items-start gap-2 overflow-x-auto rounded-2xl border border-border/60 bg-background/95 px-3 pt-4 pb-3 shadow-xs"
          }
          style={gutters ? { left: gutters.left } : undefined}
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
              const active = speaker === task.helper.id;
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
                  onClick={() => setSelectedId(task.helper.id)}
                  aria-label={task.helper.name + " · " + group.map((a) => a.title).join(" · ")}
                >
                  <StageSpeaker
                    environmentId={environmentId}
                    author={task.helper}
                    active={active}
                    dimmed={!!speaker && !active}
                    action={action}
                    count={group.length}
                    text={latest.get(task.helper.id)?.text}
                    height={helperHeight}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
      {(invited.length > 0 || finished.length > 0) && (
        <div className="mb-1 flex items-center gap-1 overflow-x-auto py-0.5">
          {invited.map((helper) => (
            <Button
              key={helper.id}
              size="sm-pill"
              variant={selectedId === helper.id ? "secondary" : "ghost"}
              aria-pressed={selectedId === helper.id}
              onClick={() => setSelectedId(helper.id)}
            >
              <TeamFace environmentId={environmentId} author={helper} />
              <span className="max-w-32 truncate">@{helper.name}</span>
            </Button>
          ))}
          {finished.map((helper) => (
            <KeepHelper
              key={helper.id}
              environmentId={environmentId}
              threadId={threadId}
              helper={helper}
            />
          ))}
        </div>
      )}
      {selected && (
        <HelperChat
          key={selected.id}
          environmentId={environmentId}
          threadId={threadId}
          helper={selected}
          tasks={tasks}
          onClose={() => setSelectedId(undefined)}
        />
      )}
    </>
  );
}

function HelperChat({
  environmentId,
  threadId,
  helper,
  tasks,
  onClose,
}: ThreadProps & {
  helper: CompanionAuthor;
  tasks: readonly CompanionAssignment[];
  onClose: () => void;
}) {
  const gt = useGT();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const lines = companionDialogue(
    tasks.filter((task) => task.helper.id === helper.id),
  ).lines.filter((line) => line.kind === "mention" || line.kind === "answer");
  const ask = async () => {
    if (!message.trim() || busy) return;
    setBusy(true);
    setError(false);
    const sent = await settlePromise(() =>
      sendTeamCommand(environmentId, {
        type: "mention",
        threadId,
        helperId: helper.id,
        text: message.trim(),
      }),
    );
    setBusy(false);
    if (sent._tag === "Failure") setError(true);
    else setMessage("");
  };
  return (
    <>
      {lines.length > 0 && (
        <div className="mb-1 flex max-h-36 flex-col-reverse overflow-y-auto rounded-xl bg-background p-2">
          <div className="space-y-2" role="log">
            {lines.map((line) => (
              <TeamBubble
                key={line.at + "/" + line.kind}
                environmentId={environmentId}
                line={line}
                active={line === lines.at(-1)}
              />
            ))}
          </div>
        </div>
      )}
      <form
        className="mb-1 flex items-center gap-2 rounded-xl border bg-background p-2"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <span className="max-w-1/4 shrink-0 truncate text-xs">@{helper.name}</span>
        <Input
          autoFocus
          maxLength={500}
          disabled={busy}
          placeholder={gt`Message ${{ name: helper.name }}`}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <Button size="sm" disabled={busy || !message.trim()} type="submit">
          <T>Send</T>
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={onClose}>
          <T>Close</T>
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          <T>Could not reach this companion. Check the connection and daily budget.</T>
        </p>
      )}
    </>
  );
}
