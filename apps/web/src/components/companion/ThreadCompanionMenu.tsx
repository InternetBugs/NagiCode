import { useAtomValue } from "@effect/atom-react";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import {
  companionRoster,
  isActiveCompanionTask,
  threadCompanions,
  type CompanionTeamCommand,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { createContext, type ReactElement, type ReactNode, use, useState } from "react";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { serverEnvironment } from "~/state/server";
import { Button } from "../ui/button";
import {
  Popover,
  PopoverCreateHandle,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "../ui/popover";
import { toastManager } from "../ui/toast";
import { CompanionTask } from "./CompanionTask";
import { CompanionAvatar } from "./CompanionAvatar";
import { sendTeamCommand, useTeamAccess } from "./Team";

type ThreadProps = { environmentId: EnvironmentId; threadId: ThreadId };
type MemberAction = Extract<CompanionTeamCommand, { type: "members" }>["action"];

const MenuContext = createContext<ReturnType<typeof PopoverCreateHandle<ThreadProps>> | null>(null);

export function ThreadCompanionMenuProvider({ children }: { children: ReactNode }) {
  const [handle] = useState(() => PopoverCreateHandle<ThreadProps>());
  return (
    <MenuContext value={handle}>
      {children}
      <Popover handle={handle}>
        {({ payload }) => (payload ? <ThreadCompanionPopup {...payload} /> : null)}
      </Popover>
    </MenuContext>
  );
}

export function ThreadCompanionMenu({
  children,
  ...thread
}: ThreadProps & { children: ReactElement }) {
  const handle = use(MenuContext);
  if (handle) return <PopoverTrigger handle={handle} payload={thread} render={children} />;
  return (
    <Popover>
      <PopoverTrigger render={children} />
      <ThreadCompanionPopup {...thread} />
    </Popover>
  );
}

function ThreadCompanionPopup(thread: ThreadProps) {
  return (
    <PopoverPopup width="md" padding="compact">
      <ThreadCompanionOptions key={thread.environmentId + ":" + thread.threadId} {...thread} />
    </PopoverPopup>
  );
}

function ThreadCompanionOptions({ environmentId, threadId }: ThreadProps) {
  const gt = useGT();
  const canManage = useTeamAccess(environmentId);
  const settings = useEnvironmentSettings(environmentId);
  const result = useAtomValue(serverEnvironment.companionTeam(environmentId)(threadId));
  const [saving, setSaving] = useState(false);
  if (AsyncResult.isFailure(result)) return <p role="alert">{gt`Could not load companions`}</p>;
  const team = AsyncResult.getOrElse(result, () => null);
  if (!team) return <p role="status">{gt`Loading…`}</p>;
  const { leadId, invited, active } = threadCompanions(settings, team, threadId);
  const disabled = saving || !canManage;
  const change = async (action: MemberAction, companionId: string) => {
    if (disabled) return;
    setSaving(true);
    const saved = await settlePromise(() =>
      sendTeamCommand(environmentId, { type: "members", threadId, action, companionId }),
    );
    setSaving(false);
    if (saved._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: gt`Could not save changes. Refresh and try again.`,
      });
    } else if (action === "disable") {
      // Disabling can remove this row from the current companion filter.
      const notice = toastManager.add({
        type: "info",
        title: gt`Companion turned off for this thread`,
        actionProps: {
          children: gt`Undo`,
          onClick: () => {
            toastManager.close(notice);
            void change("lead", companionId);
          },
        },
      });
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <PopoverTitle>
          <T>Companions</T>
        </PopoverTitle>
        {leadId && (
          <Button
            variant="ghost-muted"
            size="compact"
            disabled={disabled}
            onClick={() => void change("disable", leadId)}
          >
            <T>Turn off for this thread</T>
          </Button>
        )}
      </div>
      {[...companionRoster(settings)].map(([id, { name }]) => {
        const isLead = leadId === id;
        const isInvited = invited.includes(id);
        const working = active.includes(id);
        const tasks = team.assignments.filter(
          (task) =>
            task.threadId === threadId && task.helper.id === id && isActiveCompanionTask(task),
        );
        return (
          <div key={id} className="flex flex-col gap-1 py-1">
            <div className="flex items-center gap-2">
              <CompanionAvatar
                environmentId={environmentId}
                companionId={id}
                name={name}
                size={24}
                action={working ? "coding" : "idle"}
              />
              <span className="min-w-0 flex-1 break-words text-sm">
                {tasks.length > 1 ? name + " · " + tasks.length : name}
              </span>
              {isLead ? (
                <span className="text-xs font-medium text-primary">
                  <T>Lead companion</T>
                </span>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="compact"
                    disabled={disabled}
                    onClick={() => void change("lead", id)}
                  >
                    {leadId ? <T>Make lead</T> : <T>Enable companion</T>}
                  </Button>
                  {(leadId || isInvited) && (
                    <Button
                      variant={isInvited ? "ghost-destructive" : "outline"}
                      size="compact"
                      disabled={disabled}
                      onClick={() => void change(isInvited ? "remove" : "invite", id)}
                    >
                      {isInvited ? (
                        working ? (
                          <T>Leave after task</T>
                        ) : (
                          <T>Remove</T>
                        )
                      ) : (
                        <T>Invite</T>
                      )}
                    </Button>
                  )}
                </>
              )}
            </div>
            {tasks.map((task) => (
              <div key={task.id} className="ps-8">
                <CompanionTask environmentId={environmentId} task={task} />
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
