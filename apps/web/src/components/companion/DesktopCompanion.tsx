import type { EnvironmentId, OrchestrationV2RunStatus } from "@t3tools/contracts";
import { msg, useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon, XIcon } from "lucide-react";
import { use, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { usePrimarySettings } from "~/hooks/useSettings";
import { OwnerWindowContext } from "~/lib/ownerWindow";
import { useEnvironment, usePrimaryEnvironmentId } from "~/state/environments";
import { mirrorDocumentStyles } from "~/threadPopoutStore";
import { Button } from "../ui/button";
import { Face } from "./Face";
import {
  actions,
  PortraitContext,
  usePortraitLibrary,
  usePortraits,
  type Action,
} from "./portraits";
import "./companion.css";

export function IdleDesktopCompanion() {
  const environmentId = usePrimaryEnvironmentId();
  const profile = usePrimarySettings((settings) => settings.companion);
  if (!environmentId || !profile?.enabled) return null;
  return <IdlePortrait environmentId={environmentId} name={profile.name} />;
}

function IdlePortrait({ environmentId, name }: { environmentId: EnvironmentId; name: string }) {
  const portraits = usePortraitLibrary(environmentId);
  return (
    <PortraitContext value={portraits}>
      <DesktopCompanion environmentId={environmentId} name={name} action="idle" activity="idle" />
    </PortraitContext>
  );
}

const runLabels: Partial<Record<OrchestrationV2RunStatus, string>> = {
  preparing: msg("Preparing"),
  queued: msg("Queued"),
  starting: msg("Starting"),
  interrupted: msg("Interrupted"),
  cancelled: msg("Cancelled"),
  rolled_back: msg("Stopped"),
};

type DesktopCompanionProps = {
  environmentId: EnvironmentId;
  name: string;
  action: Action;
  activity: Action;
  runStatus?: OrchestrationV2RunStatus | undefined;
};

function TaskStatus({ environmentId, activity, runStatus }: DesktopCompanionProps) {
  const m = useMessages();
  const gt = useGT();
  const online = useEnvironment(environmentId)?.connection.phase === "connected";
  const task = activity === "happy" ? "success" : activity;
  const label = runStatus && task !== "waiting" ? runLabels[runStatus] : undefined;
  const text = online ? m(label ?? actions[task]) : gt`Disconnected`;
  const stopped =
    runStatus === "cancelled" || runStatus === "interrupted" || runStatus === "rolled_back";
  return (
    <span
      role="status"
      className="flex max-w-full items-center gap-1.5 text-xs text-muted-foreground"
    >
      <span
        data-status={online && !stopped ? task : "idle"}
        className="size-1.5 shrink-0 rounded-full bg-primary data-[status=failed]:bg-destructive data-[status=idle]:bg-muted-foreground data-[status=success]:bg-success data-[status=waiting]:bg-warning"
      />
      <span className="truncate">{text}</span>
    </span>
  );
}

export function DesktopCompanion(props: DesktopCompanionProps) {
  const { name, action } = props;
  const { key } = use(PortraitContext);
  const enabled = usePortraits((state) => state.display.desktop && !!state.images[key]);
  const height = usePortraits((state) => state.display.desktopHeight);
  const [child, setChild] = useState<Window | null>(null);
  const gt = useGT();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Electron requests a blank window on minimize and releases it on restore.
  useEffect(() => {
    if (!enabled) return;
    let dispose: (() => void) | undefined;
    const unsubscribe = window.desktopBridge?.onCompanionWindowChange?.((frameName) => {
      dispose?.();
      dispose = undefined;
      const view = frameName
        ? window.open("about:blank", frameName, `popup,height=${height}`)
        : null;
      if (view) {
        usePortraits.setState({ desktopOpen: true });
        view.document.body.dataset.desktopCompanion = "";
        const stopMirroring = mirrorDocumentStyles(view.document);
        dispose = () => {
          usePortraits.setState({ desktopOpen: false });
          stopMirroring();
          if (!view.closed) view.close();
        };
      }
      setChild(view);
    });
    return () => {
      unsubscribe?.();
      dispose?.();
    };
  }, [enabled, height]);

  if (!enabled || !child || child.closed) return null;
  const restore = gt`Return to main window`;
  const close = gt`Close`;
  return createPortal(
    <OwnerWindowContext value={child}>
      <div className="flex h-screen flex-col items-center justify-end gap-1 pb-2 select-none">
        <div className="flex min-h-0 w-full flex-1 justify-center [-webkit-app-region:drag]">
          <Face name={name} action={action} animate="desktop" frameless />
        </div>
        <div className="flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-2xl bg-popover py-1 pe-1 ps-3 text-popover-foreground shadow-md ring-1 ring-border/60">
          <button
            type="button"
            className="flex min-w-0 cursor-pointer flex-col text-start"
            aria-label={restore}
            onClick={() => void window.desktopBridge?.revealWindow()}
          >
            <span className="flex max-w-full items-center gap-1 text-xs font-semibold">
              <span className="truncate">{name}</span>
              <ArrowUpRightIcon className="size-3 shrink-0" />
            </span>
            <TaskStatus {...props} />
          </button>
          <Button
            size="icon-xs-pill"
            variant="ghost-muted"
            aria-label={close}
            onClick={() => child.close()}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      </div>
    </OwnerWindowContext>,
    child.document.body,
  );
}
