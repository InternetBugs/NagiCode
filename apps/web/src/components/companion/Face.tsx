import { IROHA_COMPANION_ID } from "@t3tools/contracts";
import { use, useEffect, useRef, useState, type CSSProperties } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { HiddenThreadContext } from "../chat/backgroundThread";
import { PortraitContext, usePortraits, type Action, type Portrait } from "./portraits";
import idleVideo from "./iroha/idle.webm";
import idlePoster from "./iroha/idle.webp";
import laptopVideo from "./iroha/laptop.webm";
import laptopPoster from "./iroha/laptop.webp";
import thinkingVideo from "./iroha/thinking.webm";
import thinkingPoster from "./iroha/thinking.webp";
import waitingVideo from "./iroha/waiting.webm";
import waitingPoster from "./iroha/waiting.webp";
import successVideo from "./iroha/success.webm";
import successPoster from "./iroha/success.webp";
import failedVideo from "./iroha/failed.webm";
import failedPoster from "./iroha/failed.webp";
import happyVideo from "./iroha/happy.webm";
import happyPoster from "./iroha/happy.webp";
import sleepyVideo from "./iroha/sleepy.webm";
import sleepyPoster from "./iroha/sleepy.webp";
import sleepingVideo from "./iroha/sleeping.webm";
import sleepingPoster from "./iroha/sleeping.webp";
import idleLargeVideo from "./iroha/large/idle.webm";
import idleLargePoster from "./iroha/large/idle.webp";
import laptopLargeVideo from "./iroha/large/laptop.webm";
import laptopLargePoster from "./iroha/large/laptop.webp";
import thinkingLargeVideo from "./iroha/large/thinking.webm";
import thinkingLargePoster from "./iroha/large/thinking.webp";
import waitingLargeVideo from "./iroha/large/waiting.webm";
import waitingLargePoster from "./iroha/large/waiting.webp";
import successLargeVideo from "./iroha/large/success.webm";
import successLargePoster from "./iroha/large/success.webp";
import failedLargeVideo from "./iroha/large/failed.webm";
import failedLargePoster from "./iroha/large/failed.webp";
import happyLargeVideo from "./iroha/large/happy.webm";
import happyLargePoster from "./iroha/large/happy.webp";
import sleepyLargeVideo from "./iroha/large/sleepy.webm";
import sleepyLargePoster from "./iroha/large/sleepy.webp";
import sleepingLargeVideo from "./iroha/large/sleeping.webm";
import sleepingLargePoster from "./iroha/large/sleeping.webp";

type BuiltInPortrait = { video: string; preview: string };

function builtIn(video: string, preview: string, largeVideo: string, largePreview: string) {
  return {
    compact: { video, preview },
    figure: { video: largeVideo, preview: largePreview },
  };
}

const laptop = builtIn(laptopVideo, laptopPoster, laptopLargeVideo, laptopLargePoster);
const defaults = {
  idle: builtIn(idleVideo, idlePoster, idleLargeVideo, idleLargePoster),
  thinking: builtIn(thinkingVideo, thinkingPoster, thinkingLargeVideo, thinkingLargePoster),
  reading: laptop,
  coding: laptop,
  searching: laptop,
  running: laptop,
  waiting: builtIn(waitingVideo, waitingPoster, waitingLargeVideo, waitingLargePoster),
  success: builtIn(successVideo, successPoster, successLargeVideo, successLargePoster),
  failed: builtIn(failedVideo, failedPoster, failedLargeVideo, failedLargePoster),
  happy: builtIn(happyVideo, happyPoster, happyLargeVideo, happyLargePoster),
  sleepy: builtIn(sleepyVideo, sleepyPoster, sleepyLargeVideo, sleepyLargePoster),
  sleeping: builtIn(sleepingVideo, sleepingPoster, sleepingLargeVideo, sleepingLargePoster),
} satisfies Record<Action, ReturnType<typeof builtIn>>;

type FaceProps = {
  name: string;
  action: Action;
  size?: number;
  animate?: boolean;
  full?: boolean;
  frameless?: boolean;
};

function PortraitVideo({ source, poster }: { source: Blob | string; poster: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the video element's source in sync with the portrait and revokes object URLs
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const url = typeof source === "string" ? source : URL.createObjectURL(source);
    video.muted = true;
    video.src = url;
    void video.play().catch(() => undefined);
    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
      if (typeof source !== "string") URL.revokeObjectURL(url);
    };
  }, [source]);
  return (
    <video
      ref={videoRef}
      autoPlay
      loop
      muted
      playsInline
      disablePictureInPicture
      aria-hidden="true"
      poster={poster}
    />
  );
}

function AnimatedPortrait({
  portrait,
  wide,
}: {
  portrait: Portrait | BuiltInPortrait;
  wide: boolean;
}) {
  const view = useOwnerWindow();
  const hiddenThread = use(HiddenThreadContext);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const target = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [frame, setFrame] = useState(0);
  const [shown, setShown] = useState({ portrait, wide });
  const [leaving, setLeaving] = useState<{
    portrait: Portrait | BuiltInPortrait;
    wide: boolean;
  } | null>(null);
  const [version, setVersion] = useState(0);
  const moving = visible && !reduced && !hiddenThread;
  if (shown.portrait !== portrait || shown.wide !== wide) {
    setLeaving(moving ? shown : null);
    setShown({ portrait, wide });
    setVersion((count) => count + 1);
  }
  const frames = "frames" in shown.portrait ? shown.portrait.frames : undefined;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The portrait can scroll out of its panel or live in a hidden pop-out.
  useEffect(() => {
    const node = target.current;
    if (!node) return;
    let inView = false;
    const update = () => setVisible(inView && view.document.visibilityState === "visible");
    const observer = new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting;
      update();
    });
    observer.observe(node);
    view.document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      view.document.removeEventListener("visibilitychange", update);
    };
  }, [view]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Older imports store a four-frame sequence instead of a video.
  useEffect(() => {
    if (!moving || !frames) return;
    let timer: number;
    let step = 0;
    const sequence = [0, 1, 2, 3, 2, 1, 0];
    const play = () => {
      setFrame(sequence[step] ?? 0);
      step = (step + 1) % sequence.length;
      timer = view.setTimeout(play, step === 0 ? 2300 : 220);
    };
    play();
    return () => view.clearTimeout(timer);
  }, [moving, frames, view]);

  return (
    <span ref={target} className="relative block size-full">
      {leaving ? (
        <span
          key={`leave-${version}`}
          className="absolute inset-0 block size-full"
          data-companion-portrait-state="leaving"
          data-companion-wide={leaving.wide || undefined}
          onAnimationEnd={() => setLeaving(null)}
        >
          <img src={leaving.portrait.preview} alt="" />
        </span>
      ) : null}
      <span
        key={`show-${version}`}
        className="block size-full"
        data-companion-portrait-state={version > 0 ? "entering" : undefined}
        data-companion-wide={shown.wide || undefined}
      >
        {!moving ? (
          <img src={shown.portrait.preview} alt="" />
        ) : shown.portrait.video !== undefined ? (
          <PortraitVideo source={shown.portrait.video} poster={shown.portrait.preview} />
        ) : (
          <img src={frames?.[frame] ?? shown.portrait.url} alt="" />
        )}
      </span>
    </span>
  );
}

export function Face({ action, name, size, full, frameless, animate }: FaceProps) {
  const { key, id } = use(PortraitContext);
  const custom = usePortraits(
    (library) => library.images[key]?.[action] ?? library.images[key]?.idle,
  );
  const placeholder = !custom && id !== IROHA_COMPANION_ID && id !== "legacy";
  const preset = defaults[action];
  const portrait = custom ?? (frameless ? preset.figure : preset.compact);
  const wide = !custom && (preset === laptop || preset === defaults.waiting);
  const resolvedSize = size ?? 28;
  const mode = frameless ? "figure" : resolvedSize <= 32 ? "small" : full ? "full" : "avatar";
  const style = frameless
    ? size !== undefined
      ? ({ "--companion-figure-height": `${size}px` } as CSSProperties)
      : undefined
    : { width: resolvedSize, height: resolvedSize };
  return (
    <span
      data-companion-portrait={mode}
      data-pose={custom ? "custom" : wide ? "wide" : "standard"}
      style={style}
      aria-hidden="true"
    >
      {placeholder ? (
        <span
          className="flex size-full items-center justify-center text-primary"
          style={{ fontSize: frameless ? undefined : Math.round(resolvedSize * 0.45) }}
        >
          <span
            className={
              frameless
                ? "flex aspect-square w-full items-center justify-center rounded-full bg-accent text-5xl font-medium"
                : undefined
            }
          >
            {Array.from(name)[0]}
          </span>
        </span>
      ) : animate ? (
        <AnimatedPortrait portrait={portrait} wide={wide} />
      ) : (
        <img src={portrait.preview} alt={name} />
      )}
    </span>
  );
}
