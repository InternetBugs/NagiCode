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
  type CompanionMention,
  type CompanionMentionFailure,
  type CompanionTeamCommand,
  type CompanionTeamLine,
  type EnvironmentId,
  type ServerSettings,
  type ThreadId,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { msg, T, useGT, useMessages } from "gt-react";
import { BrainIcon, MessageCircleIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { useEnvironmentQuerySelector } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { readPreparedConnection, useEnvironmentScope } from "~/state/session";
import { useChatCanvas, type ChatCanvas } from "../chat/ChatCanvasContext";
import { DETAILS_CARD_CLEARANCE } from "../chat/chatCanvasLayout";
import { forwardWheelToTimeline } from "../chat/timelineMinimapWheel";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";
import { Face } from "./Face";
import {
  actions,
  PortraitContext,
  usePortraitLibrary,
  usePortraits,
  type Action,
} from "./portraits";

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
  openChat: ((author: CompanionAuthor) => void) | null,
) {
  const canManage = useTeamAccess(environmentId);
  const canRead = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const available = enabled && settings.companion?.enabled;
  const team = useEnvironmentQuerySelector(
    !available || !canRead || !openChat
      ? null
      : canManage
        ? serverEnvironment.companionDirectory(environmentId)
        : serverEnvironment.companionRoster(environmentId)(threadId),
    selectAsyncData,
  );
  if (!available) return null;
  const members = threadCompanions(settings, team, threadId);
  const roster = companionRoster(settings);
  const helpers = [...new Set([...members.invited, ...members.active])].map((id) => ({
    id,
    name: roster.get(id)!.name,
  }));
  const invited = helpers.filter(({ id }) => members.invited.includes(id));
  return {
    leadId: members.leadId,
    profile: members.profile,
    canManage,
    helpers,
    invited,
    openChat,
  };
}

export type ChatCompanions = NonNullable<ReturnType<typeof useChatCompanions>>;

export async function sendTeamCommand(environmentId: EnvironmentId, command: CompanionTeamCommand) {
  const prepared = readPreparedConnection(environmentId);
  if (!prepared) throw new Error("Unavailable environment");
  return runEnvironmentRequest(companionApi(prepared).team(command));
}

export const mentionFailures = {
  choose_task: msg("Choose a task for this companion."),
  task_unavailable: msg("This task is no longer available. Choose another task."),
  not_invited: msg("Invite this companion to the thread, then try again."),
  budget: msg("The daily budget is used up. Try again tomorrow."),
  removed: msg("This companion was removed. Choose another companion."),
  disabled: msg("Companions are off. Turn them on for this thread and try again."),
  timeout: msg("The companion took too long to reply. Try a shorter question."),
  no_model: msg("No model is available. Set up a model for this companion in Settings."),
  failed: msg("Could not reach this companion. Check your connection and try again."),
} satisfies Record<CompanionMentionFailure, string>;

export async function sendCompanionMention(
  environmentId: EnvironmentId,
  input: CompanionMention,
): Promise<CompanionMentionFailure | null> {
  const prepared = readPreparedConnection(environmentId);
  if (!prepared) return "failed";
  const sent = await settlePromise(() =>
    runEnvironmentRequest(companionApi(prepared).mention(input)),
  );
  if (sent._tag === "Failure") return "failed";
  return "reason" in sent.value ? sent.value.reason : null;
}

export function TeamFace({
  environmentId,
  author,
  action = "idle",
  height,
  size,
  full,
  animate,
}: {
  environmentId: EnvironmentId;
  author: CompanionAuthor;
  action?: Action;
  height?: number;
  size?: number;
  full?: boolean;
  animate?: boolean;
}) {
  const portrait = usePortraitLibrary(environmentId, true, author.id);
  return (
    <PortraitContext value={portrait}>
      <Face
        name={author.name}
        action={action}
        size={height ?? size ?? 24}
        frameless={!!height}
        full={!!full}
        animate={animate ?? !!height}
      />
    </PortraitContext>
  );
}

export function CompanionChatAvatar({
  environmentId,
  companionId,
  size = 20,
}: {
  environmentId: EnvironmentId;
  companionId: string;
  size?: number;
}) {
  const settings = useEnvironmentSettings(environmentId);
  const name = companionRoster(settings).get(companionId)?.name ?? "?";
  return <TeamFace environmentId={environmentId} author={{ id: companionId, name }} size={size} />;
}

type ThreadProps = { environmentId: EnvironmentId; threadId: ThreadId };
export interface TeamFigure {
  readonly author: CompanionAuthor;
  readonly tasks: readonly CompanionAssignment[];
}
const EMPTY_FIGURES: readonly TeamFigure[] = [];
const selectAsyncData = <A,>(result: AsyncResult.AsyncResult<A, unknown>): A | null =>
  AsyncResult.getOrElse(result, () => null);

function helperAction(tasks: readonly CompanionAssignment[]): Action {
  const latest = tasks.findLast((task) => !task.settled) ?? tasks.at(-1);
  if (!latest || latest.settled) return "idle";
  return latest.status === "waiting" ? "waiting" : "thinking";
}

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
export function teamGutters(canvas: ChatCanvas | null, size: number) {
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

export function useTeamFigures(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  companions: ChatCompanions | null,
  enabled = true,
): readonly TeamFigure[] {
  const view = useOwnerWindow();
  const leadId = companions?.leadId ?? null;
  const active = enabled && !!companions?.openChat && !!leadId;
  const team = useEnvironmentQuerySelector(
    active && companions?.canManage
      ? serverEnvironment.companionTeam(environmentId)(threadId)
      : null,
    selectAsyncData,
  );
  const [now, setNow] = useState(() => Date.now());
  const tasks = active ? (team?.assignments ?? []) : [];
  const expires =
    tasks.reduce(
      (latest, task) =>
        task.settled ? Math.max(latest, task.lines.at(-1)?.at ?? task.at) : latest,
      0,
    ) + 8000;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Retire completed portraits after their last reply.
  useEffect(() => {
    if (!active || expires <= now) return;
    const delay = expires - Date.now();
    const timer = view.setTimeout(() => setNow(Date.now()), Math.max(delay, 0) + 10);
    return () => view.clearTimeout(timer);
  }, [active, expires, now, view]);
  if (!active || !companions) return EMPTY_FIGURES;
  const invited = companions.invited;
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
  const figures: TeamFigure[] = [...helpers.values()].map((group) => ({
    author: group.at(-1)!.helper,
    tasks: group,
  }));
  for (const helper of companions.helpers) {
    if (!helpers.has(helper.id)) figures.push({ author: helper, tasks: [] });
  }
  return figures;
}

type StageProps = ThreadProps & { companions: ChatCompanions };

export function TeamStage(props: StageProps) {
  return <Stage key={JSON.stringify([props.environmentId, props.threadId])} {...props} />;
}

function Stage({ environmentId, threadId, companions }: StageProps) {
  const canvas = useChatCanvas();
  const portraitSize = usePortraits((state) => state.display.size);
  const figures = useTeamFigures(environmentId, threadId, companions);
  const gutters = teamGutters(canvas, portraitSize);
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
  if (!gutters || !companions.leadId || !figures.length) return null;
  // Allow for the gap and button padding, then scroll once portraits reach their minimum size.
  const slot = Math.floor((gutters.width + 8) / figures.length) - 16;
  const height =
    figures.length === 1
      ? gutters.height
      : Math.min(gutters.height, 184, Math.max(108, Math.floor((slot * 544) / 360)));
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
        {figures.map((figure) => (
          <HelperPortrait
            key={figure.author.id}
            environmentId={environmentId}
            threadId={threadId}
            companions={companions}
            figure={figure}
            placement="gutter"
            size={height}
          />
        ))}
      </div>
    </div>
  );
}

export function TeamFloatHelpers({
  environmentId,
  threadId,
  companions,
  figures,
  medallionSize,
}: StageProps & {
  figures: readonly TeamFigure[];
  medallionSize: number;
}) {
  if (!figures.length) return null;
  return (
    <div
      ref={forwardHelperWheel}
      data-companion-team-float=""
      className="pointer-events-auto -mx-2 -mt-2 -mb-4 flex min-w-0 items-end gap-1.5 overflow-x-auto px-2 pt-2 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {figures.map((figure) => (
        <HelperPortrait
          key={figure.author.id}
          environmentId={environmentId}
          threadId={threadId}
          companions={companions}
          figure={figure}
          placement="narrow"
          size={medallionSize}
        />
      ))}
    </div>
  );
}

function HelperChatPopover({
  environmentId,
  threadId,
  figure: { author, tasks },
  side,
  openChat,
}: ThreadProps & {
  figure: TeamFigure;
  side: "top" | "bottom";
  openChat: (() => void) | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CompanionMentionFailure | null>(null);
  const lines = companionDialogue(tasks).lines.filter(
    (line) => line.kind === "mention" || line.kind === "answer",
  );
  const ask = async () => {
    if (!message.trim() || busy) return;
    setBusy(true);
    setError(null);
    const failure = await sendCompanionMention(environmentId, {
      threadId,
      helperId: author.id,
      text: message.trim(),
    });
    setBusy(false);
    if (failure) setError(failure);
    else setMessage("");
  };
  const label = gt`Ask ${{ name: author.name }} a quick question`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        label={label}
        render={
          <PopoverTrigger
            render={<Button type="button" variant="glass" size="icon-xs" aria-label={label} />}
          />
        }
      >
        <MessageCircleIcon />
      </SharedTooltipTrigger>
      <PopoverPopup
        width="md"
        padding="none"
        side={side}
        align="center"
        sideOffset={8}
        touchBackdrop
      >
        <div className="flex flex-col gap-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium">@{author.name}</span>
            {openChat && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setOpen(false);
                  openChat();
                }}
              >
                <T context="open a companion side chat">Open chat</T>
              </Button>
            )}
          </div>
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
              {m(mentionFailures[error])}
            </p>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function HelperPortrait({
  environmentId,
  threadId,
  companions,
  figure,
  placement,
  size,
}: StageProps & {
  figure: TeamFigure;
  placement: "gutter" | "narrow";
  size: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const { author, tasks } = figure;
  const action = helperAction(tasks);
  const StatusIcon = action === "waiting" ? MessageCircleIcon : BrainIcon;
  const narrow = placement === "narrow";
  const available =
    companions.helpers.some(({ id }) => id === author.id) ||
    tasks.some((task) => !task.settled && (task.status === "working" || task.status === "waiting"));
  const openChat = available ? () => companions.openChat?.(author) : undefined;
  const label = gt`Chat with ${{ name: author.name }}`;
  const name = tasks.length > 1 ? `${author.name} · ${tasks.length}` : author.name;
  return (
    <div className="relative max-w-full shrink-0 [-webkit-app-region:no-drag]">
      <button
        type="button"
        data-companion-float-trigger={narrow ? "" : undefined}
        aria-label={openChat ? label : author.name}
        disabled={!openChat}
        onClick={openChat}
        className="group flex max-w-full flex-col items-center rounded-3xl text-foreground -outline-offset-2 enabled:cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
      >
        {narrow ? (
          <>
            <span
              data-companion-medallion=""
              className="relative z-1 block rounded-full bg-background"
            >
              <TeamFace
                environmentId={environmentId}
                author={author}
                action={action}
                size={size}
                full
                animate
              />
            </span>
            <span
              data-companion-label=""
              className="-mt-1.5 flex max-w-28 flex-col items-center rounded-3xl bg-background px-2.5 pt-1.5 pb-1 text-center"
            >
              <span className="max-w-full truncate text-xs leading-4 font-semibold text-foreground">
                {name}
              </span>
              {action !== "idle" && (
                <span
                  data-companion-switch=""
                  key={action}
                  className="mt-0.5 flex max-w-full items-center gap-1 text-2xs leading-3.5 text-muted-foreground"
                >
                  <StatusIcon className="size-3 shrink-0" />
                  <span className="truncate">{m(actions[action])}</span>
                </span>
              )}
            </span>
          </>
        ) : (
          <>
            <TeamFace environmentId={environmentId} author={author} action={action} height={size} />
            <span className="mt-1 max-w-full truncate rounded-full bg-background px-3 py-1 text-sm font-medium shadow-xs group-enabled:group-hover:bg-primary group-enabled:group-hover:text-primary-foreground">
              {name}
            </span>
          </>
        )}
      </button>
      {companions.canManage && (
        <div className="absolute top-0 right-0 z-2">
          <HelperChatPopover
            environmentId={environmentId}
            threadId={threadId}
            figure={figure}
            side={narrow ? "bottom" : "top"}
            openChat={openChat}
          />
        </div>
      )}
    </div>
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

export function useTeamAssignments({ environmentId, threadId }: ThreadProps, enabled = true) {
  const canManage = useTeamAccess(environmentId);
  const team = useEnvironmentQuerySelector(
    enabled && canManage ? serverEnvironment.companionTeam(environmentId)(threadId) : null,
    selectAsyncData,
  );
  return team?.assignments ?? [];
}

export function companionTaskTitle(title: string, helper: CompanionAuthor | undefined) {
  return helper ? `${helper.name} · ${title}` : title;
}

export function TeamHistory({
  environmentId,
  task,
}: {
  environmentId: EnvironmentId;
  task: CompanionAssignment;
}) {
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
        <KeepHelper environmentId={environmentId} threadId={task.threadId} helper={task.helper} />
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
