import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { usePortraits, type Action, type Portrait } from "./portraits";
import book from "./iroha/book.webp";
import bookMotion from "./iroha/book-motion.webp";
import laptop from "./iroha/laptop.webp";
import laptopMotion from "./iroha/laptop-motion.webp";
import idle from "./iroha/idle.png";
import waiting from "./iroha/waiting.png";
import success from "./iroha/success.png";
import failed from "./iroha/failed.png";
import happy from "./iroha/happy.png";
import sleepy from "./iroha/sleepy.png";
import sleeping from "./iroha/sleeping.png";

const expressions: Record<Action, string> = {
  idle: book,
  thinking: laptop,
  reading: book,
  coding: laptop,
  searching: laptop,
  running: laptop,
  waiting,
  success,
  failed,
  happy,
  sleepy,
  sleeping,
};

type FaceProps = {
  name: string;
  action: Action;
  size?: number;
  animate?: boolean;
  full?: boolean;
};

function PortraitVideo({
  source,
  poster,
  className,
  size,
}: {
  source: Blob | string;
  poster: string;
  className: string;
  size: number;
}) {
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
      width={size}
      height={size}
      poster={poster}
      className={className}
    />
  );
}

function Artwork({
  action,
  name,
  size = 28,
  full,
  portrait,
  frame,
}: FaceProps & { portrait: Portrait | undefined; frame?: number | undefined }) {
  if (portrait) {
    const className = full
      ? "aspect-square rounded-full bg-white object-contain"
      : "aspect-square rounded-full object-cover object-top";
    if (portrait.video && frame !== undefined) {
      return (
        <PortraitVideo
          source={portrait.video}
          poster={portrait.preview}
          size={size}
          className={className}
        />
      );
    }
    return (
      <img
        src={
          frame === undefined || portrait.video
            ? portrait.preview
            : (portrait.frames?.[frame] ?? portrait.url)
        }
        alt=""
        width={size}
        height={size}
        className={className}
      />
    );
  }
  const src = size <= 32 && action === "idle" ? idle : expressions[action];
  const pose = src === laptop ? "laptop" : src === book ? "book" : "standing";
  const motion = pose === "laptop" ? laptopMotion : pose === "book" ? bookMotion : src;
  const blink = action === "waiting" || action === "failed";
  return (
    <span
      data-companion-portrait={size <= 32 ? "small" : full ? "full" : "avatar"}
      data-pose={pose}
      data-action={action}
      style={{ width: size, height: size }}
    >
      <span data-companion-sprite="">
        <img src={frame === undefined ? src : motion} alt={name} aria-hidden="true" />
        {frame !== undefined && blink && <img src={sleeping} alt="" data-companion-eyes="" />}
      </span>
    </span>
  );
}

function AnimatedFace(props: FaceProps & { portrait: Portrait | undefined }) {
  const view = useOwnerWindow();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const target = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [frame, setFrame] = useState(0);
  const frames = props.portrait?.frames;
  const moving = visible && !reduced;
  const expression = expressions[props.action];
  const gesture = !props.portrait && expression !== book && expression !== laptop;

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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Replay short gestures with a quiet interval between them.
  useEffect(() => {
    const node = target.current;
    if (!node || !moving || (!gesture && !frames)) return;
    let timer: number;
    let step = 0;
    const sequence = [0, 1, 2, 3, 2, 1, 0];
    const play = () => {
      if (frames) {
        setFrame(sequence[step] ?? 0);
        step = (step + 1) % sequence.length;
        timer = view.setTimeout(play, step === 0 ? 2300 : 220);
        return;
      }
      node.toggleAttribute("data-companion-gesture");
      timer = view.setTimeout(
        play,
        node.hasAttribute("data-companion-gesture") ? 2900 : 900 + Math.random() * 1600,
      );
    };
    play();
    return () => {
      view.clearTimeout(timer);
      node.removeAttribute("data-companion-gesture");
    };
  }, [moving, frames, view, gesture]);

  return (
    <span ref={target} className="block">
      <Artwork {...props} frame={moving ? frame : undefined} />
    </span>
  );
}

export function Face(props: FaceProps) {
  const portrait = usePortraits((library) => library.images[props.action] ?? library.images.idle);
  return props.animate ? (
    <AnimatedFace {...props} portrait={portrait} />
  ) : (
    <Artwork {...props} portrait={portrait} />
  );
}
