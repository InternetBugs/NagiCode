import type { LegendListRef } from "@legendapp/list/react";
import { companionApi } from "@t3tools/client-runtime/companion";
import {
  isRestingAction,
  reactionRemainingMs,
  SLEEP_AFTER_MS,
  SLEEPY_AFTER_MS,
  WORK_ACTION_DELAY_MS,
} from "@t3tools/client-runtime/companion-portrait";
import {
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  companionRunAuthor,
  isBuiltInCompanionId,
  type CompanionNote,
  type CompanionProfile,
  type EnvironmentId,
  type OrchestrationV2RunStatus,
  type RunId,
  type ThreadId,
} from "@t3tools/contracts";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { useNavigate } from "@tanstack/react-router";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { T, useGT, useMessages } from "gt-react";
import {
  BookHeartIcon,
  BookOpenIcon,
  BrainIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  FilePenLineIcon,
  FingerprintIcon,
  HeartIcon,
  ImagesIcon,
  MessageCircleIcon,
  MoonIcon,
  SearchIcon,
  SettingsIcon,
  TerminalIcon,
  UsersRoundIcon,
  WifiOffIcon,
  ZapIcon,
} from "lucide-react";
import { createContext, use, useEffect, useState, type ReactElement, type ReactNode } from "react";

import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { cn, randomUUID } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
import { useEnvironmentQuerySelector } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope, usePreparedConnection } from "~/state/session";
import { useChatCanvas } from "../chat/ChatCanvasContext";
import { forwardWheelToTimeline } from "../chat/timelineMinimapWheel";
import { Button, InlineButton } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import "./companion.css";
import { installCompanionPack, useCompanionPacks } from "./packs";
import { ThreadCompanionMenu } from "./ThreadCompanionMenu";
import {
  TeamFace,
  TeamFloatHelpers,
  teamGutters,
  useTeamFigures,
  type ChatCompanions,
  type TeamFigure,
} from "./Team";
import { CompanionSpeech } from "./CompanionSpeech";
import { DesktopCompanion } from "./DesktopCompanion";
import { Face } from "./Face";
import { useReminder, type Conversation } from "./Journal";
import {
  actions,
  PortraitContext,
  saveDisplay,
  usePortraitLibrary,
  usePortraits,
  type Action,
} from "./portraits";

export type CompanionSettingsTab = "profile" | "appearance" | "journal" | "relationships";

const CompanionContext = createContext<{
  environmentId: EnvironmentId;
  threadId: ThreadId;
  canManage: boolean;
  profile: CompanionProfile | null;
  conversation: Conversation;
  companions: ChatCompanions;
} | null>(null);
const ActionContext = createContext<Action>("idle");
const ReminderContext = createContext(false);

export const statusIcons = {
  idle: ZapIcon,
  thinking: BrainIcon,
  reading: BookOpenIcon,
  coding: FilePenLineIcon,
  searching: SearchIcon,
  running: TerminalIcon,
  waiting: MessageCircleIcon,
  success: CheckIcon,
  failed: CircleAlertIcon,
  happy: HeartIcon,
  sleepy: MoonIcon,
  sleeping: MoonIcon,
};

function usePortraitAction(
  action: Action,
  completedAt: string | null,
  threadId: string,
  enabled: boolean,
) {
  const view = useOwnerWindow();
  const [rest, setRest] = useState<{
    threadId: string;
    completedAt: string | null;
    action: Action;
  }>();
  const resting = isRestingAction(action);
  const workingThread = enabled && !resting && action !== "waiting" ? threadId : null;
  const [work, setWork] = useState({ threadId: workingThread, action });
  if (work.threadId !== workingThread) setWork({ threadId: workingThread, action });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Brief tool calls between reasoning chunks would restart the portrait video on every switch.
  useEffect(() => {
    if (workingThread === null || action === work.action) return;
    const timer = view.setTimeout(
      () => setWork({ threadId: workingThread, action }),
      WORK_ACTION_DELAY_MS,
    );
    return () => view.clearTimeout(timer);
  }, [action, work.action, workingThread, view]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Short reactions and inactivity timers belong only to the visible conversation.
  useEffect(() => {
    if (!enabled || !resting) return;
    const remaining = reactionRemainingMs(completedAt ? Date.parse(completedAt) : null, Date.now());
    const schedule = (next: Action, delay: number) =>
      view.setTimeout(() => setRest({ threadId, completedAt, action: next }), delay);
    const timers = [
      schedule("idle", remaining),
      schedule("sleepy", SLEEPY_AFTER_MS),
      schedule("sleeping", SLEEP_AFTER_MS),
    ];
    if (remaining > 0) timers.push(schedule(action, 0));
    return () => timers.forEach((timer) => view.clearTimeout(timer));
  }, [action, enabled, threadId, completedAt, resting, view]);
  if (workingThread !== null) return work.action;
  if (!resting) return action;
  if (rest?.threadId !== threadId) return "idle";
  return rest.completedAt === completedAt ? rest.action : action;
}

async function persistQuickMemory(
  prepared: NonNullable<Option.Option.Value<ReturnType<typeof usePreparedConnection>>>,
  note: CompanionNote,
): Promise<"saved" | "rejected"> {
  const current = await runEnvironmentRequest(companionApi(prepared).journal({ type: "read" }));
  const next = await runEnvironmentRequest(
    companionApi(prepared).journal({ type: "save", note, revision: current.revision }),
  );
  return next.revision === current.revision + 1 ? "saved" : "rejected";
}

function CompanionQuickCard({ onClose }: { onClose: () => void }) {
  const context = use(CompanionContext);
  const reminder = use(ReminderContext);
  const activity = use(ActionContext);
  const display = usePortraits((state) => state.display);
  const { key, id: portraitId } = use(PortraitContext);
  const ready = usePortraits((state) => state.images[key] !== undefined);
  const navigate = useNavigate();
  const gt = useGT();
  const m = useMessages();
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);

  const environmentId = context?.environmentId ?? null;
  const online = useEnvironment(environmentId)?.connection.phase === "connected";
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const packCatalog = useCompanionPacks((state) =>
    environmentId ? state.catalogs[environmentId] : undefined,
  );

  if (!context?.profile) return null;

  const { profile, conversation } = context;
  const { action, showReminder } = resolveDisplayedAction(activity, reminder);
  const StatusIcon = statusIcons[action];

  const openSettings = (tab: CompanionSettingsTab) => {
    onClose();
    if (tab === "journal") {
      void navigate({
        to: "/journal",
        search: {
          machine: context.environmentId,
          projectId: conversation.projectId,
          ...(conversation.threadId ? { threadId: conversation.threadId } : {}),
        },
      });
      return;
    }
    void navigate({
      to: "/settings/companion",
      search: {
        machine: context.environmentId,
        tab,
        projectId: conversation.projectId,
        ...(conversation.threadId ? { threadId: conversation.threadId } : {}),
      },
    });
  };

  const toggleFloating = () => {
    const nextFloating = !display.floating;
    void saveDisplay({ ...display, floating: nextFloating }).then(
      () => {
        if (!nextFloating) {
          onClose();
          toastManager.add({
            type: "info",
            title: gt`Portrait hidden in chat`,
            description: gt`Re-enable it anytime in Settings → Companion.`,
          });
        }
      },
      () => {
        toastManager.add({ type: "error", title: gt`Could not save portrait settings` });
      },
    );
  };

  const submitMemory = () => {
    const text = draft.trim();
    if (!prepared || !text || pending) return;
    setPending(true);
    const note: CompanionNote = {
      id: randomUUID(),
      text,
      date: new Date().toISOString(),
      favorite: false,
      locked: false,
      kind: "preference",
    };
    void persistQuickMemory(prepared, note).then(
      (outcome) => {
        setPending(false);
        if (outcome === "saved") {
          setDraft("");
          toastManager.add({ type: "success", title: gt`Memory saved` });
        } else {
          toastManager.add({
            type: "error",
            title: gt`Could not save this memory. Review and retry.`,
          });
        }
      },
      () => {
        setPending(false);
        toastManager.add({ type: "error", title: gt`Could not load or save memories` });
      },
    );
  };

  const links = [
    ...(canWrite && manage
      ? [{ tab: "journal" as const, label: gt`Memories and diary`, Icon: BookHeartIcon }]
      : []),
    { tab: "profile" as const, label: gt`Profile`, Icon: FingerprintIcon },
    { tab: "appearance" as const, label: gt`Portraits and layout`, Icon: ImagesIcon },
  ];

  const floatingToggleLabel = display.floating
    ? gt`Hide portrait in chat`
    : gt`Show portrait in chat`;

  const standardPack =
    isBuiltInCompanionId(portraitId) && packCatalog
      ? packCatalog.packs.find(
          (entry) => entry.companionId === portraitId && entry.tier === "standard",
        )
      : undefined;
  const hasAnyInstalledPack =
    isBuiltInCompanionId(portraitId) && packCatalog
      ? packCatalog.packs.some(
          (entry) =>
            entry.companionId === portraitId &&
            (entry.status === "bundled" || entry.status === "installed"),
        )
      : true;
  const showPackBanner =
    canWrite &&
    manage &&
    !hasAnyInstalledPack &&
    standardPack !== undefined &&
    (standardPack.status === "not_installed" ||
      standardPack.status === "downloading" ||
      standardPack.status === "error");

  const startStandardDownload = () => {
    if (!standardPack) return;
    void installCompanionPack(context.environmentId, standardPack.companionId, "standard").catch(
      () => {
        toastManager.add({
          type: "error",
          title: gt`Could not start animation pack download`,
        });
      },
    );
  };

  return (
    <div className="w-full overflow-hidden rounded-[inherit]">
      <div
        data-companion-header-surface=""
        className="flex items-center gap-3 border-b border-border/60 px-3.5 py-3"
      >
        <div className="shrink-0 rounded-full bg-background/80 ring-1 ring-border/70">
          <Face name={profile.name} action={action} size={40} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">
            {context.canManage ? (
              <ThreadCompanionMenu
                environmentId={context.environmentId}
                threadId={context.threadId}
              >
                <InlineButton aria-label={gt`Switch companion`} className="max-w-full">
                  <span className="truncate">{profile.name}</span>
                  <ChevronDownIcon className="size-3.5 shrink-0" />
                </InlineButton>
              </ThreadCompanionMenu>
            ) : (
              profile.name
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            {!online ? (
              <>
                <WifiOffIcon className="size-3 shrink-0" />
                <span className="truncate">
                  <T>Disconnected</T>
                </span>
              </>
            ) : showReminder ? (
              <>
                <HeartIcon className="size-3 shrink-0 text-primary" />
                <span className="truncate">
                  <T>Time to stretch and rest your eyes.</T>
                </span>
              </>
            ) : action !== "idle" ? (
              <>
                <StatusIcon className="size-3 shrink-0" />
                <span className="truncate">{m(actions[action])}</span>
              </>
            ) : profile.address ? (
              <span className="truncate">{gt`Calls you ${{ address: profile.address }}`}</span>
            ) : (
              <span className="truncate">{m(actions.idle)}</span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <SharedTooltipTrigger
            label={floatingToggleLabel}
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={floatingToggleLabel}
                disabled={!ready}
                onClick={toggleFloating}
              >
                {display.floating ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
            }
          />
          <SharedTooltipTrigger
            label={gt`Companion settings`}
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Companion settings`}
                onClick={() => openSettings("profile")}
              >
                <SettingsIcon />
              </Button>
            }
          />
        </div>
      </div>

      {showPackBanner && standardPack && (
        <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-3.5 py-2.5 text-xs">
          {standardPack.status === "downloading" ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <Spinner className="size-3.5" />
              <span>
                {standardPack.size > 0 && standardPack.downloadedBytes !== undefined
                  ? gt`Downloading animation… ${{ percent: Math.min(99, Math.round((standardPack.downloadedBytes / standardPack.size) * 100)) }}%`
                  : gt`Downloading animation…`}
              </span>
            </span>
          ) : (
            <>
              <span className="truncate text-muted-foreground">
                {standardPack.status === "error" ? (
                  <T>Animation download failed</T>
                ) : (
                  <T>Animated portrait available</T>
                )}
              </span>
              <Button size="xs" variant="outline" onClick={startStandardDownload}>
                <DownloadIcon className="size-3.5" />
                <span>{gt`Download (${{ size: formatBytes(standardPack.size) }})`}</span>
              </Button>
            </>
          )}
        </div>
      )}

      {canWrite && manage && prepared && (
        <form
          className="border-b border-border/60 px-3.5 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            submitMemory();
          }}
        >
          <Textarea
            size="sm"
            rows={2}
            maxLength={500}
            disabled={pending}
            placeholder={gt`Quick note to remember…`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                draft.trim()
              ) {
                event.preventDefault();
                submitMemory();
              }
            }}
          />
          <div className="mt-2 flex items-center justify-end gap-2">
            <Button size="xs" type="submit" disabled={pending || !draft.trim()}>
              <T>Remember</T>
            </Button>
          </div>
        </form>
      )}

      <div className="grid gap-0.5 p-1.5">
        {links.map(({ tab, label, Icon }) => (
          <button
            key={tab}
            type="button"
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => openSettings(tab)}
          >
            <Icon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{label}</span>
            <ChevronRightIcon className="ms-auto size-3.5 shrink-0 text-muted-foreground/70" />
          </button>
        ))}
      </div>
    </div>
  );
}

function CompanionPopoverTrigger({
  side,
  align,
  sideOffset = 8,
  trigger,
}: {
  side: "top" | "bottom" | "left" | "right";
  align: "start" | "center" | "end";
  sideOffset?: number;
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverPopup
        width="md"
        padding="none"
        side={side}
        align={align}
        sideOffset={sideOffset}
        touchBackdrop
      >
        <CompanionQuickCard onClose={() => setOpen(false)} />
      </PopoverPopup>
    </Popover>
  );
}

export function CompanionScope({
  desktop,
  runStatus,
  environmentId,
  companions,
  action: activity,
  completedAt,
  threadId,
  conversation,
  children,
}: {
  desktop: boolean;
  runStatus: OrchestrationV2RunStatus | undefined;
  environmentId: EnvironmentId;
  companions: ChatCompanions | null;
  action: Action;
  completedAt: string | null;
  threadId: ThreadId;
  conversation: Conversation;
  children: ReactNode;
}) {
  const profile = companions?.profile ?? null;
  const visible = !!profile?.enabled;
  const portraits = usePortraitLibrary(environmentId, visible, companions?.leadId ?? undefined);
  const action = usePortraitAction(activity, completedAt, threadId, visible);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const reminder = useReminder(
    environmentId,
    threadId,
    visible && manage && write,
    conversation.projectId,
  );
  return (
    <CompanionContext
      value={
        companions
          ? {
              environmentId,
              threadId,
              canManage: companions.canManage,
              profile,
              conversation,
              companions,
            }
          : null
      }
    >
      <PortraitContext value={portraits}>
        {desktop && visible && (
          <DesktopCompanion
            name={profile.name}
            action={resolveDisplayedAction(action, !!reminder).action}
            activity={activity}
            runStatus={runStatus}
            environmentId={environmentId}
          />
        )}
        <ReminderContext value={!!reminder}>
          <ActionContext value={action}>{children}</ActionContext>
        </ReminderContext>
      </PortraitContext>
    </CompanionContext>
  );
}

export function CompanionHeaderButton() {
  const context = use(CompanionContext);
  const gt = useGT();
  if (!context?.canManage) return null;
  return (
    <ThreadCompanionMenu environmentId={context.environmentId} threadId={context.threadId}>
      <Button
        size="icon-sm-pill"
        variant="ghost-muted"
        aria-label={gt`Switch companion`}
        title={gt`Switch companion`}
      >
        {context.profile ? (
          <Face name={context.profile.name} action="idle" size={24} />
        ) : (
          <UsersRoundIcon />
        )}
      </Button>
    </ThreadCompanionMenu>
  );
}

export function CompanionAuthor({ runId }: { runId: RunId | null }) {
  const context = use(CompanionContext);
  const portrait = use(PortraitContext);
  const show = usePortraits((state) => state.display.avatar);
  const threadId = context?.conversation.threadId;
  const author = useEnvironmentQuerySelector(
    context?.canManage && show && threadId && runId
      ? serverEnvironment.companionTeam(context.environmentId)(threadId)
      : null,
    (result) =>
      threadId && runId
        ? companionRunAuthor(
            AsyncResult.getOrElse(result, () => null),
            threadId,
            runId,
          )
        : undefined,
  );
  if (context && author && (author.id !== portrait.id || author.name !== context.profile?.name)) {
    return (
      <h3 className="mb-2 flex min-w-0 items-center gap-2 text-sm font-semibold">
        <TeamFace environmentId={context.environmentId} author={author} />
        <span className="truncate">{author.name}</span>
      </h3>
    );
  }
  if (!show || !context?.profile || author === null) {
    return <h3 className="sr-only select-none">NagiCode</h3>;
  }
  return (
    <h3 className="mb-2">
      <CompanionPopoverTrigger
        side="bottom"
        align="start"
        sideOffset={6}
        trigger={
          <button
            type="button"
            className="inline-flex max-w-full cursor-pointer items-center gap-2 text-sm font-semibold hover:underline"
          >
            <Face action="idle" name={context.profile.name} size={26} />
            <span className="truncate">{context.profile.name}</span>
          </button>
        }
      />
    </h3>
  );
}

const FIGURE_ASPECT_RATIO = 360 / 544;
const GUTTER_MARGIN_LEFT = 16;
const GUTTER_MARGIN_RIGHT = 20;
const GUTTER_MIN_FIGURE_WIDTH = 92;
const GUTTER_MIN_FIGURE_HEIGHT = 110;
const GUTTER_BOTTOM_INSET = 24;
const GUTTER_TOP_CLEARANCE = 16;
const GUTTER_PREVIEW_GAP = 16;
const GUTTER_LABEL_ALLOWANCE = 58;
const GUTTER_SPEECH_HEIGHT = 96;

function resolveDisplayedAction(
  activity: Action,
  reminder: boolean,
): {
  action: Action;
  showReminder: boolean;
} {
  const showReminder = reminder && ["idle", "sleeping", "sleepy"].includes(activity);
  return {
    action: showReminder ? "happy" : activity,
    showReminder,
  };
}

function resolveMedallionSize(size: number): 64 | 80 | 96 {
  if (size <= 280) return 64;
  if (size >= 480) return 96;
  return 80;
}

type GutterPlacement =
  | {
      kind: "gutter";
      slotLeft: number;
      slotWidth: number;
      slotBottom: number;
      figureHeight: number;
      speechAbove: boolean;
    }
  | { kind: "narrow" }
  | { kind: "none" };

function overlapsRect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function resolveGutterPlacement(
  canvas: NonNullable<ReturnType<typeof useChatCanvas>>,
  desiredSize: number,
): GutterPlacement {
  const { container, layout, detailsCardPlacement, detailsCardOccupiedBottom = 0 } = canvas;
  if (container.width <= 0 || container.height <= 0) return { kind: "none" };

  const chatRight = layout.chat.left + layout.chat.width;
  const hasInlineDetailsCard = detailsCardPlacement !== null && detailsCardOccupiedBottom > 0;
  const zoneLeft = hasInlineDetailsCard
    ? Math.max(chatRight + GUTTER_MARGIN_LEFT, detailsCardPlacement.x)
    : chatRight + GUTTER_MARGIN_LEFT;
  const zoneRight = hasInlineDetailsCard
    ? detailsCardPlacement.x + detailsCardPlacement.width
    : container.width - GUTTER_MARGIN_RIGHT;
  const usableWidth = zoneRight - zoneLeft;
  if (usableWidth < GUTTER_MIN_FIGURE_WIDTH) return { kind: "narrow" };

  const bottomFloor = container.height - GUTTER_BOTTOM_INSET;
  if (bottomFloor - GUTTER_TOP_CLEARANCE - GUTTER_LABEL_ALLOWANCE < GUTTER_MIN_FIGURE_HEIGHT) {
    return { kind: "none" };
  }

  const topCeiling = hasInlineDetailsCard
    ? detailsCardOccupiedBottom + GUTTER_TOP_CLEARANCE
    : GUTTER_TOP_CLEARANCE;

  const fitSlot = (bandTop: number, bandBottom: number) => {
    const maxFigureHeight = bandBottom - bandTop - GUTTER_LABEL_ALLOWANCE;
    if (maxFigureHeight < GUTTER_MIN_FIGURE_HEIGHT) return null;

    const desiredHeight = Math.min(desiredSize, maxFigureHeight);
    const desiredWidth = Math.round(desiredHeight * FIGURE_ASPECT_RATIO);
    const figureWidth = Math.min(desiredWidth, usableWidth);
    const figureHeight = Math.round(figureWidth / FIGURE_ASPECT_RATIO);
    if (figureHeight < GUTTER_MIN_FIGURE_HEIGHT) return null;

    const slotWidth = hasInlineDetailsCard
      ? usableWidth
      : Math.min(usableWidth, Math.max(figureWidth, 216));
    const laneBand = hasInlineDetailsCard ? usableWidth : Math.min(usableWidth, 260);
    const slotLeft = Math.round(zoneLeft + Math.max(0, (laneBand - slotWidth) / 2));
    const slotHeight = figureHeight + GUTTER_LABEL_ALLOWANCE;
    const slotTop = bandBottom - slotHeight;
    const speechTop = slotTop - GUTTER_SPEECH_HEIGHT;
    const speechAbove =
      speechTop >= bandTop &&
      (!layout.frame ||
        !overlapsRect(layout.frame, {
          x: slotLeft,
          y: speechTop,
          width: slotWidth,
          height: GUTTER_SPEECH_HEIGHT,
        }));

    return {
      kind: "gutter" as const,
      slotLeft,
      slotWidth,
      slotTop,
      slotHeight,
      speechAbove,
      slotBottom: container.height - bandBottom,
      figureHeight,
    };
  };

  const defaultSlot = fitSlot(topCeiling, bottomFloor);
  if (!defaultSlot) return { kind: "narrow" };

  const previewFrame = layout.frame;
  if (
    !previewFrame ||
    !overlapsRect(previewFrame, {
      x: defaultSlot.slotLeft,
      y: defaultSlot.slotTop,
      width: defaultSlot.slotWidth,
      height: defaultSlot.slotHeight,
    })
  ) {
    return defaultSlot;
  }

  const aboveSlot = fitSlot(topCeiling, Math.min(bottomFloor, previewFrame.y - GUTTER_PREVIEW_GAP));
  const belowSlot = fitSlot(
    Math.max(topCeiling, previewFrame.y + previewFrame.height + GUTTER_PREVIEW_GAP),
    bottomFloor,
  );
  if (belowSlot && (!aboveSlot || belowSlot.figureHeight >= aboveSlot.figureHeight)) {
    return belowSlot;
  }
  return aboveSlot ?? { kind: "narrow" };
}

export function useCompanionDraftHeroState() {
  const context = use(CompanionContext);
  const reminder = use(ReminderContext);
  const activity = use(ActionContext);
  const floating = usePortraits((state) => state.display.floating);
  if (!context?.profile || !floating) return null;
  const { action, showReminder } = resolveDisplayedAction(activity, reminder);
  return {
    name: context.profile.name,
    address: context.profile.address.trim(),
    greetings: context.profile.greetings,
    action,
    showReminder,
  };
}

export function CompanionDraftHeadlineFallback({ children }: { children: ReactNode }) {
  const hero = useCompanionDraftHeroState();
  return hero ? null : children;
}

export function CompanionDraftHero({ headline }: { headline: ReactNode }) {
  const hero = useCompanionDraftHeroState();
  if (!hero) return null;
  return (
    <div
      data-companion-hero=""
      className="chat-composer-lane pointer-events-none flex w-full flex-col items-center justify-end"
    >
      <CompanionPopoverTrigger
        side="right"
        align="center"
        sideOffset={12}
        trigger={
          <button
            type="button"
            aria-label={hero.name}
            className="pointer-events-auto flex min-h-0 max-w-full flex-1 cursor-pointer flex-col items-center justify-end rounded-2xl text-foreground focus-visible:outline-2 focus-visible:outline-ring [-webkit-app-region:no-drag]"
          >
            <Face name={hero.name} action={hero.action} animate frameless />
          </button>
        }
      />
      <div className="w-full shrink-0">{headline}</div>
    </div>
  );
}

function CompanionLabel({
  name,
  action,
  showReminder,
  placement,
}: {
  name: string;
  action: Action;
  showReminder: boolean;
  placement: "narrow" | "gutter";
}) {
  const m = useMessages();
  const StatusIcon = statusIcons[action];

  return (
    <span
      data-companion-label=""
      className={cn(
        "flex max-w-full flex-col items-center rounded-3xl bg-background text-center",
        placement === "narrow" ? "-mt-1.5 px-3 pt-2 pb-1.5" : "mt-1.5 px-3.5 py-1.5",
      )}
    >
      <span className="max-w-full truncate text-sm leading-5 font-semibold text-foreground">
        {name}
      </span>
      {(showReminder || action !== "idle") && (
        <span
          data-companion-switch=""
          key={action}
          className="mt-0.5 flex max-w-full items-center gap-1 text-xs leading-4 text-muted-foreground"
        >
          <StatusIcon className="size-3.5 shrink-0" />
          <span className="truncate">
            {showReminder ? <T>Time to stretch and rest your eyes.</T> : m(actions[action])}
          </span>
        </span>
      )}
    </span>
  );
}

function CompanionPortraitSlot({
  listRef,
  kind,
  medallionSize,
  helpers,
  slotLeft,
  slotWidth,
  slotBottom,
  figureHeight,
  speechAbove,
}: {
  listRef: React.RefObject<LegendListRef | null>;
  kind: "narrow" | "gutter";
  medallionSize: 64 | 80 | 96;
  helpers: readonly TeamFigure[];
  slotLeft: number;
  slotWidth: number;
  slotBottom: number;
  figureHeight: number;
  speechAbove: boolean;
}) {
  const context = use(CompanionContext);
  const reminder = use(ReminderContext);
  const activity = use(ActionContext);
  const portrait = use(PortraitContext);
  if (!context?.profile) return null;

  const { profile } = context;
  const { action, showReminder } = resolveDisplayedAction(activity, reminder);
  const wheelTarget = (node: HTMLButtonElement | null) => {
    if (!node) return;
    const forward = (event: WheelEvent) => {
      const timeline = listRef.current?.getScrollableNode();
      if (timeline) forwardWheelToTimeline(event, timeline);
    };
    node.addEventListener("wheel", forward, { passive: false });
    return () => node.removeEventListener("wheel", forward);
  };

  const hasHelpers = kind === "narrow" && helpers.length > 0;
  const speech = !showReminder && (
    <CompanionSpeech
      key={JSON.stringify([portrait.key, context.conversation.threadId, profile])}
      environmentId={context.environmentId}
      threadId={context.conversation.threadId}
      projectId={context.conversation.projectId}
      action={activity}
      position={
        kind === "narrow" ? (hasHelpers ? "under" : "beside") : speechAbove ? "above" : "below"
      }
    />
  );

  if (kind === "narrow") {
    return (
      <div
        data-companion-float=""
        data-size={medallionSize}
        className="@container/portrait pointer-events-none absolute start-(--chat-lane-inset-start) end-(--chat-lane-inset-end) top-2 z-10 flex justify-center"
      >
        {speech}
        <div className={cn("flex max-w-full items-end justify-center", hasHelpers && "gap-1.5")}>
          <CompanionPopoverTrigger
            side="bottom"
            align="center"
            sideOffset={8}
            trigger={
              <button
                ref={wheelTarget}
                type="button"
                data-companion-float-trigger=""
                className={cn(
                  "pointer-events-auto flex cursor-pointer flex-col items-center rounded-3xl text-foreground -outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring [-webkit-app-region:no-drag]",
                  hasHelpers ? "max-w-[min(10rem,45%)] shrink-0" : "max-w-[min(16rem,85%)]",
                )}
              >
                <span
                  data-companion-medallion=""
                  className="relative z-1 block rounded-full bg-background"
                >
                  <Face name={profile.name} action={action} size={medallionSize} animate full />
                </span>
                <CompanionLabel
                  name={profile.name}
                  action={action}
                  showReminder={showReminder}
                  placement="narrow"
                />
              </button>
            }
          />
          {hasHelpers && (
            <TeamFloatHelpers
              environmentId={context.environmentId}
              threadId={context.threadId}
              companions={context.companions}
              figures={helpers}
              medallionSize={Math.max(48, Math.round(medallionSize * 0.85))}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-companion-gutter=""
      style={{
        left: slotLeft,
        width: slotWidth,
        bottom: slotBottom,
      }}
      className="@container/portrait pointer-events-none absolute z-10 flex justify-center"
    >
      {speech}
      <CompanionPopoverTrigger
        side="left"
        align="end"
        sideOffset={12}
        trigger={
          <button
            ref={wheelTarget}
            type="button"
            className="pointer-events-auto flex max-w-full cursor-pointer flex-col items-center rounded-2xl text-foreground focus-visible:outline-2 focus-visible:outline-ring [-webkit-app-region:no-drag]"
          >
            <Face name={profile.name} action={action} size={figureHeight} animate frameless />
            <CompanionLabel
              name={profile.name}
              action={action}
              showReminder={showReminder}
              placement="gutter"
            />
          </button>
        }
      />
    </div>
  );
}

function ActiveCompanionPortrait({
  listRef,
  rightPanelOpen,
  context,
  displaySize,
}: {
  listRef: React.RefObject<LegendListRef | null>;
  rightPanelOpen: boolean;
  context: NonNullable<React.ContextType<typeof CompanionContext>>;
  displaySize: number;
}) {
  const canvas = useChatCanvas();
  const teamGutterFits = teamGutters(canvas, displaySize) !== null;
  const basePlacement =
    rightPanelOpen || !canvas
      ? rightPanelOpen
        ? ({ kind: "narrow" } as const)
        : ({ kind: "none" } as const)
      : resolveGutterPlacement(canvas, displaySize);
  const helpers = useTeamFigures(
    context.environmentId,
    context.threadId,
    context.companions,
    !teamGutterFits && context.conversation.threadId !== null && basePlacement.kind !== "none",
  );

  if (basePlacement.kind === "none") return null;

  const placement =
    basePlacement.kind === "gutter" && helpers.length > 0
      ? ({ kind: "narrow" } as const)
      : basePlacement;

  return (
    <CompanionPortraitSlot
      listRef={listRef}
      kind={placement.kind}
      medallionSize={resolveMedallionSize(displaySize)}
      helpers={placement.kind === "narrow" ? helpers : []}
      slotLeft={placement.kind === "gutter" ? placement.slotLeft : 0}
      slotWidth={placement.kind === "gutter" ? placement.slotWidth : 0}
      slotBottom={placement.kind === "gutter" ? placement.slotBottom : 0}
      figureHeight={placement.kind === "gutter" ? placement.figureHeight : 0}
      speechAbove={placement.kind === "gutter" ? placement.speechAbove : false}
    />
  );
}

export function CompanionPortrait({
  listRef,
  rightPanelOpen,
}: {
  listRef: React.RefObject<LegendListRef | null>;
  rightPanelOpen: boolean;
}) {
  const context = use(CompanionContext);
  const display = usePortraits((state) => state.display);
  if (!context?.profile || !display.floating) return null;

  return (
    <ActiveCompanionPortrait
      listRef={listRef}
      rightPanelOpen={rightPanelOpen}
      context={context}
      displaySize={display.size}
    />
  );
}
