import { companionApi } from "@t3tools/client-runtime/companion";
import {
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  AuthSettingsWriteScope,
  type CompanionReaction,
  type EnvironmentId,
  type ThreadId,
  type ProjectId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useLocale } from "gt-react";
import { use, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";

import { runEnvironmentRequest } from "~/connection/runEnvironmentRequest";
import { getDocumentActivity, subscribeDocumentActivity } from "~/lib/documentActivity";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { cn } from "~/lib/utils";
import { useEnvironmentScope, usePreparedConnection } from "~/state/session";
import { HiddenThreadContext } from "../chat/backgroundThread";
import type { Action } from "./portraits";

function speechMood(action: Action): CompanionReaction | null {
  switch (action) {
    case "waiting":
    case "sleepy":
    case "sleeping":
      return null;
    case "success":
    case "failed":
    case "happy":
    case "idle":
      return action;
    default:
      return "working";
  }
}

function firstDelay(mood: CompanionReaction) {
  if (mood === "working") return 25_000 + Math.random() * 20_000;
  if (mood === "idle") return 90_000 + Math.random() * 90_000;
  return 400 + Math.random() * 800;
}

export function CompanionSpeech({
  environmentId,
  threadId,
  projectId,
  action,
  position,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId | null;
  projectId: ProjectId;
  action: Action;
  position: "above" | "below" | "beside" | "under";
}) {
  const view = useOwnerWindow();
  const language = useLocale();
  const hidden = use(HiddenThreadContext);
  const prepared = Option.getOrNull(usePreparedConnection(environmentId));
  const canReadThread = useEnvironmentScope(environmentId, AuthOrchestrationReadScope);
  const canManageProviders = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const canWriteSettings = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const visible = useSyncExternalStore(
    (notify) => subscribeDocumentActivity(notify, view),
    () => getDocumentActivity(view).visible,
  );
  const current =
    !hidden && visible && prepared && canManageProviders && canWriteSettings
      ? speechMood(action)
      : null;
  // The outcome portrait returns to idle after eight seconds, possibly before the model replies.
  const [outcome, setOutcome] = useState<CompanionReaction | null>(null);
  const mood = current === "idle" ? (outcome ?? current) : current;
  if (outcome && outcome !== mood) setOutcome(null);
  const [line, setLine] = useState<{ mood: CompanionReaction; text: string } | null>(null);
  if (line && line.mood !== mood) setLine(null);
  const previous = useRef<string | undefined>(undefined);
  const latestActivity = useEffectEvent(() => {
    switch (action) {
      case "thinking":
      case "reading":
      case "coding":
      case "running":
      case "searching":
        return action;
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The speech request is a delayed side effect that must stop when the visible thread or persona changes.
  useEffect(() => {
    if (!mood || !prepared) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    let dismiss: number | undefined;
    const generate = async () => {
      if (mood !== "working" && mood !== "idle") setOutcome(mood);
      const activity = latestActivity();
      const request = companionApi(prepared).reaction({
        mood,
        projectId,
        ...(threadId && canReadThread && { threadId }),
        language,
        ...(activity && { activity }),
        ...(previous.current && { previous: previous.current }),
      });
      const result = await runEnvironmentRequest(request, { signal }).catch(() => null);
      if (signal.aborted) return;
      if (result) {
        previous.current = result.text;
        setLine({ mood, text: result.text });
        dismiss = view.setTimeout(() => {
          setLine(null);
          setOutcome(null);
        }, 5_500);
      } else {
        setOutcome(null);
      }
      if (mood === "working") timer = view.setTimeout(generate, 60_000 + Math.random() * 50_000);
    };
    timer = view.setTimeout(generate, firstDelay(mood));
    return () => {
      controller.abort();
      view.clearTimeout(timer);
      view.clearTimeout(dismiss);
    };
  }, [mood, prepared, view, language, threadId, projectId, canReadThread]);

  if (!line) return null;
  return (
    <span
      data-companion-speech={position}
      data-companion-switch=""
      className={cn(
        "pointer-events-none absolute z-10 w-fit max-w-[min(14rem,100%)] rounded-2xl bg-popover px-3 py-2 text-center text-sm leading-5 text-balance text-popover-foreground shadow-md ring-1 ring-foreground/10 select-none after:absolute after:size-2.5 after:rotate-45 after:rounded-xs after:bg-inherit",
        position === "above" &&
          "bottom-full mb-3 after:-bottom-1 after:left-1/2 after:-translate-x-1/2",
        position === "below" && "bottom-0 after:-top-1 after:left-1/2 after:-translate-x-1/2",
        position === "under" && "top-full mt-2 after:-top-1 after:left-1/2 after:-translate-x-1/2",
        position === "beside"
          ? "start-[calc(50%+3.75rem)] top-2 me-2 after:top-4 after:-start-1 @max-md/portrait:px-2 @max-md/portrait:text-xs"
          : "@max-[10rem]/portrait:px-2 @max-[10rem]/portrait:text-xs",
      )}
    >
      <span
        className={cn(
          "wrap-anywhere",
          position === "beside"
            ? "line-clamp-5"
            : "line-clamp-3 @max-[10rem]/portrait:line-clamp-4",
        )}
      >
        {line.text}
      </span>
    </span>
  );
}
