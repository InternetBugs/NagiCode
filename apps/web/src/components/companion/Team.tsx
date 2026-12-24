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
  type CompanionAssignment,
  type CompanionAuthor,
  type CompanionTeamCommand,
  type CompanionTeamLine,
  type EnvironmentId,
  type ServerSettings,
  type ThreadId,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useEnvironmentQuerySelector } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { readPreparedConnection, useEnvironmentScope } from "~/state/session";
import { useChatCanvas, type ChatCanvas } from "../chat/ChatCanvasContext";
import { DETAILS_CARD_CLEARANCE } from "../chat/chatCanvasLayout";
import { forwardWheelToTimeline } from "../chat/timelineMinimapWheel";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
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
function teamGutters(canvas: ChatCanvas | null, size: number) {
  if (!canvas) return null;
  const { container, layout, detailsCardOccupiedBottom = 0, detailsCardTopInset } = canvas;
  const { chat, htmlPreview, frame } = layout;
  // Leave the minimap's hit strip clear on the left and the scrollbar clear on the right.
  const leftEdge = htmlPreview.left - DETAILS_CARD_CLEARANCE;
  const rightEdge = htmlPreview.left + htmlPreview.width + DETAILS_CARD_CLEARANCE;
  const width = Math.floor(Math.min(320, leftEdge - 76, container.width - rightEdge - 16));
  if (width < 156) return null;
  // The task card can occupy the top third. Reserve space for the name, too.
  const top = Math.max(detailsCardTopInset + container.height / 3, detailsCardOccupiedBottom);
  const reservedHeight = 216;
  const height = Math.floor(
    Math.min(size, ((width - 16) * 544) / 360, container.height - top - reservedHeight),
  );
  if (height < 168) return null;
  if (
    frame &&
    frame.y + frame.height > container.height - height - reservedHeight &&
    frame.x < leftEdge &&
    frame.x + frame.width > leftEdge - width
  )
    return null;
  return {
    width,
    height,
    left: leftEdge - width - chat.left,
  };
}

type StageProps = ThreadProps & { companions: ChatCompanions };

export function TeamStage(props: StageProps) {
  return <Stage key={JSON.stringify([props.environmentId, props.threadId])} {...props} />;
}

function Stage({ environmentId, threadId, companions }: StageProps) {
  const canvas = useChatCanvas();
  const portraitSize = usePortraits((state) => state.display.size);
  const result = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId));
  const team = AsyncResult.getOrElse(result, () => null);
  const [now, setNow] = useState(() => Date.now());
  const leadId = companions.leadId;
  const invited = companions.invited;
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
  const helpers = new Map<string, CompanionAssignment[]>();
  for (const task of tasks) {
    if (task.threadId !== threadId) continue;
    if (task.status === "cancelled" || task.helper.id === leadId) continue;
    if (task.settled) {
      if (task.lead.id !== leadId) continue;
      const last = task.lines.at(-1);
      if (last?.kind === "answer" && !invited.some(({ id }) => id === task.helper.id)) continue;
      if ((last?.at ?? task.at) + 8000 <= now) continue;
    }
    const group = helpers.get(task.helper.id) ?? [];
    group.push(task);
    helpers.set(task.helper.id, group);
  }
  const figures = [...helpers.values()].map((group) => ({
    author: group.at(-1)!.helper,
    tasks: group,
  }));
  for (const helper of invited) {
    if (!helpers.has(helper.id)) figures.push({ author: helper, tasks: [] });
  }
  const gutters = teamGutters(canvas, portraitSize);
  const height =
    gutters === null ? 0 : figures.length > 1 ? Math.min(gutters.height, 184) : gutters.height;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const setTeamGutter = canvas?.setTeamGutter;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the canvas store's helper band in step with where this stage sits in the DOM after each commit
  useLayoutEffect(() => {
    if (!setTeamGutter) return;
    const stage = stageRef.current;
    const root = stage?.closest("[data-chat-canvas]") ?? null;
    if (!stage || !root) {
      setTeamGutter(null);
      return;
    }
    setTeamGutter({
      threadRef: { environmentId, threadId },
      top: Math.round(stage.getBoundingClientRect().top - root.getBoundingClientRect().top),
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the helper band this stage reported to the canvas store when it unmounts
  useEffect(() => () => setTeamGutter?.(null), [setTeamGutter]);
  if (!gutters || !leadId || !figures.length) return null;
  return (
    <div
      ref={stageRef}
      className="pointer-events-none absolute bottom-6 flex items-end"
      style={{ left: gutters.left }}
    >
      <div
        ref={forwardHelperWheel}
        className="pointer-events-auto flex items-end gap-2 overflow-x-auto py-1"
        style={{ width: gutters.width }}
      >
        {figures.map(({ author, tasks: group }) => (
          <HelperFigure
            key={author.id}
            environmentId={environmentId}
            threadId={threadId}
            author={author}
            tasks={group}
            height={height}
          />
        ))}
      </div>
    </div>
  );
}

function HelperFigure({
  environmentId,
  threadId,
  author,
  tasks,
  height,
}: ThreadProps & {
  author: CompanionAuthor;
  tasks: readonly CompanionAssignment[];
  height: number;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const latest = tasks.at(-1);
  const action: Action =
    !latest || latest.settled ? "idle" : latest.status === "waiting" ? "waiting" : "thinking";
  const lines = companionDialogue(tasks).lines.filter(
    (line) => line.kind === "mention" || line.kind === "answer",
  );
  const ask = async () => {
    if (!message.trim() || busy) return;
    setBusy(true);
    setError(false);
    const sent = await settlePromise(() =>
      sendTeamCommand(environmentId, {
        type: "mention",
        threadId,
        helperId: author.id,
        text: message.trim(),
      }),
    );
    setBusy(false);
    if (sent._tag === "Failure") setError(true);
    else setMessage("");
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={gt`Message ${{ name: author.name }}`}
            className="group flex max-w-full flex-col items-center rounded-2xl px-1"
          >
            <TeamFace
              environmentId={environmentId}
              author={author}
              action={action}
              height={height}
            />
            <span className="mt-1 max-w-full truncate rounded-full bg-background px-3 py-1 text-sm font-medium shadow-xs group-hover:bg-primary group-hover:text-primary-foreground">
              {author.name}
              {tasks.length > 1 ? " · " + tasks.length : ""}
            </span>
          </button>
        }
      />
      <PopoverPopup
        width="md"
        padding="none"
        side="top"
        align="center"
        sideOffset={12}
        touchBackdrop
      >
        <div className="flex flex-col gap-2 p-3">
          {lines.length > 0 && (
            <div className="flex max-h-48 flex-col-reverse overflow-y-auto rounded-xl bg-muted/40 p-2">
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
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void ask();
            }}
          >
            <span className="max-w-1/4 shrink-0 truncate text-xs">@{author.name}</span>
            <Input
              autoFocus
              maxLength={500}
              disabled={busy}
              placeholder={gt`Message ${{ name: author.name }}`}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <Button size="sm" disabled={busy || !message.trim()} type="submit">
              <T>Send</T>
            </Button>
          </form>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              <T>Could not reach this companion. Check the connection and daily budget.</T>
            </p>
          )}
        </div>
      </PopoverPopup>
    </Popover>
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
