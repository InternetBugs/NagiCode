import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { usePortraits, type Action, type Portrait } from "./portraits";
import idleVideo from "./iroha/idle.mp4";
import idlePoster from "./iroha/idle.webp";
import laptopVideo from "./iroha/laptop.mp4";
import laptopPoster from "./iroha/laptop.webp";
import thinkingVideo from "./iroha/thinking.mp4";
import thinkingPoster from "./iroha/thinking.webp";
import waitingVideo from "./iroha/waiting.mp4";
import waitingPoster from "./iroha/waiting.webp";
import successVideo from "./iroha/success.mp4";
import successPoster from "./iroha/success.webp";
import failedVideo from "./iroha/failed.mp4";
import failedPoster from "./iroha/failed.webp";
import happyVideo from "./iroha/happy.mp4";
import happyPoster from "./iroha/happy.webp";
import sleepyVideo from "./iroha/sleepy.mp4";
import sleepyPoster from "./iroha/sleepy.webp";
import sleepingVideo from "./iroha/sleeping.mp4";
import sleepingPoster from "./iroha/sleeping.webp";

type BuiltInPortrait = { video: string; preview: string };
const laptop = { video: laptopVideo, preview: laptopPoster };
const defaults: Record<Action, BuiltInPortrait> = {
  idle: { video: idleVideo, preview: idlePoster },
  thinking: { video: thinkingVideo, preview: thinkingPoster },
  reading: laptop,
  coding: laptop,
  searching: laptop,
  running: laptop,
  waiting: { video: waitingVideo, preview: waitingPoster },
  success: { video: successVideo, preview: successPoster },
  failed: { video: failedVideo, preview: failedPoster },
  happy: { video: happyVideo, preview: happyPoster },
  sleepy: { video: sleepyVideo, preview: sleepyPoster },
  sleeping: { video: sleepingVideo, preview: sleepingPoster },
};

type FaceProps = {
  name: string;
  action: Action;
  size?: number;
  animate?: boolean;
  full?: boolean;
};

function PortraitVideo({ source, poster }: { source: Blob | string; poster: string }) {
  const attach = (video: HTMLVideoElement | null) => {
    if (!video) return;
    const url = typeof source === "string" ? source : URL.createObjectURL(source);
    video.muted = true;
    video.src = url;
    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
      if (typeof source !== "string") URL.revokeObjectURL(url);
    };
  };
  return (
    <video
      ref={attach}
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

function AnimatedPortrait({ portrait }: { portrait: Portrait | BuiltInPortrait }) {
  const view = useOwnerWindow();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const target = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [frame, setFrame] = useState(0);
  const frames = "frames" in portrait ? portrait.frames : undefined;
  const moving = visible && !reduced;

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
    <span ref={target} className="block size-full">
      {!moving ? (
        <img src={portrait.preview} alt="" />
      ) : portrait.video !== undefined ? (
        <PortraitVideo source={portrait.video} poster={portrait.preview} />
      ) : (
        <img src={frames?.[frame] ?? portrait.url} alt="" />
      )}
    </span>
  );
}

export function Face({ action, name, size = 28, full, animate }: FaceProps) {
  const custom = usePortraits((library) => library.images[action] ?? library.images.idle);
  const portrait = custom ?? defaults[action];
  const wide = portrait === laptop || portrait === defaults.waiting;
  return (
    <span
      data-companion-portrait={size <= 32 ? "small" : full ? "full" : "avatar"}
      data-pose={custom ? "custom" : wide ? "wide" : "standard"}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {animate ? (
        <AnimatedPortrait portrait={portrait} />
      ) : (
        <img src={portrait.preview} alt={name} />
      )}
    </span>
  );
}
