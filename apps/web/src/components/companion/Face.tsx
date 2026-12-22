import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { usePortraits, type Action, type Portrait } from "./portraits";
import book from "./iroha/book.webp";
import bookBlink from "./iroha/book-blink.webp";
import laptop from "./iroha/laptop.webp";
import laptopBlink from "./iroha/laptop-blink.webp";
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

function Artwork({
  action,
  name,
  size = 28,
  full,
  portrait,
  frame,
}: FaceProps & { portrait: Portrait | undefined; frame?: number | undefined }) {
  if (portrait) {
    return (
      <img
        src={frame === undefined ? portrait.preview : (portrait.frames?.[frame] ?? portrait.url)}
        alt=""
        width={size}
        height={size}
        className={
          full
            ? "aspect-square object-contain"
            : "aspect-square rounded-full object-cover object-top"
        }
      />
    );
  }
  const src = size <= 32 && action === "idle" ? idle : expressions[action];
  const pose = src === laptop ? "laptop" : src === book ? "book" : "standing";
  const blink = src === laptop ? laptopBlink : src === book ? bookBlink : sleeping;
  const awake =
    action !== "sleepy" && action !== "sleeping" && action !== "happy" && action !== "success";
  return (
    <span
      data-companion-portrait={size <= 32 ? "small" : full ? "full" : "avatar"}
      data-pose={pose}
      data-action={action}
      style={{ width: size, height: size }}
    >
      <span data-companion-sprite="">
        <img src={src} alt={name} aria-hidden="true" />
        {frame !== undefined && awake && <img src={blink} alt="" data-companion-eyes="" />}
        {frame !== undefined && pose === "laptop" && (
          <img src={laptopBlink} alt="" data-companion-hand="" />
        )}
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
    if (!node || !moving || (props.portrait && !frames)) return;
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
  }, [moving, frames, view, props.portrait]);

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
