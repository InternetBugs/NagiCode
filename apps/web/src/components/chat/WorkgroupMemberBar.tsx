import {
  BUILTIN_WORKGROUP_ROLES,
  companionRoster,
  type AgentTeamMember,
  type AgentTeamRole,
  type AgentTeamTask,
  type EnvironmentId,
  type ModelSelection,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  AtSignIcon,
  BotIcon,
  CheckIcon,
  Code2Icon,
  ExternalLinkIcon,
  FlaskConicalIcon,
  PaletteIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UsersRoundIcon,
} from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { getAppModelOptionsForInstance } from "~/modelSelection";
import type { ProviderInstanceEntry } from "~/providerInstances";
import { CompanionAvatar } from "../companion/CompanionAvatar";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ProviderModelPicker } from "./ProviderModelPicker";
import type { ChatAgentTeam } from "./useChatAgentTeam";

const ROLE_LABELS: Record<AgentTeamRole, string> = {
  implementation: msg("Implementation"),
  research: msg("Research"),
  review: msg("Review"),
  design: msg("Design"),
  test: msg("Testing"),
  general: msg("General"),
};

const QUICK_TEMPLATES: readonly {
  readonly id: string;
  readonly label: string;
  readonly memberIds: readonly string[];
}[] = [
  {
    id: "starter:build-review",
    label: msg("Build + Review"),
    memberIds: ["role:frontend", "role:reviewer"],
  },
  {
    id: "starter:fullstack",
    label: msg("Full-stack Pair"),
    memberIds: ["role:frontend", "role:backend", "role:tester"],
  },
];

function RoleIcon(props: { role: AgentTeamRole; className?: string }) {
  switch (props.role) {
    case "implementation":
      return <Code2Icon aria-hidden className={props.className} />;
    case "research":
      return <SearchIcon aria-hidden className={props.className} />;
    case "review":
      return <ShieldCheckIcon aria-hidden className={props.className} />;
    case "test":
      return <FlaskConicalIcon aria-hidden className={props.className} />;
    case "design":
      return <PaletteIcon aria-hidden className={props.className} />;
    case "general":
      return <BotIcon aria-hidden className={props.className} />;
  }
}

export function WorkgroupMemberAvatar(props: {
  environmentId: EnvironmentId;
  member: AgentTeamMember;
  status?: "idle" | "working" | "waiting" | "done" | "conflict";
  size?: number;
}) {
  const size = props.size ?? 22;
  const dotClass =
    props.status === "working"
      ? "bg-success"
      : props.status === "waiting" || props.status === "conflict"
        ? "bg-warning"
        : props.status === "done"
          ? "bg-primary"
          : null;

  return (
    <span className="relative inline-flex shrink-0 items-center justify-center">
      {props.member.companionId ? (
        <CompanionAvatar
          environmentId={props.environmentId}
          companionId={props.member.companionId}
          name={props.member.name}
          size={size}
          action={
            props.status === "working"
              ? "coding"
              : props.status === "waiting"
                ? "waiting"
                : props.status === "done"
                  ? "success"
                  : "idle"
          }
        />
      ) : (
        <span
          className="inline-flex items-center justify-center rounded-full border border-border/70 bg-muted text-foreground"
          style={{ width: size, height: size }}
        >
          <RoleIcon role={props.member.role} className="size-3" />
        </span>
      )}
      {dotClass ? (
        <span
          aria-hidden
          className={cn(
            "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-background",
            dotClass,
          )}
        />
      ) : null}
    </span>
  );
}

function memberStatusOf(
  member: AgentTeamMember,
  tasks: readonly AgentTeamTask[],
): {
  readonly status: "idle" | "working" | "waiting" | "done" | "conflict";
  readonly activeTask: AgentTeamTask | undefined;
} {
  const own = tasks.filter(
    (task) =>
      task.memberId === member.id ||
      (member.companionId && task.companionId === member.companionId),
  );
  const working = own.find((task) => task.status === "working" || task.status === "starting");
  if (working) return { status: "working", activeTask: working };
  const waiting = own.find((task) => task.status === "waiting" || task.status === "blocked");
  if (waiting) {
    return {
      status: waiting.status === "blocked" ? "conflict" : "waiting",
      activeTask: waiting,
    };
  }
  const finished = own.findLast((task) => task.status === "merged" || task.status === "completed");
  if (finished) return { status: "done", activeTask: finished };
  return { status: "idle", activeTask: own.at(-1) };
}

function MemberConfigPopover(props: {
  environmentId: EnvironmentId;
  member: AgentTeamMember;
  status: "idle" | "working" | "waiting" | "done" | "conflict";
  activeTask: AgentTeamTask | undefined;
  team: ChatAgentTeam;
  providers: readonly ProviderInstanceEntry[];
  settings: Parameters<typeof getAppModelOptionsForInstance>[0];
  defaultModel: ModelSelection;
  onMention: (member: AgentTeamMember) => void;
  onInspectTask: (childThreadId: ThreadId) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { member, team } = props;
  const [open, setOpen] = useState(false);
  const [specialty, setSpecialty] = useState(member.specialty ?? "");
  const selectedModel = member.model ?? props.defaultModel;

  const saveSpecialty = () => {
    const trimmed = specialty.trim();
    if (trimmed === (member.specialty ?? "")) return;
    team.updateMember({
      ...member,
      ...(trimmed ? { specialty: trimmed } : {}),
    });
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) saveSpecialty();
        else setSpecialty(member.specialty ?? "");
        setOpen(next);
      }}
    >
      <SharedTooltipTrigger
        label={
          props.activeTask
            ? `${member.name} · ${props.activeTask.title}`
            : `${member.name} (${m(ROLE_LABELS[member.role])})`
        }
        render={
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={gt`Configure ${{ name: member.name }}`}
                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border/60 bg-background/80 px-1.5 pr-2 text-xs text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            }
          />
        }
      >
        <WorkgroupMemberAvatar
          environmentId={props.environmentId}
          member={member}
          status={props.status}
          size={18}
        />
        <span className="max-w-20 truncate font-medium">{member.name}</span>
      </SharedTooltipTrigger>

      <PopoverPopup side="bottom" align="end" width="md" sideOffset={6}>
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <WorkgroupMemberAvatar
                environmentId={props.environmentId}
                member={member}
                status={props.status}
                size={24}
              />
              <div className="min-w-0">
                <PopoverTitle>{member.name}</PopoverTitle>
                <p className="truncate text-muted-foreground">{m(ROLE_LABELS[member.role])}</p>
              </div>
            </div>
            <Badge
              size="sm"
              variant={
                props.status === "working"
                  ? "success"
                  : props.status === "conflict"
                    ? "warning"
                    : "outline"
              }
            >
              {props.status === "working"
                ? gt`Working`
                : props.status === "waiting"
                  ? gt`Waiting`
                  : props.status === "conflict"
                    ? gt`Needs attention`
                    : props.status === "done"
                      ? gt`Done`
                      : gt`Ready`}
            </Badge>
          </div>

          {props.activeTask ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/40 px-2.5 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">{props.activeTask.title}</p>
                {props.activeTask.progress ? (
                  <p className="line-clamp-2 text-muted-foreground">{props.activeTask.progress}</p>
                ) : null}
              </div>
              {props.activeTask.childThreadId ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    if (!props.activeTask?.childThreadId) return;
                    setOpen(false);
                    props.onInspectTask(props.activeTask.childThreadId);
                  }}
                >
                  <ExternalLinkIcon aria-hidden />
                  <T>Inspect</T>
                </Button>
              ) : null}
            </div>
          ) : null}

          {team.canEdit ? (
            <>
              <div className="grid gap-1.5">
                <span className="text-muted-foreground">
                  <T>Role</T>
                </span>
                <Select
                  value={member.role}
                  items={Object.entries(ROLE_LABELS).map(([value, label]) => ({
                    value,
                    label: m(label),
                  }))}
                  onValueChange={(value) => {
                    if (!value) return;
                    team.updateMember({ ...member, role: value as AgentTeamRole });
                  }}
                >
                  <SelectTrigger size="sm" aria-label={gt`Role`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {Object.entries(ROLE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {m(label)}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <span className="text-muted-foreground">
                  <T>Model</T>
                </span>
                <div className="flex items-center gap-2">
                  <ProviderModelPicker
                    environmentId={props.environmentId}
                    activeInstanceId={selectedModel.instanceId}
                    model={selectedModel.model}
                    lockedProvider={null}
                    instanceEntries={props.providers}
                    modelOptionsByInstance={
                      new Map(
                        props.providers.map((entry) => [
                          entry.instanceId,
                          getAppModelOptionsForInstance(props.settings, entry),
                        ]),
                      )
                    }
                    onInstanceModelChange={(instanceId, modelName) =>
                      team.updateMember({
                        ...member,
                        model: createModelSelection(instanceId, modelName),
                      })
                    }
                    size="xs"
                    disabled={team.busy}
                  />
                  {member.model ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={team.busy}
                      onClick={() => team.updateMember({ ...member, model: null })}
                    >
                      <T>Use default</T>
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-1.5">
                <span className="text-muted-foreground">
                  <T>Focus / Specialty</T>
                </span>
                <Input
                  size="sm"
                  value={specialty}
                  placeholder={gt`e.g. Auth flow, UI polish, unit tests`}
                  maxLength={240}
                  onChange={(event) => setSpecialty(event.target.value)}
                  onBlur={saveSpecialty}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      saveSpecialty();
                    }
                  }}
                />
              </div>
            </>
          ) : null}

          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                setOpen(false);
                props.onMention(member);
              }}
            >
              <AtSignIcon aria-hidden />
              {gt`Mention @${{ name: member.name }}`}
            </Button>
            {team.canEdit ? (
              <Button
                size="xs"
                variant="ghost"
                disabled={team.busy}
                onClick={() => {
                  setOpen(false);
                  team.removeMember(member.id);
                }}
              >
                <Trash2Icon aria-hidden />
                <T>Remove</T>
              </Button>
            ) : null}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function WorkgroupMemberBar(props: {
  thread: ScopedThreadRef;
  team: ChatAgentTeam;
  leadCompanionId: string | null;
  providers: readonly ProviderInstanceEntry[];
  settings: Parameters<typeof getAppModelOptionsForInstance>[0] &
    Parameters<typeof companionRoster>[0];
  defaultModel: ModelSelection;
  onMentionMember: (member: AgentTeamMember) => void;
  onInspectTask: (childThreadId: ThreadId) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { team, thread, settings } = props;
  const [addOpen, setAddOpen] = useState(false);

  if (!team.canEdit && team.members.length === 0) return null;

  const tasks = team.state?.tasks ?? [];
  const roster = settings.companion?.enabled ? companionRoster(settings) : new Map();
  const availableCompanions = [...roster.entries()].filter(([id]) => id !== props.leadCompanionId);
  const savedPresets = team.state?.settings.presets ?? [];

  const isMemberAdded = (id: string) =>
    team.members.some((member) => member.id === id || member.companionId === id);

  const toggleCompanion = (id: string, name: string, background: string) => {
    if (isMemberAdded(id)) {
      team.removeMember(id);
    } else {
      team.addMember({
        id,
        kind: "companion",
        name,
        role: "implementation",
        ...(background ? { specialty: background.slice(0, 120) } : {}),
        model: null,
        companionId: id,
      });
    }
  };

  const toggleRole = (roleMember: AgentTeamMember) => {
    if (isMemberAdded(roleMember.id)) {
      team.removeMember(roleMember.id);
    } else {
      team.addMember(roleMember);
    }
  };

  return (
    <div
      data-workgroup-member-bar
      className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]"
    >
      {team.members.map((member) => {
        const info = memberStatusOf(member, tasks);
        return (
          <MemberConfigPopover
            key={member.id}
            environmentId={thread.environmentId}
            member={member}
            status={info.status}
            activeTask={info.activeTask}
            team={team}
            providers={props.providers}
            settings={settings}
            defaultModel={props.defaultModel}
            onMention={props.onMentionMember}
            onInspectTask={props.onInspectTask}
          />
        );
      })}

      {team.canEdit ? (
        <Popover open={addOpen} onOpenChange={setAddOpen}>
          <SharedTooltipTrigger
            label={team.members.length > 0 ? gt`Add member or apply template` : gt`Start workgroup`}
            render={
              <PopoverTrigger
                render={
                  <Button
                    size={team.members.length > 0 ? "icon-xs" : "xs"}
                    variant={team.members.length > 0 ? "outline" : "ghost"}
                    aria-label={
                      team.members.length > 0
                        ? gt`Add member to workgroup`
                        : gt`Add members to start a workgroup`
                    }
                  />
                }
              />
            }
          >
            {team.members.length > 0 ? (
              <PlusIcon aria-hidden />
            ) : (
              <>
                <UsersRoundIcon aria-hidden />
                <span className="hidden sm:inline">
                  <T>Workgroup</T>
                </span>
              </>
            )}
          </SharedTooltipTrigger>

          <PopoverPopup side="bottom" align="end" width="md" sideOffset={6}>
            <div className="flex max-h-96 flex-col gap-3 overflow-y-auto text-xs">
              <div className="flex items-center justify-between gap-2">
                <PopoverTitle>
                  <T>Workgroup members</T>
                </PopoverTitle>
                {team.members.length > 0 ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={team.busy}
                    onClick={() => {
                      setAddOpen(false);
                      team.clearMembers();
                    }}
                  >
                    <T>Return to 1-on-1</T>
                  </Button>
                ) : null}
              </div>

              {availableCompanions.length > 0 ? (
                <div className="flex flex-col gap-1">
                  <span className="font-medium text-muted-foreground">
                    <T>Companions</T>
                  </span>
                  <div className="grid gap-1">
                    {availableCompanions.map(([id, profile]) => {
                      const added = isMemberAdded(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={team.busy}
                          onClick={() => toggleCompanion(id, profile.name, profile.background)}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/70 disabled:opacity-50"
                        >
                          <CompanionAvatar
                            environmentId={thread.environmentId}
                            companionId={id}
                            name={profile.name}
                            size={22}
                          />
                          <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                            {profile.name}
                          </span>
                          {added ? (
                            <CheckIcon aria-hidden className="size-3.5 text-primary" />
                          ) : (
                            <PlusIcon aria-hidden className="size-3.5 text-muted-foreground" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-col gap-1">
                <span className="font-medium text-muted-foreground">
                  <T>Specialist roles</T>
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {BUILTIN_WORKGROUP_ROLES.map((roleMember) => {
                    const added = isMemberAdded(roleMember.id);
                    return (
                      <button
                        key={roleMember.id}
                        type="button"
                        disabled={team.busy}
                        onClick={() => toggleRole(roleMember)}
                        className={cn(
                          "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-colors disabled:opacity-50",
                          added
                            ? "border-primary/40 bg-primary/10 text-foreground"
                            : "border-border/60 bg-background/60 text-foreground hover:bg-muted/60",
                        )}
                      >
                        <RoleIcon
                          role={roleMember.role}
                          className="size-3.5 shrink-0 text-muted-foreground"
                        />
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {roleMember.name}
                        </span>
                        {added ? <CheckIcon aria-hidden className="size-3 text-primary" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1 border-t border-border/60 pt-2">
                <span className="font-medium text-muted-foreground">
                  <T>Quick templates</T>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {savedPresets.map((preset) => (
                    <Button
                      key={preset.name}
                      size="xs"
                      variant={team.state?.preset === preset.name ? "secondary" : "outline"}
                      disabled={team.busy}
                      onClick={() => {
                        setAddOpen(false);
                        team.applyPreset(preset.name);
                      }}
                    >
                      {preset.name}
                    </Button>
                  ))}
                  {QUICK_TEMPLATES.map((template) => {
                    const templateMembers = template.memberIds.flatMap((id) => {
                      const found = BUILTIN_WORKGROUP_ROLES.find((item) => item.id === id);
                      return found ? [found] : [];
                    });
                    return (
                      <Button
                        key={template.id}
                        size="xs"
                        variant="outline"
                        disabled={team.busy}
                        onClick={() => {
                          setAddOpen(false);
                          team.applyPreset(template.id, templateMembers);
                        }}
                      >
                        {m(template.label)}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </div>
          </PopoverPopup>
        </Popover>
      ) : null}
    </div>
  );
}
