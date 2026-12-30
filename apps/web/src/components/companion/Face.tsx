import {
  HARE_COMPANION_ID,
  IBUKI_COMPANION_ID,
  IROHA_COMPANION_ID,
  MARI_COMPANION_ID,
  isBuiltInCompanionId,
} from "@t3tools/contracts";
import { isMacPlatform } from "@t3tools/shared/keybindings";
import { use, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { getDocumentActivity, subscribeDocumentActivity } from "~/lib/documentActivity";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { HiddenThreadContext } from "../chat/backgroundThread";
import {
  ensurePackFileLoaded,
  packFileCacheKey,
  resolveBuiltInPackTarget,
  useCompanionPacks,
} from "./packs";
import {
  parsePortraitKey,
  PortraitContext,
  usePortraits,
  type Action,
  type Portrait,
} from "./portraits";
import { createPackedAlphaRenderer, type PackedAlphaRenderer } from "./packedAlphaVideo";
import "./companion.css";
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
import hareIdlePoster from "./hare/idle.webp";
import hareTabletPoster from "./hare/tablet.webp";
import hareThinkingPoster from "./hare/thinking.webp";
import hareWaitingPoster from "./hare/waiting.webp";
import hareSuccessPoster from "./hare/success.webp";
import hareFailedPoster from "./hare/failed.webp";
import hareHappyPoster from "./hare/happy.webp";
import hareSleepyPoster from "./hare/sleepy.webp";
import hareSleepingPoster from "./hare/sleeping.webp";
import ibukiIdlePoster from "./ibuki/idle.webp";
import ibukiThinkingPoster from "./ibuki/thinking.webp";
import ibukiBoardPoster from "./ibuki/board.webp";
import ibukiSuccessPoster from "./ibuki/success.webp";
import ibukiFailedPoster from "./ibuki/failed.webp";
import ibukiHappyPoster from "./ibuki/happy.webp";
import ibukiWaitingPoster from "./ibuki/waiting.webp";
import ibukiSleepyPoster from "./ibuki/sleepy.webp";
import ibukiSleepingPoster from "./ibuki/sleeping.webp";
import mariIdlePoster from "./mari/idle.webp";
import mariThinkingPoster from "./mari/thinking.webp";
import mariBookPoster from "./mari/book.webp";
import mariBoardPoster from "./mari/board.webp";
import mariWaitingPoster from "./mari/waiting.webp";
import mariSuccessPoster from "./mari/success.webp";
import mariFailedPoster from "./mari/failed.webp";
import mariHappyPoster from "./mari/happy.webp";
import mariSleepyPoster from "./mari/sleepy.webp";
import mariSleepingPoster from "./mari/sleeping.webp";

type BuiltInPortrait = { video: string; preview: string; packedAlpha: true };
type BuiltInPreset = { preview: string; bundledVideo?: string };

function bundled(video: string, preview: string): BuiltInPreset {
  return { video, preview, bundledVideo: video } as BuiltInPreset;
}

function posterOnly(preview: string): BuiltInPreset {
  return { preview };
}

const tablet = posterOnly(hareTabletPoster);
const harePortraits = {
  idle: posterOnly(hareIdlePoster),
  thinking: posterOnly(hareThinkingPoster),
  reading: tablet,
  coding: tablet,
  searching: tablet,
  running: tablet,
  waiting: posterOnly(hareWaitingPoster),
  success: posterOnly(hareSuccessPoster),
  failed: posterOnly(hareFailedPoster),
  happy: posterOnly(hareHappyPoster),
  sleepy: posterOnly(hareSleepyPoster),
  sleeping: posterOnly(hareSleepingPoster),
} satisfies Record<Action, BuiltInPreset>;

const board = posterOnly(ibukiBoardPoster);
const ibukiPortraits = {
  idle: posterOnly(ibukiIdlePoster),
  thinking: posterOnly(ibukiThinkingPoster),
  reading: board,
  coding: board,
  searching: board,
  running: board,
  success: posterOnly(ibukiSuccessPoster),
  failed: posterOnly(ibukiFailedPoster),
  happy: posterOnly(ibukiHappyPoster),
  waiting: posterOnly(ibukiWaitingPoster),
  sleepy: posterOnly(ibukiSleepyPoster),
  sleeping: posterOnly(ibukiSleepingPoster),
} satisfies Record<Action, BuiltInPreset>;

const laptop = bundled(laptopVideo, laptopPoster);
const defaults = {
  idle: bundled(idleVideo, idlePoster),
  thinking: bundled(thinkingVideo, thinkingPoster),
  reading: laptop,
  coding: laptop,
  searching: laptop,
  running: laptop,
  waiting: bundled(waitingVideo, waitingPoster),
  success: bundled(successVideo, successPoster),
  failed: bundled(failedVideo, failedPoster),
  happy: bundled(happyVideo, happyPoster),
  sleepy: bundled(sleepyVideo, sleepyPoster),
  sleeping: bundled(sleepingVideo, sleepingPoster),
} satisfies Record<Action, BuiltInPreset>;

const mariBook = posterOnly(mariBookPoster);
const mariBoard = posterOnly(mariBoardPoster);
const mariPortraits = {
  idle: posterOnly(mariIdlePoster),
  thinking: posterOnly(mariThinkingPoster),
  reading: mariBook,
  coding: mariBoard,
  searching: mariBook,
  running: mariBoard,
  waiting: posterOnly(mariWaitingPoster),
  success: posterOnly(mariSuccessPoster),
  failed: posterOnly(mariFailedPoster),
  happy: posterOnly(mariHappyPoster),
  sleepy: posterOnly(mariSleepyPoster),
  sleeping: posterOnly(mariSleepingPoster),
} satisfies Record<Action, BuiltInPreset>;
const builtInPortraits = {
  [IROHA_COMPANION_ID]: defaults,
  [HARE_COMPANION_ID]: harePortraits,
  [IBUKI_COMPANION_ID]: ibukiPortraits,
  [MARI_COMPANION_ID]: mariPortraits,
};

type FaceProps = {
  name: string;
  action: Action;
  identity?: { id: string; key: string };
  size?: number;
  animate?: boolean | "desktop";
  full?: boolean;
  frameless?: boolean;
};

const PLAYBACK_WATCHDOG_MS = 1_500;
const FALLBACK_FRAME_MS = 42;
const PAUSE_RETRY_MS = 150;
const MAX_MEDIA_RELOADS = 3;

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
  const recoverPlaybackRef = useRef<(() => void) | null>(null);
  const [mode, setMode] = useState<"webgl" | "2d">("webgl");
  const [readySource, setReadySource] = useState<string | null>(null);
  const ready = readySource === source;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Release the decoder on unmount, preserving playback when changing canvas contexts.
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      loadedSourceRef.current = null;
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A canvas can only own one kind of context, so switching renderers replaces just the canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createPackedAlphaRenderer(canvas, mode, {
      onLost: () => setReadySource(null),
      onRestored: () => recoverPlaybackRef.current?.(),
    });
    if (!renderer && mode === "webgl") setMode("2d");
    rendererRef.current = renderer;
    return () => {
      rendererRef.current = null;
      renderer?.dispose();
    };
  }, [mode]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Drives hardware-decoded playback, canvas draws, and stall recovery without tearing down the decoder on pause.
  useEffect(() => {
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!video || !renderer) return;
    if (!playing) {
      recoverPlaybackRef.current = null;
      video.pause();
      return;
    }

    let active = true;
    let rvfcHandle = 0;
    let fallbackTimer = 0;
    let pauseRetryTimer = 0;
    let lastFrameAt = performance.now();
    let lastPaintedTime = -1;
    let lastObservedTime = video.currentTime;
    let frozenTicks = 0;
    let reloadAttempts = 0;
    const monitorTexture = mode === "webgl" && isMacPlatform(view.navigator.platform);

    const stopFallback = () => {
      if (fallbackTimer !== 0) {
        view.clearInterval(fallbackTimer);
        fallbackTimer = 0;
      }
    };

    const cancelRvfc = () => {
      if (rvfcHandle !== 0 && typeof video.cancelVideoFrameCallback === "function") {
        video.cancelVideoFrameCallback(rvfcHandle);
        rvfcHandle = 0;
      }
    };

    const verifyFrame = () => {
      if (renderer.hasVisibleFrame()) return true;
      setReadySource(null);
      if (!renderer.isContextLost()) setMode("2d");
      return false;
    };

    const paintFrame = () => {
      if (!active) return false;
      if (loadedSourceRef.current === source && renderer.draw(video)) {
        if (monitorTexture && lastPaintedTime < 0 && !verifyFrame()) return false;
        lastFrameAt = performance.now();
        lastPaintedTime = video.currentTime;
        setReadySource(source);
        return true;
      }
      return false;
    };

    const startFallback = () => {
      if (!active || fallbackTimer !== 0) return;
      fallbackTimer = view.setInterval(() => {
        if (!active) return;
        if (video.currentTime !== lastPaintedTime) paintFrame();
      }, FALLBACK_FRAME_MS);
    };

    const armRvfc = () => {
      if (!active) return;
      if (typeof video.requestVideoFrameCallback !== "function") {
        startFallback();
        return;
      }
      cancelRvfc();
      const onVideoFrame = () => {
        rvfcHandle = 0;
        if (!active) return;
        stopFallback();
        frozenTicks = 0;
        reloadAttempts = 0;
        paintFrame();
        if (active) rvfcHandle = video.requestVideoFrameCallback(onVideoFrame);
      };
      rvfcHandle = video.requestVideoFrameCallback(onVideoFrame);
    };

    const reloadSource = () => {
      if (!active || reloadAttempts >= MAX_MEDIA_RELOADS) return;
      reloadAttempts += 1;
      frozenTicks = 0;
      lastPaintedTime = -1;
      loadedSourceRef.current = source;
      video.muted = true;
      video.src = source;
      video.load();
      void video.play().catch(() => undefined);
      armRvfc();
    };

    const ensurePlaying = () => {
      if (!active) return;
      if (video.error) {
        reloadSource();
        return;
      }
      if (video.ended) video.currentTime = 0;
      if (video.paused) void video.play().catch(() => undefined);
    };

    recoverPlaybackRef.current = () => {
      lastPaintedTime = -1;
      paintFrame();
      ensurePlaying();
      armRvfc();
    };

    if (loadedSourceRef.current !== source) {
      loadedSourceRef.current = source;
      video.muted = true;
      video.src = source;
      // Reset synchronously before play()/rVFC so an async load does not abort play().
      video.load();
    } else {
      paintFrame();
    }

    ensurePlaying();
    armRvfc();

    const onReady = () => {
      if (!active) return;
      paintFrame();
      ensurePlaying();
      if (rvfcHandle === 0) armRvfc();
    };
    const onPlaying = () => {
      if (!active) return;
      frozenTicks = 0;
      reloadAttempts = 0;
      if (rvfcHandle === 0) armRvfc();
    };
    const onUnexpectedPause = () => {
      if (!active) return;
      view.clearTimeout(pauseRetryTimer);
      pauseRetryTimer = view.setTimeout(() => {
        if (!active) return;
        ensurePlaying();
        if (rvfcHandle === 0) armRvfc();
      }, PAUSE_RETRY_MS);
    };
    const onError = () => {
      if (!active) return;
      reloadSource();
    };

    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("pause", onUnexpectedPause);
    video.addEventListener("ended", onUnexpectedPause);
    video.addEventListener("stalled", onUnexpectedPause);
    video.addEventListener("error", onError);

    const watchdog = view.setInterval(() => {
      if (!active || renderer.isContextLost()) return;
      if (video.error) {
        reloadSource();
        return;
      }
      if (video.paused || video.ended) {
        ensurePlaying();
        armRvfc();
        return;
      }
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      if (monitorTexture && lastPaintedTime >= 0 && !verifyFrame()) return;

      const now = performance.now();
      const currentTime = video.currentTime;
      const timeAdvanced = currentTime !== lastObservedTime;
      lastObservedTime = currentTime;

      if (now - lastFrameAt < PLAYBACK_WATCHDOG_MS - 100) {
        frozenTicks = 0;
        return;
      }

      if (timeAdvanced || currentTime !== lastPaintedTime) {
        frozenTicks = 0;
        paintFrame();
        armRvfc();
        startFallback();
        return;
      }

      if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;

      frozenTicks += 1;
      if (frozenTicks === 1) {
        video.currentTime = currentTime;
        void video.play().catch(() => undefined);
        armRvfc();
      } else {
        reloadSource();
      }
    }, PLAYBACK_WATCHDOG_MS);

    return () => {
      active = false;
      recoverPlaybackRef.current = null;
      view.clearInterval(watchdog);
      view.clearTimeout(pauseRetryTimer);
      stopFallback();
      cancelRvfc();
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("pause", onUnexpectedPause);
      video.removeEventListener("ended", onUnexpectedPause);
      video.removeEventListener("stalled", onUnexpectedPause);
      video.removeEventListener("error", onError);
    };
  }, [source, playing, view, mode]);

  return (
    <>
      {!ready && (
        <span className="pointer-events-none absolute inset-0 block size-full">
          <img src={poster} alt="" />
        </span>
      )}
      <canvas
        key={mode}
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
  const view = useOwnerWindow();
  const videoRef = useRef<HTMLVideoElement>(null);
  const loadedRef = useRef<{ source: Blob | string; url: string; objectUrl: string | null } | null>(
    null,
  );
  const [readySource, setReadySource] = useState<Blob | string | null>(null);
  const ready = readySource === source;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Synchronizes the reused video element's source and recovers from stalls without tearing down the decoder on pause.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!playing) {
      video.pause();
      return;
    }

    let active = true;
    let pauseRetryTimer = 0;
    let lastObservedTime = video.currentTime;
    let frozenTicks = 0;
    let reloadAttempts = 0;

    const current = loadedRef.current;
    let url = current?.url ?? "";
    if (current?.source !== source) {
      if (current?.objectUrl) URL.revokeObjectURL(current.objectUrl);
      let objectUrl: string | null = null;
      if (typeof source === "string") {
        url = source;
      } else {
        objectUrl = URL.createObjectURL(source);
        url = objectUrl;
      }
      loadedRef.current = { source, url, objectUrl };
      video.muted = true;
      video.src = url;
      video.load();
    } else if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      setReadySource(source);
    }

    const reloadSource = () => {
      if (!active || reloadAttempts >= MAX_MEDIA_RELOADS || !url) return;
      reloadAttempts += 1;
      frozenTicks = 0;
      video.muted = true;
      video.src = url;
      video.load();
      void video.play().catch(() => undefined);
    };

    const ensurePlaying = () => {
      if (!active) return;
      if (video.error) {
        reloadSource();
        return;
      }
      if (video.ended) video.currentTime = 0;
      if (video.paused) void video.play().catch(() => undefined);
    };

    ensurePlaying();

    const onReady = () => {
      if (!active) return;
      if (loadedRef.current?.source === source) setReadySource(source);
      ensurePlaying();
    };
    const onPlaying = () => {
      if (!active) return;
      frozenTicks = 0;
      reloadAttempts = 0;
    };
    const onUnexpectedPause = () => {
      if (!active) return;
      view.clearTimeout(pauseRetryTimer);
      pauseRetryTimer = view.setTimeout(() => {
        if (active) ensurePlaying();
      }, PAUSE_RETRY_MS);
    };
    const onError = () => {
      if (active) reloadSource();
    };

    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("pause", onUnexpectedPause);
    video.addEventListener("ended", onUnexpectedPause);
    video.addEventListener("stalled", onUnexpectedPause);
    video.addEventListener("error", onError);

    const watchdog = view.setInterval(() => {
      if (!active) return;
      if (video.error) {
        reloadSource();
        return;
      }
      if (video.paused || video.ended) {
        ensurePlaying();
        return;
      }
      if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
      const currentTime = video.currentTime;
      if (currentTime !== lastObservedTime) {
        lastObservedTime = currentTime;
        frozenTicks = 0;
        return;
      }
      frozenTicks += 1;
      if (frozenTicks === 1) {
        video.currentTime = currentTime;
        void video.play().catch(() => undefined);
      } else {
        reloadSource();
      }
    }, PLAYBACK_WATCHDOG_MS);

    return () => {
      active = false;
      view.clearInterval(watchdog);
      view.clearTimeout(pauseRetryTimer);
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("pause", onUnexpectedPause);
      video.removeEventListener("ended", onUnexpectedPause);
      video.removeEventListener("stalled", onUnexpectedPause);
      video.removeEventListener("error", onError);
    };
  }, [source, playing, view]);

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
      />
    </>
  );
}

function animationSource(portrait: Portrait | BuiltInPortrait) {
  if (portrait.video !== undefined) return portrait.video;
  return portrait.frames ?? portrait.url;
}

function AnimatedPortrait({
  portrait,
  wide,
  desktop,
}: {
  portrait: Portrait | BuiltInPortrait;
  wide: boolean;
  desktop: boolean;
}) {
  const view = useOwnerWindow();
  const hiddenThread = use(HiddenThreadContext);
  const mainWindowHidden = usePortraits((state) => state.desktopOpen && view === window);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const visible = useSyncExternalStore(
    (notify) => subscribeDocumentActivity(notify, view),
    () => getDocumentActivity(view).visible,
  );
  const target = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(false);
  const [activated, setActivated] = useState(false);
  const [frame, setFrame] = useState(0);
  const source = animationSource(portrait);
  const [shown, setShown] = useState({ source, preview: portrait.preview, wide });
  const [leaving, setLeaving] = useState<typeof shown | null>(null);
  const [version, setVersion] = useState(0);
  // The desktop portrait fills its own window. The opener's viewport can be entirely hidden.
  const playing =
    visible && !reduced && (desktop || (inView && !hiddenThread && !mainWindowHidden));
  if (playing && !activated) setActivated(true);
  if (reduced && activated) setActivated(false);
  if (shown.source !== source) {
    setLeaving(playing ? shown : null);
    setShown({ source, preview: portrait.preview, wide });
    setVersion((count) => count + 1);
  } else if (!playing && leaving !== null) {
    setLeaving(null);
  }
  const frames = "frames" in portrait ? portrait.frames : undefined;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Tracks whether the portrait is inside the viewport so off-screen animations pause.
  useEffect(() => {
    const node = target.current;
    if (desktop || !node?.ownerDocument.defaultView) return;
    const observer = new node.ownerDocument.defaultView.IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry) setInView(entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [desktop]);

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
          <img src={leaving.preview} alt="" />
        </span>
      ) : null}
      <span
        className="relative block size-full"
        data-companion-portrait-state={enterState}
        data-companion-wide={wide || undefined}
      >
        {!activated ? (
          <img src={portrait.preview} alt="" />
        ) : portrait.video !== undefined ? (
          "packedAlpha" in portrait ? (
            <PackedAlphaPortraitVideo
              source={portrait.video}
              poster={portrait.preview}
              playing={playing}
            />
          ) : (
            <PortraitVideo source={portrait.video} poster={portrait.preview} playing={playing} />
          )
        ) : (
          <img src={frames?.[frame] ?? portrait.url} alt="" />
        )}
      </span>
    </span>
  );
}

export function Face({ action, name, size, full, frameless, animate, identity }: FaceProps) {
  const { key, id } = identity ?? use(PortraitContext);
  const environmentId = parsePortraitKey(key)?.environmentId;
  const custom = usePortraits(
    (library) => library.images[key]?.[action] ?? library.images[key]?.idle,
  );
  const catalog = useCompanionPacks((state) =>
    environmentId ? state.catalogs[environmentId] : undefined,
  );
  const placeholder = !custom && !isBuiltInCompanionId(id) && id !== "legacy";
  const preset = (isBuiltInCompanionId(id) ? builtInPortraits[id] : defaults)[action];
  const packTarget =
    !custom && animate && isBuiltInCompanionId(id)
      ? resolveBuiltInPackTarget(catalog, id, action, !!frameless)
      : null;
  const packKey = packTarget ? packFileCacheKey(packTarget) : null;
  const packVideo = useCompanionPacks((state) => (packKey ? state.blobUrls[packKey] : undefined));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loads the installed animation pack MP4 from Cache Storage or the server into a local object URL.
  useEffect(() => {
    if (!environmentId || !packTarget || packVideo) return;
    void ensurePackFileLoaded(environmentId, packTarget);
  }, [environmentId, packTarget, packVideo]);

  const builtInVideo = packVideo ?? preset.bundledVideo;
  const portrait: Portrait | BuiltInPortrait | null =
    custom ??
    (builtInVideo
      ? { video: builtInVideo, preview: preset.preview, packedAlpha: true as const }
      : null);
  const wide = preset === laptop || preset === defaults.waiting;
  const pose = custom
    ? "custom"
    : id === HARE_COMPANION_ID || id === IBUKI_COMPANION_ID
      ? id
      : wide
        ? "wide"
        : "standard";
  const resolvedSize = size ?? 28;
  const mode = frameless ? "figure" : resolvedSize <= 32 ? "small" : full ? "full" : "avatar";
  const style = frameless
    ? size !== undefined
      ? ({ "--companion-figure-height": `${size}px` } as CSSProperties)
      : undefined
    : { width: resolvedSize, height: resolvedSize };
  return (
    <span data-companion-portrait={mode} data-pose={pose} style={style} aria-hidden="true">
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
      ) : animate && portrait ? (
        <AnimatedPortrait
          portrait={portrait}
          wide={pose === "wide"}
          desktop={animate === "desktop"}
        />
      ) : (
        <img src={portrait?.preview ?? preset.preview} alt={name} />
      )}
    </span>
  );
}
