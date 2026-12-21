import {
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  type CompanionProfile,
  type EnvironmentId,
} from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { PencilIcon, Settings2Icon, XIcon } from "lucide-react";
import { createContext, use, useEffect, useState, type ReactNode } from "react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { usePrimaryEnvironment } from "~/state/environments";
import { useEnvironmentScope } from "~/state/session";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Switch } from "../ui/switch";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { toastManager } from "../ui/toast";
import { actions, loadPortraits, usePortraits, type Action } from "./portraits";
import { AppearanceEditor } from "./AppearanceEditor";
import { Face } from "./Face";
import { Studio } from "./Studio";
import { Journal, useReminder, type Conversation } from "./Journal";

type View = "profile" | "edit" | "appearance" | "studio" | "journal";

const CompanionContext = createContext<{
  profile: CompanionProfile;
  open: (view: View) => void;
} | null>(null);
const ActionContext = createContext<Action>("idle");
const ReminderContext = createContext(false);

function usePortraitAction(
  action: Action,
  completedAt: string | null,
  threadId: string,
  enabled: boolean,
) {
  const [rest, setRest] = useState<{ threadId: string; action: Action }>();
  const resting = action === "idle" || action === "success" || action === "failed";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Short reactions and inactivity timers belong only to the visible conversation.
  useEffect(() => {
    if (!enabled || !resting) return;
    const remaining = completedAt
      ? Math.min(8_000, Date.parse(completedAt) + 8_000 - Date.now())
      : 0;
    const schedule = (next: Action, delay: number) =>
      window.setTimeout(() => setRest({ threadId, action: next }), delay);
    const timers = [
      schedule(remaining > 0 ? action : "idle", 0),
      schedule("idle", Math.max(0, remaining)),
      schedule("sleepy", 5 * 60_000),
      schedule("sleeping", 15 * 60_000),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [action, enabled, threadId, completedAt, resting]);
  return resting ? (rest?.threadId === threadId ? rest.action : "idle") : action;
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
  const [draft, setDraft] = useState<CompanionProfile>(
    profile ?? {
      name: "",
      address: "",
      personality: "",
      style: "",
      background: "",
      instructions: "",
      enabled: true,
    },
  );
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
      <div className="flex justify-end gap-2">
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
}: {
  environmentId: EnvironmentId;
  profile: CompanionProfile | null;
  action: Action;
  view: View;
  changeView: (view: View | null) => void;
  inSettings?: boolean;
  conversation?: Conversation;
}) {
  const m = useMessages();
  const canWrite = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const manageProviders = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const show = usePortraits((state) => state.display.panel);
  const Title = inSettings ? DialogTitle : SheetTitle;
  const content = (
    <div key={view} className="min-h-0 overflow-y-auto p-6">
      <div className="mb-6 flex flex-col items-center gap-2">
        {show && view === "profile" && (
          <Face name={profile?.name ?? ""} action={action} size={116} animate />
        )}
        <Title>{profile?.name || <T>Companion</T>}</Title>
        {profile && (
          <span className="text-sm text-muted-foreground">
            {profile.enabled ? m(actions[action]) : <T>Off</T>}
          </span>
        )}
      </div>
      {view === "edit" && canWrite ? (
        <ProfileEditor
          profile={profile}
          environmentId={environmentId}
          done={() => changeView("profile")}
        />
      ) : view === "journal" && canWrite && manageProviders ? (
        <Journal
          environmentId={environmentId}
          conversation={conversation}
          back={() => changeView("profile")}
        />
      ) : view === "studio" && canWrite && manageProviders ? (
        <Studio environmentId={environmentId} back={() => changeView("profile")} />
      ) : view === "appearance" ? (
        <AppearanceEditor back={() => changeView("profile")} />
      ) : (
        <div className="grid gap-3">
          {profile && canWrite && manageProviders && (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => changeView("edit")}
                className="cursor-pointer rounded-2xl bg-linear-to-br from-error/25 to-error/10 px-4 py-5 text-start text-base font-semibold text-foreground shadow-sm hover:brightness-95"
              >
                <T>Profile</T>
              </button>
              <button
                type="button"
                onClick={() => changeView("journal")}
                className="cursor-pointer rounded-2xl bg-linear-to-br from-info/30 to-info/10 px-4 py-5 text-start text-base font-semibold text-foreground shadow-sm hover:brightness-95"
              >
                <T>Memories and diary</T>
              </button>
            </div>
          )}
          {profile && (
            <div className="space-y-3 rounded-2xl bg-muted/60 p-4">
              {profile.address && (
                <p className="text-sm text-muted-foreground">
                  <T>Preferred address</T> · {profile.address}
                </p>
              )}
              {(["personality", "style", "background", "instructions"] as const)
                .filter((key) => profile[key])
                .map((key) => (
                  <p
                    key={key}
                    className="whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed"
                  >
                    {profile[key]}
                  </p>
                ))}
              {canWrite && !manageProviders && (
                <Button size="sm" variant="outline" onClick={() => changeView("edit")}>
                  <PencilIcon />
                  <T>Edit profile</T>
                </Button>
              )}
            </div>
          )}
          {!profile && canWrite && (
            <Button onClick={() => changeView("edit")}>
              <T>Create profile</T>
            </Button>
          )}
          <Button variant="secondary" onClick={() => changeView("appearance")}>
            <Settings2Icon />
            <T>Portraits and layout</T>
          </Button>
          {canWrite && manageProviders && (
            <Button variant="outline" onClick={() => changeView("studio")}>
              <T>Generate artwork and manage models</T>
            </Button>
          )}
        </div>
      )}
    </div>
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
  children,
}: {
  environmentId: EnvironmentId;
  profile: CompanionProfile | null;
  action: Action;
  completedAt: string | null;
  threadId: string;
  conversation: Conversation;
  children: ReactNode;
}) {
  const [view, setView] = useState<View | null>(null);
  const gt = useGT();
  const visible = profile?.enabled || view !== null;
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
  return (
    <CompanionContext value={profile?.enabled ? { profile, open: setView } : null}>
      <ReminderContext value={!!reminder}>
        <ActionContext value={action}>{children}</ActionContext>
      </ReminderContext>
      {view && (
        <Sheet
          open
          onOpenChange={(open) => {
            if (!open) setView(null);
          }}
        >
          <ProfilePanel
            key={JSON.stringify([environmentId, threadId])}
            conversation={conversation}
            environmentId={environmentId}
            profile={profile}
            action={action}
            view={view}
            changeView={setView}
          />
        </Sheet>
      )}
    </CompanionContext>
  );
}

export function CompanionEntry({
  environmentId,
  sidebar = false,
}: {
  environmentId: EnvironmentId;
  sidebar?: boolean;
}) {
  const profile = useEnvironmentSettings(environmentId, (settings) => settings.companion);
  const sidebarEnabled = usePortraits((store) => store.display.sidebar);
  const Overlay = sidebar ? Sheet : Dialog;
  const [view, setView] = useState<View | null>(null);
  const gt = useGT();
  if (sidebar && (!sidebarEnabled || !profile?.enabled)) return null;
  return (
    <>
      <Button
        variant={sidebar ? "ghost" : "outline"}
        size={sidebar ? "icon-sm" : "sm"}
        aria-label={gt`Companion`}
        onClick={() => {
          void loadPortraits().catch(() =>
            toastManager.add({ type: "error", title: gt`Could not load portraits` }),
          );
          setView(profile ? "profile" : "edit");
        }}
      >
        {sidebar && profile ? (
          <Face action="idle" name={profile.name} size={24} />
        ) : (
          profile?.name || <T>Create profile</T>
        )}
      </Button>
      {view && (
        <Overlay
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
            inSettings={!sidebar}
            view={view}
            changeView={setView}
          />
        </Overlay>
      )}
    </>
  );
}

export function CompanionSidebar() {
  const environment = usePrimaryEnvironment();
  return environment ? (
    <div className="empty:hidden [-webkit-app-region:no-drag]">
      <CompanionEntry environmentId={environment.environmentId} sidebar />
    </div>
  ) : null;
}

export function CompanionAuthor() {
  const context = use(CompanionContext);
  const show = usePortraits((state) => state.display.avatar);
  if (!context || !show) return <h3 className="sr-only select-none">T3 Code</h3>;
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

export function CompanionPortrait() {
  const context = use(CompanionContext);
  const reminder = use(ReminderContext);
  const activity = use(ActionContext);
  const showReminder = reminder && ["idle", "sleeping", "sleepy"].includes(activity);
  const action = showReminder ? "happy" : activity;
  const display = usePortraits((state) => state.display);
  const m = useMessages();
  const gt = useGT();
  const [collapsed, setCollapsed] = useState(false);
  if (!context || !display.composer) return null;
  const { profile, open } = context;
  return (
    <div
      className={`group/portrait flex items-center gap-1 pb-1.5 ${display.left ? "justify-start" : "justify-end"}`}
    >
      <button
        type="button"
        className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full bg-background/90 text-xs focus-visible:outline-ring"
        onClick={() => (collapsed ? setCollapsed(false) : open("profile"))}
        aria-label={`${profile.name} · ${m(actions[action])}`}
      >
        {!collapsed && (
          <span className="ps-3 text-muted-foreground">
            {showReminder ? <T>Time to stretch and rest your eyes.</T> : m(actions[action])}
          </span>
        )}
        <Face
          name={profile.name}
          action={action}
          size={collapsed ? 28 : display.size}
          animate={!collapsed}
          full={!collapsed}
        />
      </button>
      {!collapsed && (
        <div className="opacity-0 group-hover/portrait:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Collapse portrait`}
            onClick={() => setCollapsed(true)}
          >
            <XIcon />
          </Button>
        </div>
      )}
    </div>
  );
}
