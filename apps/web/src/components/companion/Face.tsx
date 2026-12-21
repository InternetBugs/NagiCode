import { useEffect, useState } from "react";
import { usePortraits, type Action } from "./portraits";
import idle from "./iroha/idle.png";
import thinking from "./iroha/thinking.png";
import reading from "./iroha/reading.png";
import coding from "./iroha/coding.png";
import searching from "./iroha/searching.png";
import running from "./iroha/running.png";
import waiting from "./iroha/waiting.png";
import success from "./iroha/success.png";
import failed from "./iroha/failed.png";
import happy from "./iroha/happy.png";
import sleepy from "./iroha/sleepy.png";
import sleeping from "./iroha/sleeping.png";

const expressions: Record<Action, string> = {
  idle,
  thinking,
  reading,
  coding,
  searching,
  running,
  waiting,
  success,
  failed,
  happy,
  sleepy,
  sleeping,
};

export function Face({
  name,
  action,
  size = 28,
  animate = false,
  full = false,
}: {
  name: string;
  action: Action;
  size?: number;
  animate?: boolean;
  full?: boolean;
}) {
  const portrait = usePortraits((library) => library.images[action] ?? library.images.idle);
  const [frame, setFrame] = useState(0);
  const frames = animate ? portrait?.frames : undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Play a short sequence of discrete poses after an action changes.
  useEffect(() => {
    if (!frames || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const timers = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0].map((index, step) =>
      window.setTimeout(() => setFrame(index), step * 250),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [frames]);
  if (!portrait)
    return (
      <span
        data-companion-portrait={full ? "bust" : size <= 32 ? "small" : "avatar"}
        style={{ width: size, height: size }}
      >
        <img src={expressions[action]} alt={name} aria-hidden="true" />
      </span>
    );
  return (
    <picture>
      {animate && (
        <source
          media="(prefers-reduced-motion: no-preference)"
          srcSet={frames?.[frame] ?? portrait.url}
        />
      )}
      <img
        src={portrait.preview}
        alt=""
        width={size}
        height={size}
        className={
          full
            ? "aspect-square rounded-xl object-contain object-bottom"
            : "aspect-square rounded-full object-cover object-top"
        }
      />
    </picture>
  );
}
