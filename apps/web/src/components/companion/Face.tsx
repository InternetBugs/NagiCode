import { IROHA_COMPANION_ID } from "@t3tools/contracts";
import { use, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { getDocumentActivity, subscribeDocumentActivity } from "~/lib/documentActivity";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { HiddenThreadContext } from "../chat/backgroundThread";
import { PortraitContext, usePortraits, type Action, type Portrait } from "./portraits";
import { createPackedAlphaRenderer, type PackedAlphaRenderer } from "./packedAlphaVideo";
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
import idleLargeVideo from "./iroha/large/idle.mp4";
import idleLargePoster from "./iroha/large/idle.webp";
import laptopLargeVideo from "./iroha/large/laptop.mp4";
import laptopLargePoster from "./iroha/large/laptop.webp";
import thinkingLargeVideo from "./iroha/large/thinking.mp4";
import thinkingLargePoster from "./iroha/large/thinking.webp";
import waitingLargeVideo from "./iroha/large/waiting.mp4";
import waitingLargePoster from "./iroha/large/waiting.webp";
import successLargeVideo from "./iroha/large/success.mp4";
import successLargePoster from "./iroha/large/success.webp";
import failedLargeVideo from "./iroha/large/failed.mp4";
import failedLargePoster from "./iroha/large/failed.webp";
import happyLargeVideo from "./iroha/large/happy.mp4";
import happyLargePoster from "./iroha/large/happy.webp";
import sleepyLargeVideo from "./iroha/large/sleepy.mp4";
import sleepyLargePoster from "./iroha/large/sleepy.webp";
import sleepingLargeVideo from "./iroha/large/sleeping.mp4";
import sleepingLargePoster from "./iroha/large/sleeping.webp";

type BuiltInPortrait = { video: string; preview: string; packedAlpha: true };

function builtIn(video: string, preview: string, largeVideo: string, largePreview: string) {
  return {
    compact: { video, preview, packedAlpha: true as const },
    figure: { video: largeVideo, preview: largePreview, packedAlpha: true as const },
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

const COMPACT_PORTRAIT_HEIGHT = 544;

interface DevicePixelRatioState {
  readonly listeners: Set<() => void>;
  ratio: number;
  media: MediaQueryList | null;
  readonly handleChange: () => void;
}

const dprStates = new WeakMap<Window, DevicePixelRatioState>();
const noopSubscribe = () => () => {};
const unitRatio = () => 1;

function readDevicePixelRatio(view: Window) {
  return view.devicePixelRatio || 1;
}

function bindDevicePixelRatioMedia(view: Window, state: DevicePixelRatioState) {
  state.media?.removeEventListener("change", state.handleChange);
  const media = view.matchMedia(`(resolution: ${state.ratio}dppx)`);
  media.addEventListener("change", state.handleChange, { once: true });
  state.media = media;
}

function devicePixelRatioState(view: Window): DevicePixelRatioState {
  const existing = dprStates.get(view);
  if (existing) return existing;
  const state: DevicePixelRatioState = {
    listeners: new Set(),
    ratio: readDevicePixelRatio(view),
    media: null,
    handleChange: () => {
      state.ratio = readDevicePixelRatio(view);
      if (state.listeners.size > 0) bindDevicePixelRatioMedia(view, state);
      for (const listener of state.listeners) listener();
    },
  };
  dprStates.set(view, state);
  return state;
}

function getDevicePixelRatio(view: Window) {
  const state = devicePixelRatioState(view);
  if (state.listeners.size === 0) state.ratio = readDevicePixelRatio(view);
  return state.ratio;
}

function subscribeDevicePixelRatio(view: Window, listener: () => void) {
  const state = devicePixelRatioState(view);
  if (state.listeners.size === 0) {
    state.ratio = readDevicePixelRatio(view);
    bindDevicePixelRatioMedia(view, state);
  }
  state.listeners.add(listener);
  return () => {
    if (!state.listeners.delete(listener) || state.listeners.size > 0) return;
    state.media?.removeEventListener("change", state.handleChange);
    state.media = null;
  };
}

function useFigureNeedsLarge(view: Window, frameless: boolean, size: number | undefined) {
  const track = frameless && size !== undefined;
  const dpr = useSyncExternalStore(
    track ? (notify) => subscribeDevicePixelRatio(view, notify) : noopSubscribe,
    track ? () => getDevicePixelRatio(view) : unitRatio,
  );
  return frameless && (size === undefined || size * dpr > COMPACT_PORTRAIT_HEIGHT);
}

function PackedAlphaPortraitVideo({
  source,
  poster,
  playing,
}: {
  source: string;
  poster: string;
  playing: boolean;
}) {
  const view = useOwnerWindow();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rendererRef = useRef<PackedAlphaRenderer | null>(null);
  const loadedSourceRef = useRef<string | null>(null);
  const [readySource, setReadySource] = useState<string | null>(null);
  const ready = readySource === source;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Owns the WebGL context and releases both GPU resources and the decoder on unmount.
  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const renderer = canvas
      ? createPackedAlphaRenderer(canvas, () => {
          if (video) renderer?.draw(video);
        })
      : null;
    rendererRef.current = renderer;
    return () => {
      rendererRef.current = null;
      renderer?.dispose();
      loadedSourceRef.current = null;
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Drives hardware-decoded playback and per-video-frame WebGL draws without tearing down the decoder on pause.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !rendererRef.current) return;
    if (!playing) {
      video.pause();
      return;
    }

    if (loadedSourceRef.current !== source) {
      loadedSourceRef.current = source;
      video.muted = true;
      video.src = source;
    } else {
      rendererRef.current.draw(video);
    }

    void video.play().catch(() => undefined);

    let active = true;
    const paintFrame = () => {
      if (!active) return;
      if (loadedSourceRef.current === source && rendererRef.current?.draw(video)) {
        setReadySource(source);
      }
    };

    if (typeof video.requestVideoFrameCallback === "function") {
      let handle = 0;
      const onVideoFrame = () => {
        paintFrame();
        if (active) handle = video.requestVideoFrameCallback(onVideoFrame);
      };
      handle = video.requestVideoFrameCallback(onVideoFrame);
      return () => {
        active = false;
        video.cancelVideoFrameCallback(handle);
      };
    }

    let raf = 0;
    let lastTime = -1;
    const tick = () => {
      if (!active) return;
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        paintFrame();
      }
      raf = view.requestAnimationFrame(tick);
    };
    raf = view.requestAnimationFrame(tick);
    return () => {
      active = false;
      view.cancelAnimationFrame(raf);
    };
  }, [source, playing, view]);

  return (
    <>
      {!ready && (
        <span className="pointer-events-none absolute inset-0 block size-full">
          <img src={poster} alt="" />
        </span>
      )}
      <canvas
        ref={canvasRef}
        width={360}
        height={544}
        className={ready ? undefined : "opacity-0"}
        aria-hidden="true"
      />
      <video
        ref={videoRef}
        data-companion-video-source=""
        loop
        muted
        playsInline
        disablePictureInPicture
        tabIndex={-1}
        aria-hidden="true"
        onLoadStart={() => setReadySource(null)}
        onLoadedData={() => {
          const video = videoRef.current;
          if (video && loadedSourceRef.current === source && rendererRef.current?.draw(video)) {
            setReadySource(source);
          }
        }}
      />
    </>
  );
}

function PortraitVideo({
  source,
  poster,
  playing,
}: {
  source: Blob | string;
  poster: string;
  playing: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const loadedRef = useRef<{ source: Blob | string; objectUrl: string | null } | null>(null);
  const [readySource, setReadySource] = useState<Blob | string | null>(null);
  const ready = readySource === source;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Synchronizes the reused video element's source and playback state without tearing down the decoder on pause.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!playing) {
      video.pause();
      return;
    }
    const current = loadedRef.current;
    if (current?.source !== source) {
      if (current?.objectUrl) URL.revokeObjectURL(current.objectUrl);
      let url: string;
      let objectUrl: string | null = null;
      if (typeof source === "string") {
        url = source;
      } else {
        objectUrl = URL.createObjectURL(source);
        url = objectUrl;
      }
      loadedRef.current = { source, objectUrl };
      video.muted = true;
      video.src = url;
    }
    void video.play().catch(() => undefined);
  }, [source, playing]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Releases the media decoder and any blob URL when the portrait unmounts.
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      const current = loadedRef.current;
      loadedRef.current = null;
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      if (current?.objectUrl) URL.revokeObjectURL(current.objectUrl);
    };
  }, []);

  return (
    <>
      {!ready && (
        <span className="pointer-events-none absolute inset-0 block size-full">
          <img src={poster} alt="" />
        </span>
      )}
      <video
        ref={videoRef}
        className={ready ? undefined : "opacity-0"}
        loop
        muted
        playsInline
        disablePictureInPicture
        aria-hidden="true"
        onLoadStart={() => setReadySource(null)}
        onLoadedData={() => {
          if (loadedRef.current?.source === source) setReadySource(source);
        }}
      />
    </>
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
  const active = useSyncExternalStore(
    (notify) => subscribeDocumentActivity(notify, view),
    () => {
      const activity = getDocumentActivity(view);
      return activity.visible && activity.focused;
    },
  );
  const target = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(false);
  const [activated, setActivated] = useState(false);
  const [frame, setFrame] = useState(0);
  const [shown, setShown] = useState({ portrait, wide });
  const [leaving, setLeaving] = useState<{
    portrait: Portrait | BuiltInPortrait;
    wide: boolean;
  } | null>(null);
  const [version, setVersion] = useState(0);
  const playing = inView && active && !reduced && !hiddenThread;
  if (playing && !activated) setActivated(true);
  if (reduced && activated) setActivated(false);
  if (shown.portrait !== portrait || shown.wide !== wide) {
    setLeaving(playing ? shown : null);
    setShown({ portrait, wide });
    setVersion((count) => count + 1);
  } else if (!playing && leaving !== null) {
    setLeaving(null);
  }
  const frames = "frames" in shown.portrait ? shown.portrait.frames : undefined;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Tracks whether the portrait is inside the viewport so off-screen animations pause.
  useEffect(() => {
    const node = target.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      setInView(!!entry?.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Older imports store a four-frame sequence instead of a video.
  useEffect(() => {
    if (!playing || !frames) return;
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
  }, [playing, frames, view]);

  const enterState = leaving ? (version % 2 === 0 ? "entering-a" : "entering-b") : undefined;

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
        className="relative block size-full"
        data-companion-portrait-state={enterState}
        data-companion-wide={shown.wide || undefined}
      >
        {!activated ? (
          <img src={shown.portrait.preview} alt="" />
        ) : shown.portrait.video !== undefined ? (
          "packedAlpha" in shown.portrait ? (
            <PackedAlphaPortraitVideo
              source={shown.portrait.video}
              poster={shown.portrait.preview}
              playing={playing}
            />
          ) : (
            <PortraitVideo
              source={shown.portrait.video}
              poster={shown.portrait.preview}
              playing={playing}
            />
          )
        ) : (
          <img src={frames?.[frame] ?? shown.portrait.url} alt="" />
        )}
      </span>
    </span>
  );
}

export function Face({ action, name, size, full, frameless, animate }: FaceProps) {
  const view = useOwnerWindow();
  const useLarge = useFigureNeedsLarge(view, !!frameless, size);
  const { key, id } = use(PortraitContext);
  const custom = usePortraits(
    (library) => library.images[key]?.[action] ?? library.images[key]?.idle,
  );
  const placeholder = !custom && id !== IROHA_COMPANION_ID && id !== "legacy";
  const preset = defaults[action];
  const portrait = custom ?? (useLarge ? preset.figure : preset.compact);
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
