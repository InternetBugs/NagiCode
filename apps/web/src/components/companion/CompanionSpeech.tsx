import type { CompanionProfile, CompanionReaction } from "@t3tools/contracts";
import { use, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getDocumentActivity, subscribeDocumentActivity } from "~/lib/documentActivity";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { cn } from "~/lib/utils";
import { HiddenThreadContext } from "../chat/backgroundThread";
import { presetReactions } from "./iroha/reactions";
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
  profile,
  action,
  position,
}: {
  profile: CompanionProfile;
  action: Action;
  position: "above" | "below" | "beside";
}) {
  const view = useOwnerWindow();
  const hidden = use(HiddenThreadContext);
  const visible = useSyncExternalStore(
    (notify) => subscribeDocumentActivity(notify, view),
    () => getDocumentActivity(view).visible,
  );
  const mood = !hidden && visible ? speechMood(action) : null;
  const source = mood ? (profile.greetings?.[mood] ?? presetReactions(profile, mood)) : undefined;
  const address = profile.address.trim();
  const previous = useRef<Partial<Record<CompanionReaction, string>>>({});
  const [line, setLine] = useState<{
    mood: CompanionReaction;
    source: string;
    text: string;
  } | null>(null);
  if (line && (line.mood !== mood || line.source !== source)) setLine(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keep one timer across tool changes, and cancel both timers when the portrait goes away.
  useEffect(() => {
    if (!mood || !source) return;
    const lines = source
      .split("\n")
      .map((text) => text.trim())
      .filter((text) => text && (address || !text.includes("{address}")));
    if (!lines.length) return;
    let dismiss: number | undefined;
    const speak = () => {
      const choices = lines.filter((text) => text !== previous.current[mood]);
      const text = choices[Math.floor(Math.random() * choices.length)] ?? lines[0]!;
      previous.current[mood] = text;
      setLine({ mood, source, text });
      dismiss = view.setTimeout(() => setLine(null), 5_500);
      if (mood === "working" && lines.length > 1)
        timer = view.setTimeout(speak, 60_000 + Math.random() * 50_000);
    };
    let timer = view.setTimeout(speak, firstDelay(mood));
    return () => {
      view.clearTimeout(timer);
      view.clearTimeout(dismiss);
    };
  }, [mood, view, source, address]);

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
        {line.text.replaceAll("{address}", () => address)}
      </span>
    </span>
  );
}
