import { CircleUserRoundIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { usePortraits, type Action } from "./portraits";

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
        className="flex items-center justify-center rounded-full bg-accent text-accent-foreground"
        style={{ width: size, height: size, fontSize: Math.max(12, size / 3) }}
      >
        {Array.from(name.trim())[0] || <CircleUserRoundIcon />}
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
