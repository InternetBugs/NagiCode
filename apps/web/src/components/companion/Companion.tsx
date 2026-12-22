import type { LegendListRef } from "@legendapp/list/react";
import {
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  DEFAULT_COMPANION_PROFILE,
  type CompanionProfile,
  type EnvironmentId,
} from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import {
  PencilIcon,
  XIcon,
  ImagesIcon,
  ListChecksIcon,
  FingerprintIcon,
  BookHeartIcon,
  HeartIcon,
  ZapIcon,
  BookOpenIcon,
  CheckIcon,
  CircleAlertIcon,
  FilePenLineIcon,
  MessageCircleIcon,
  MoonIcon,
  SearchIcon,
  TerminalIcon,
  BrainIcon,
} from "lucide-react";
import { createContext, use, useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { useOwnerWindow } from "~/lib/ownerWindow";
import "./companion.css";
import { Activity, type ActivityRows } from "./Activity";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useEnvironment } from "~/state/environments";
import { useEnvironmentScope } from "~/state/session";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Switch } from "../ui/switch";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { toastManager } from "../ui/toast";
import { useChatCanvas } from "../chat/ChatCanvasContext";
import { forwardWheelToTimeline } from "../chat/timelineMinimapWheel";
import { actions, loadPortraits, usePortraits, type Action } from "./portraits";
import { AppearanceEditor } from "./AppearanceEditor";
import { Face } from "./Face";
import { Journal, useReminder, type Conversation } from "./Journal";

type View = "activity" | "profile" | "edit" | "appearance" | "journal";

const CompanionContext = createContext<{
  profile: CompanionProfile;
  open: (view: View) => void;
} | null>(null);
const ActionContext = createContext<Action>("idle");
const DetailsOpenContext = createContext(false);
const ReminderContext = createContext(false);

const statusIcons = {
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
  const resting =
    action === "idle" || action === "success" || action === "failed" || action === "happy";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Short reactions and inactivity timers belong only to the visible conversation.
  useEffect(() => {
    if (!enabled || !resting) return;
    const remaining = completedAt
      ? Math.min(8_000, Date.parse(completedAt) + 8_000 - Date.now())
      : 0;
    const schedule = (next: Action, delay: number) =>
      view.setTimeout(() => setRest({ threadId, completedAt, action: next }), delay);
    const timers = [
      schedule("idle", Math.max(0, remaining)),
      schedule("sleepy", 5 * 60_000),
      schedule("sleeping", 15 * 60_000),
    ];
    if (remaining > 0) timers.push(schedule(action, 0));
    return () => timers.forEach((timer) => view.clearTimeout(timer));
  }, [action, enabled, threadId, completedAt, resting, view]);
  if (!resting) return action;
  if (rest?.threadId !== threadId) return "idle";
  return rest.completedAt === completedAt ? rest.action : action;
}

function ProfileEditor({
  environmentId,
  profile,
  done,
}: {
  environmentId: EnvironmentId;
  profile: CompanionProfile | null;
  done: () => void;
}) {
  const gt = useGT();
  const [draft, setDraft] = useState(profile ?? DEFAULT_COMPANION_PROFILE);
  const [pending, setPending] = useState(false);
  const save = useUpdateEnvironmentSettings(environmentId);
  const fields = [
    ["name", gt`Name`, 60],
    ["address", gt`What should I call you?`, 60],
    ["personality", gt`Personality`, 1200],
    ["style", gt`Speaking style`, 600],
    ["background", gt`Interests and backstory`, 2000],
    ["instructions", gt`Additional preferences`, 2000],
  ] as const;
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.name.trim() || pending) return;
        setPending(true);
        save(
          { companion: { ...draft, name: draft.name.trim() } },
          { onSaved: done, onFailed: () => setPending(false) },
        );
      }}
    >
      <label className="flex items-center justify-between text-sm font-medium">
        <T>Enable companion</T>
        <Switch
          checked={draft.enabled}
          onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
        />
      </label>
      {fields.map(([key, title, maxLength]) => {
        const props = {
          value: draft[key],
          maxLength,
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            setDraft({ ...draft, [key]: event.target.value }),
        };
        return (
          <label className="grid gap-1.5 text-sm" key={key}>
            {title}
            {key === "name" || key === "address" ? (
              <Input {...props} required={key === "name"} />
            ) : (
              <Textarea rows={key === "personality" ? 3 : 2} {...props} />
            )}
          </label>
        );
      })}
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Applies to your conversations across projects on this environment. Profile details are
          sent to the selected model.
        </T>
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <div className="me-auto">
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => setDraft({ ...DEFAULT_COMPANION_PROFILE, enabled: draft.enabled })}
          >
            <T>Reset profile</T>
          </Button>
        </div>
        <Button type="button" variant="ghost" onClick={done} disabled={pending}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" disabled={pending || !draft.name.trim()}>
          <T>Save</T>
        </Button>
      </div>
    </form>
  );
}

function ProfilePanel({
  environmentId,
  profile,
  action,
  view,
  changeView,
  inSettings = false,
  conversation,
  docked = false,
  items = [],
}: {
  environmentId: EnvironmentId;
  profile: CompanionProfile | null;
  action: Action;
  view: View;
  changeView: (view: View | null) => void;
  inSettings?: boolean;
  conversation?: Conversation;
  docked?: boolean;
  items?: ActivityRows;
}) {
  const gt = useGT();
  const m = useMessages();
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const online = useEnvironment(environmentId)?.connection.phase === "connected";
  const show = usePortraits((state) => state.display.panel);
  const Title = docked ? "h2" : inSettings ? DialogTitle : SheetTitle;
  const tabs = [
    ...(conversation
      ? [{ view: "activity" as const, title: gt`Current conversation`, Icon: ListChecksIcon }]
      : []),
    { view: "appearance" as const, title: gt`Portraits and layout`, Icon: ImagesIcon },
    { view: "profile" as const, title: gt`Profile`, Icon: FingerprintIcon },
    ...(canWrite && manage
      ? [{ view: "journal" as const, title: gt`Memories and diary`, Icon: BookHeartIcon }]
      : []),
  ];
  const current = view === "edit" ? "profile" : view;
  const active = Math.max(
    0,
    tabs.findIndex((tab) => tab.view === current),
  );
  const large = view === "profile" || view === "activity";
  const back = () => changeView("profile");
  const connected = !!profile?.enabled && online;
  const StatusIcon = connected ? statusIcons[action] : ZapIcon;
  const content = (
    <div data-companion-panel="">
      <div
        data-companion-identity={large || undefined}
        className={large ? "" : "mb-5 flex flex-col items-center gap-1 pt-2"}
      >
        {show && large && (
          <div data-companion-face="">
            <button
              type="button"
              aria-label={gt`Portraits and layout`}
              onClick={() => changeView("appearance")}
            >
              <Face name={profile?.name ?? ""} action={action} size={180} animate full />
            </button>
            <button
              type="button"
              data-companion-pencil=""
              aria-label={gt`Portraits and layout`}
              onClick={() => changeView("appearance")}
            >
              <PencilIcon className="size-4" />
            </button>
          </div>
        )}
        <Title
          className={
            large
              ? "max-w-full text-center text-2xl font-medium wrap-anywhere"
              : "max-w-full text-center text-lg font-medium wrap-anywhere"
          }
        >
          {profile?.name || <T>Companion</T>}
        </Title>
        {profile && (
          <div
            key={action}
            data-companion-switch=""
            className="flex items-center gap-1.5 text-sm text-muted-foreground"
          >
            <StatusIcon
              className={
                connected && action === "idle"
                  ? "size-4 rounded-full bg-success p-0.5 text-background"
                  : "size-4 text-muted-foreground"
              }
              fill={StatusIcon === ZapIcon ? "currentColor" : "none"}
            />
            {!profile.enabled ? (
              <T>Off</T>
            ) : !online ? (
              <T>Disconnected</T>
            ) : action === "idle" ? (
              <T>Connected</T>
            ) : (
              m(actions[action])
            )}
          </div>
        )}
      </div>
      {profile && (
        <div
          data-companion-nav=""
          style={{ "--active": active, "--count": tabs.length } as CSSProperties}
        >
          {tabs.map(({ view: target, title, Icon }, index) => (
            <SharedTooltipTrigger
              key={target}
              label={title}
              render={
                <button
                  type="button"
                  aria-label={title}
                  aria-pressed={active === index}
                  onClick={() => changeView(target)}
                >
                  <Icon className="size-[1.13rem]" strokeWidth={1.65} />
                </button>
              }
            />
          ))}
        </div>
      )}
      <div data-companion-switch="" key={view}>
        {view === "edit" && canWrite ? (
          <ProfileEditor
            profile={profile}
            environmentId={environmentId}
            done={() => changeView(profile ? "profile" : null)}
          />
        ) : view === "activity" && conversation ? (
          <Activity environmentId={environmentId} conversation={conversation} items={items} />
        ) : view === "journal" && canWrite && manage ? (
          <Journal
            environmentId={environmentId}
            conversation={conversation}
            address={profile?.address ?? ""}
            back={back}
          />
        ) : view === "appearance" ? (
          <AppearanceEditor back={back} />
        ) : (
          <div className="grid gap-5">
            {profile && (
              <section className="grid min-w-0 gap-3 rounded-3xl bg-muted/65 p-5">
                {profile.address && (
                  <p className="text-sm text-muted-foreground">
                    <T>Preferred address</T> · {profile.address}
                  </p>
                )}
                {(
                  [
                    [gt`Personality`, profile.personality],
                    [gt`Speaking style`, profile.style],
                  ] as const
                ).map(
                  ([label, text]) =>
                    text && (
                      <div key={label} className="grid min-w-0 gap-1">
                        <div className="text-xs text-muted-foreground">{label}</div>
                        <p className="line-clamp-3 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
                          {text}
                        </p>
                      </div>
                    ),
                )}
                {canWrite && (
                  <button
                    type="button"
                    className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground/5 py-2 text-sm hover:bg-foreground/10"
                    onClick={() => changeView("edit")}
                  >
                    <PencilIcon className="size-3.5" />
                    <T>Edit profile</T>
                  </button>
                )}
              </section>
            )}
            {canWrite && !profile && (
              <Button onClick={() => changeView("edit")}>
                <T>Create profile</T>
              </Button>
            )}
            {profile && canWrite && manage && (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  data-companion-card=""
                  data-view="appearance"
                  onClick={() => changeView("appearance")}
                >
                  <span className="font-semibold">
                    <T>Portraits and layout</T>
                  </span>
                  <ImagesIcon className="size-5 self-end opacity-75" />
                </button>
                <button
                  type="button"
                  data-companion-card=""
                  data-view="journal"
                  onClick={() => changeView("journal")}
                >
                  <span className="font-semibold">
                    <T>Memories and diary</T>
                  </span>
                  <HeartIcon className="size-5 self-end opacity-70" fill="currentColor" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
  if (docked)
    return (
      <aside data-companion-dock="" aria-label={gt`Companion`}>
        <div className="absolute end-3 top-[var(--workspace-topbar-height,2.6rem)] z-10">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={gt`Close`}
            onClick={() => changeView(null)}
          >
            <XIcon />
          </Button>
        </div>
        {content}
      </aside>
    );
  return inSettings ? (
    <DialogPopup>{content}</DialogPopup>
  ) : (
    <SheetPopup variant="inset">{content}</SheetPopup>
  );
}

export function CompanionScope({
  environmentId,
  profile,
  action: activity,
  completedAt,
  threadId,
  conversation,
  items,
  allowDock,
  children,
}: {
  environmentId: EnvironmentId;
  profile: CompanionProfile | null;
  action: Action;
  completedAt: string | null;
  threadId: string;
  conversation: Conversation;
  items: ActivityRows;
  allowDock: boolean;
  children: ReactNode;
}) {
  const [view, setView] = useState<View | null>(null);
  const gt = useGT();
  const wide = useMediaQuery("(min-width: 1160px)");
  const dockOnWideScreen = usePortraits((state) => state.display.docked);
  const visible = !!profile?.enabled;
  const docked = visible && view !== null && wide && allowDock && dockOnWideScreen;
  const action = usePortraitAction(activity, completedAt, threadId, !!visible);
  const manage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const write = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const reminder = useReminder(environmentId, threadId, !!profile?.enabled && manage && write);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Load this device's IndexedDB artwork when first displayed.
  useEffect(() => {
    if (visible)
      void loadPortraits().catch(() =>
        toastManager.add({ type: "error", title: gt`Could not load portraits` }),
      );
  }, [visible, gt]);
  const panel =
    visible && view ? (
      <ProfilePanel
        key={JSON.stringify([environmentId, threadId])}
        conversation={conversation}
        environmentId={environmentId}
        profile={profile}
        action={action}
        view={view}
        items={items}
        docked={docked}
        changeView={setView}
      />
    ) : null;
  return (
    <CompanionContext value={profile?.enabled ? { profile, open: setView } : null}>
      <div className={docked ? "flex min-h-0 min-w-0 flex-1 overflow-hidden" : "contents"}>
        <ReminderContext value={!!reminder}>
          <DetailsOpenContext value={panel !== null}>
            <ActionContext value={action}>{children}</ActionContext>
          </DetailsOpenContext>
        </ReminderContext>
        {docked
          ? panel
          : panel && (
              <Sheet
                open
                onOpenChange={(value) => {
                  if (!value) setView(null);
                }}
              >
                {panel}
              </Sheet>
            )}
      </div>
    </CompanionContext>
  );
}

export function CompanionEntry({ environmentId }: { environmentId: EnvironmentId }) {
  const profile = useEnvironmentSettings(environmentId, (settings) => settings.companion);
  const [view, setView] = useState<View | null>(null);
  const gt = useGT();
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={gt`Companion`}
        onClick={() => {
          void loadPortraits().catch(() =>
            toastManager.add({ type: "error", title: gt`Could not load portraits` }),
          );
          setView(profile ? "profile" : "edit");
        }}
      >
        {profile?.name || <T>Create profile</T>}
      </Button>
      {view && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setView(null);
          }}
        >
          <ProfilePanel
            key={environmentId}
            environmentId={environmentId}
            profile={profile}
            action="idle"
            inSettings
            view={view}
            changeView={setView}
          />
        </Dialog>
      )}
    </>
  );
}

export function CompanionAuthor() {
  const context = use(CompanionContext);
  const show = usePortraits((state) => state.display.avatar);
  if (!context || !show) return <h3 className="sr-only select-none">NagiCode</h3>;
  return (
    <h3 className="mb-2">
      <button
        type="button"
        className="inline-flex max-w-full cursor-pointer items-center gap-2 text-sm font-semibold hover:underline"
        onClick={() => context.open("profile")}
      >
        <Face action="idle" name={context.profile.name} size={26} />
        <span className="truncate">{context.profile.name}</span>
      </button>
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
const GUTTER_LABEL_ALLOWANCE = 44;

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
  if (size <= 180) return 64;
  if (size >= 300) return 96;
  return 80;
}

type GutterPlacement =
  | { kind: "gutter"; slotLeft: number; slotWidth: number; figureHeight: number }
  | { kind: "narrow" }
  | { kind: "none" };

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
  if (usableWidth < GUTTER_MIN_FIGURE_WIDTH) {
    return hasInlineDetailsCard ? { kind: "none" } : { kind: "narrow" };
  }

  const topCeiling = hasInlineDetailsCard
    ? detailsCardOccupiedBottom + GUTTER_TOP_CLEARANCE
    : GUTTER_TOP_CLEARANCE;
  const availableHeight = container.height - GUTTER_BOTTOM_INSET - topCeiling;
  const maxFigureHeight = availableHeight - GUTTER_LABEL_ALLOWANCE;
  if (maxFigureHeight < GUTTER_MIN_FIGURE_HEIGHT) return { kind: "none" };

  const desiredHeight = Math.min(desiredSize, maxFigureHeight);
  const desiredWidth = Math.round(desiredHeight * FIGURE_ASPECT_RATIO);
  const figureWidth = Math.min(desiredWidth, usableWidth);
  const figureHeight = Math.round(figureWidth / FIGURE_ASPECT_RATIO);
  if (figureHeight < GUTTER_MIN_FIGURE_HEIGHT) return { kind: "none" };

  const slotWidth = hasInlineDetailsCard
    ? usableWidth
    : Math.min(usableWidth, Math.max(figureWidth, 148));
  const laneBand = hasInlineDetailsCard ? usableWidth : Math.min(usableWidth, 260);
  const slotLeft = Math.round(zoneLeft + Math.max(0, (laneBand - slotWidth) / 2));
  const slotHeight = figureHeight + GUTTER_LABEL_ALLOWANCE;
  const slotTop = container.height - GUTTER_BOTTOM_INSET - slotHeight;

  const previewFrame = layout.frame;
  if (
    previewFrame &&
    previewFrame.x < slotLeft + slotWidth &&
    previewFrame.x + previewFrame.width > slotLeft &&
    previewFrame.y < slotTop + slotHeight &&
    previewFrame.y + previewFrame.height > slotTop
  ) {
    return { kind: "none" };
  }

  return { kind: "gutter", slotLeft, slotWidth, figureHeight };
}

export function CompanionDraftHero() {
  const context = use(CompanionContext);
  const reminder = use(ReminderContext);
  const detailsOpen = use(DetailsOpenContext);
  const activity = use(ActionContext);
  const display = usePortraits((state) => state.display);
  const m = useMessages();
  if (!context || !display.floating || detailsOpen) return null;
  const { profile, open } = context;
  const { action, showReminder } = resolveDisplayedAction(activity, reminder);
  const StatusIcon = statusIcons[action];
  return (
    <div
      data-companion-hero=""
      className="chat-composer-lane pointer-events-none flex w-full flex-col items-center justify-end"
    >
      <button
        type="button"
        aria-label={profile.name}
        className="pointer-events-auto flex min-h-0 max-w-full cursor-pointer flex-col items-center justify-end rounded-2xl text-foreground focus-visible:outline-2 focus-visible:outline-ring [-webkit-app-region:no-drag]"
        onClick={() => open("activity")}
      >
        <Face name={profile.name} action={action} animate frameless />
        {(showReminder || action !== "idle") && (
          <span
            data-companion-switch=""
            key={action}
            className="mt-1 flex max-w-full shrink-0 items-center gap-1 rounded-full bg-background/85 px-2.5 py-0.5 text-xs leading-4 text-muted-foreground backdrop-blur-sm"
          >
            <StatusIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              {showReminder ? <T>Time to stretch and rest your eyes.</T> : m(actions[action])}
            </span>
          </span>
        )}
      </button>
    </div>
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
  const reminder = use(ReminderContext);
  const detailsOpen = use(DetailsOpenContext);
  const activity = use(ActionContext);
  const display = usePortraits((state) => state.display);
  const m = useMessages();
  const canvas = useChatCanvas();
  if (!context || !display.floating || detailsOpen) return null;

  const { profile, open } = context;
  const { action, showReminder } = resolveDisplayedAction(activity, reminder);
  const StatusIcon = statusIcons[action];
  const wheelTarget = (node: HTMLButtonElement | null) => {
    if (!node) return;
    const forward = (event: WheelEvent) => {
      const timeline = listRef.current?.getScrollableNode();
      if (timeline) forwardWheelToTimeline(event, timeline);
    };
    node.addEventListener("wheel", forward, { passive: false });
    return () => node.removeEventListener("wheel", forward);
  };

  const placement =
    rightPanelOpen || !canvas
      ? rightPanelOpen
        ? ({ kind: "narrow" } as const)
        : ({ kind: "none" } as const)
      : resolveGutterPlacement(canvas, display.size);

  if (placement.kind === "none") return null;

  if (placement.kind === "narrow") {
    const medallionSize = resolveMedallionSize(display.size);
    return (
      <div
        data-companion-float=""
        data-size={medallionSize}
        className="pointer-events-none absolute start-(--chat-lane-inset-start) end-(--chat-lane-inset-end) top-2 z-10 flex justify-center"
      >
        <button
          ref={wheelTarget}
          type="button"
          className="pointer-events-auto flex max-w-[min(16rem,85%)] cursor-pointer flex-col items-center rounded-3xl text-foreground -outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring [-webkit-app-region:no-drag]"
          onClick={() => open("activity")}
        >
          <span
            data-companion-medallion=""
            className="relative z-1 block rounded-full bg-background"
          >
            <Face name={profile.name} action={action} size={medallionSize} animate full />
          </span>
          <span
            data-companion-label=""
            className="-mt-1.5 flex max-w-full flex-col items-center rounded-3xl bg-background px-3 pt-2 pb-1.5"
          >
            <span className="max-w-full truncate text-sm leading-5 font-medium">
              {profile.name}
            </span>
            {(showReminder || action !== "idle") && (
              <span
                data-companion-switch=""
                key={action}
                className="flex max-w-full items-center gap-1 text-xs leading-4 text-muted-foreground"
              >
                <StatusIcon className="size-3.5 shrink-0" />
                <span className="truncate">
                  {showReminder ? <T>Time to stretch and rest your eyes.</T> : m(actions[action])}
                </span>
              </span>
            )}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-companion-gutter=""
      style={{ left: placement.slotLeft, width: placement.slotWidth }}
      className="pointer-events-none absolute bottom-6 z-10 flex justify-center"
    >
      <button
        ref={wheelTarget}
        type="button"
        className="pointer-events-auto flex max-w-full cursor-pointer flex-col items-center rounded-2xl text-foreground focus-visible:outline-2 focus-visible:outline-ring [-webkit-app-region:no-drag]"
        onClick={() => open("activity")}
      >
        <Face name={profile.name} action={action} size={placement.figureHeight} animate frameless />
        <span className="mt-1 flex max-w-full flex-col items-center px-1.5 text-center">
          <span className="max-w-full truncate text-xs leading-4 font-medium text-foreground/85">
            {profile.name}
          </span>
          {(showReminder || action !== "idle") && (
            <span
              data-companion-switch=""
              key={action}
              className="mt-0.5 flex max-w-full items-center gap-1 text-2xs leading-4 text-muted-foreground"
            >
              <StatusIcon className="size-3 shrink-0" />
              <span className="truncate">
                {showReminder ? <T>Time to stretch and rest your eyes.</T> : m(actions[action])}
              </span>
            </span>
          )}
        </span>
      </button>
    </div>
  );
}
