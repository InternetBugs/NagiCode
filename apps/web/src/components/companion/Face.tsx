import {
  HARE_COMPANION_ID,
  IBUKI_COMPANION_ID,
  IROHA_COMPANION_ID,
  MARI_COMPANION_ID,
  isBuiltInCompanionId,
} from "@t3tools/contracts";
import { use, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { getDocumentActivity, subscribeDocumentActivity } from "~/lib/documentActivity";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { HiddenThreadContext } from "../chat/backgroundThread";
import { PortraitContext, usePortraits, type Action, type Portrait } from "./portraits";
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
import hareIdleVideo from "./hare/idle.mp4";
import hareIdlePoster from "./hare/idle.webp";
import hareLargeIdleVideo from "./hare/large/idle.mp4";
import hareLargeIdlePoster from "./hare/large/idle.webp";
import hareTabletVideo from "./hare/tablet.mp4";
import hareTabletPoster from "./hare/tablet.webp";
import hareLargeTabletVideo from "./hare/large/tablet.mp4";
import hareLargeTabletPoster from "./hare/large/tablet.webp";
import hareThinkingVideo from "./hare/thinking.mp4";
import hareThinkingPoster from "./hare/thinking.webp";
import hareLargeThinkingVideo from "./hare/large/thinking.mp4";
import hareLargeThinkingPoster from "./hare/large/thinking.webp";
import hareWaitingVideo from "./hare/waiting.mp4";
import hareWaitingPoster from "./hare/waiting.webp";
import hareLargeWaitingVideo from "./hare/large/waiting.mp4";
import hareLargeWaitingPoster from "./hare/large/waiting.webp";
import hareSuccessVideo from "./hare/success.mp4";
import hareSuccessPoster from "./hare/success.webp";
import hareLargeSuccessVideo from "./hare/large/success.mp4";
import hareLargeSuccessPoster from "./hare/large/success.webp";
import hareFailedVideo from "./hare/failed.mp4";
import hareFailedPoster from "./hare/failed.webp";
import hareLargeFailedVideo from "./hare/large/failed.mp4";
import hareLargeFailedPoster from "./hare/large/failed.webp";
import hareHappyVideo from "./hare/happy.mp4";
import hareHappyPoster from "./hare/happy.webp";
import hareLargeHappyVideo from "./hare/large/happy.mp4";
import hareLargeHappyPoster from "./hare/large/happy.webp";
import hareSleepyVideo from "./hare/sleepy.mp4";
import hareSleepyPoster from "./hare/sleepy.webp";
import hareLargeSleepyVideo from "./hare/large/sleepy.mp4";
import hareLargeSleepyPoster from "./hare/large/sleepy.webp";
import hareSleepingVideo from "./hare/sleeping.mp4";
import hareSleepingPoster from "./hare/sleeping.webp";
import hareLargeSleepingVideo from "./hare/large/sleeping.mp4";
import hareLargeSleepingPoster from "./hare/large/sleeping.webp";
import ibukiIdleVideo from "./ibuki/idle.mp4";
import ibukiIdlePoster from "./ibuki/idle.webp";
import ibukiLargeIdleVideo from "./ibuki/large/idle.mp4";
import ibukiLargeIdlePoster from "./ibuki/large/idle.webp";
import ibukiThinkingVideo from "./ibuki/thinking.mp4";
import ibukiThinkingPoster from "./ibuki/thinking.webp";
import ibukiLargeThinkingVideo from "./ibuki/large/thinking.mp4";
import ibukiLargeThinkingPoster from "./ibuki/large/thinking.webp";
import ibukiBoardVideo from "./ibuki/board.mp4";
import ibukiBoardPoster from "./ibuki/board.webp";
import ibukiLargeBoardVideo from "./ibuki/large/board.mp4";
import ibukiLargeBoardPoster from "./ibuki/large/board.webp";
import ibukiSuccessVideo from "./ibuki/success.mp4";
import ibukiSuccessPoster from "./ibuki/success.webp";
import ibukiLargeSuccessVideo from "./ibuki/large/success.mp4";
import ibukiLargeSuccessPoster from "./ibuki/large/success.webp";
import ibukiFailedVideo from "./ibuki/failed.mp4";
import ibukiFailedPoster from "./ibuki/failed.webp";
import ibukiLargeFailedVideo from "./ibuki/large/failed.mp4";
import ibukiLargeFailedPoster from "./ibuki/large/failed.webp";
import ibukiHappyVideo from "./ibuki/happy.mp4";
import ibukiHappyPoster from "./ibuki/happy.webp";
import ibukiLargeHappyVideo from "./ibuki/large/happy.mp4";
import ibukiLargeHappyPoster from "./ibuki/large/happy.webp";
import ibukiWaitingVideo from "./ibuki/waiting.mp4";
import ibukiWaitingPoster from "./ibuki/waiting.webp";
import ibukiLargeWaitingVideo from "./ibuki/large/waiting.mp4";
import ibukiLargeWaitingPoster from "./ibuki/large/waiting.webp";
import ibukiSleepyVideo from "./ibuki/sleepy.mp4";
import ibukiSleepyPoster from "./ibuki/sleepy.webp";
import ibukiLargeSleepyVideo from "./ibuki/large/sleepy.mp4";
import ibukiLargeSleepyPoster from "./ibuki/large/sleepy.webp";
import ibukiSleepingVideo from "./ibuki/sleeping.mp4";
import ibukiSleepingPoster from "./ibuki/sleeping.webp";
import ibukiLargeSleepingVideo from "./ibuki/large/sleeping.mp4";
import ibukiLargeSleepingPoster from "./ibuki/large/sleeping.webp";
import mariIdleVideo from "./mari/idle.mp4";
import mariIdlePoster from "./mari/idle.webp";
import mariLargeIdleVideo from "./mari/large/idle.mp4";
import mariLargeIdlePoster from "./mari/large/idle.webp";
import mariThinkingVideo from "./mari/thinking.mp4";
import mariThinkingPoster from "./mari/thinking.webp";
import mariLargeThinkingVideo from "./mari/large/thinking.mp4";
import mariLargeThinkingPoster from "./mari/large/thinking.webp";
import mariBookVideo from "./mari/book.mp4";
import mariBookPoster from "./mari/book.webp";
import mariLargeBookVideo from "./mari/large/book.mp4";
import mariLargeBookPoster from "./mari/large/book.webp";
import mariBoardVideo from "./mari/board.mp4";
import mariBoardPoster from "./mari/board.webp";
import mariLargeBoardVideo from "./mari/large/board.mp4";
import mariLargeBoardPoster from "./mari/large/board.webp";
import mariWaitingVideo from "./mari/waiting.mp4";
import mariWaitingPoster from "./mari/waiting.webp";
import mariLargeWaitingVideo from "./mari/large/waiting.mp4";
import mariLargeWaitingPoster from "./mari/large/waiting.webp";
import mariSuccessVideo from "./mari/success.mp4";
import mariSuccessPoster from "./mari/success.webp";
import mariLargeSuccessVideo from "./mari/large/success.mp4";
import mariLargeSuccessPoster from "./mari/large/success.webp";
import mariFailedVideo from "./mari/failed.mp4";
import mariFailedPoster from "./mari/failed.webp";
import mariLargeFailedVideo from "./mari/large/failed.mp4";
import mariLargeFailedPoster from "./mari/large/failed.webp";
import mariHappyVideo from "./mari/happy.mp4";
import mariHappyPoster from "./mari/happy.webp";
import mariLargeHappyVideo from "./mari/large/happy.mp4";
import mariLargeHappyPoster from "./mari/large/happy.webp";
import mariSleepyVideo from "./mari/sleepy.mp4";
import mariSleepyPoster from "./mari/sleepy.webp";
import mariLargeSleepyVideo from "./mari/large/sleepy.mp4";
import mariLargeSleepyPoster from "./mari/large/sleepy.webp";
import mariSleepingVideo from "./mari/sleeping.mp4";
import mariSleepingPoster from "./mari/sleeping.webp";
import mariLargeSleepingVideo from "./mari/large/sleeping.mp4";
import mariLargeSleepingPoster from "./mari/large/sleeping.webp";

type BuiltInPortrait = { video: string; preview: string; packedAlpha: true };

function builtIn(video: string, preview: string, largeVideo: string, largePreview: string) {
  return {
    compact: { video, preview, packedAlpha: true as const },
    figure: { video: largeVideo, preview: largePreview, packedAlpha: true as const },
  };
}

const tablet = builtIn(
  hareTabletVideo,
  hareTabletPoster,
  hareLargeTabletVideo,
  hareLargeTabletPoster,
);
const harePortraits = {
  idle: builtIn(hareIdleVideo, hareIdlePoster, hareLargeIdleVideo, hareLargeIdlePoster),
  thinking: builtIn(
    hareThinkingVideo,
    hareThinkingPoster,
    hareLargeThinkingVideo,
    hareLargeThinkingPoster,
  ),
  reading: tablet,
  coding: tablet,
  searching: tablet,
  running: tablet,
  waiting: builtIn(
    hareWaitingVideo,
    hareWaitingPoster,
    hareLargeWaitingVideo,
    hareLargeWaitingPoster,
  ),
  success: builtIn(
    hareSuccessVideo,
    hareSuccessPoster,
    hareLargeSuccessVideo,
    hareLargeSuccessPoster,
  ),
  failed: builtIn(hareFailedVideo, hareFailedPoster, hareLargeFailedVideo, hareLargeFailedPoster),
  happy: builtIn(hareHappyVideo, hareHappyPoster, hareLargeHappyVideo, hareLargeHappyPoster),
  sleepy: builtIn(hareSleepyVideo, hareSleepyPoster, hareLargeSleepyVideo, hareLargeSleepyPoster),
  sleeping: builtIn(
    hareSleepingVideo,
    hareSleepingPoster,
    hareLargeSleepingVideo,
    hareLargeSleepingPoster,
  ),
} satisfies Record<Action, ReturnType<typeof builtIn>>;

const board = builtIn(
  ibukiBoardVideo,
  ibukiBoardPoster,
  ibukiLargeBoardVideo,
  ibukiLargeBoardPoster,
);
const ibukiPortraits = {
  idle: builtIn(ibukiIdleVideo, ibukiIdlePoster, ibukiLargeIdleVideo, ibukiLargeIdlePoster),
  thinking: builtIn(
    ibukiThinkingVideo,
    ibukiThinkingPoster,
    ibukiLargeThinkingVideo,
    ibukiLargeThinkingPoster,
  ),
  reading: board,
  coding: board,
  searching: board,
  running: board,
  success: builtIn(
    ibukiSuccessVideo,
    ibukiSuccessPoster,
    ibukiLargeSuccessVideo,
    ibukiLargeSuccessPoster,
  ),
  failed: builtIn(
    ibukiFailedVideo,
    ibukiFailedPoster,
    ibukiLargeFailedVideo,
    ibukiLargeFailedPoster,
  ),
  happy: builtIn(ibukiHappyVideo, ibukiHappyPoster, ibukiLargeHappyVideo, ibukiLargeHappyPoster),
  waiting: builtIn(
    ibukiWaitingVideo,
    ibukiWaitingPoster,
    ibukiLargeWaitingVideo,
    ibukiLargeWaitingPoster,
  ),
  sleepy: builtIn(
    ibukiSleepyVideo,
    ibukiSleepyPoster,
    ibukiLargeSleepyVideo,
    ibukiLargeSleepyPoster,
  ),
  sleeping: builtIn(
    ibukiSleepingVideo,
    ibukiSleepingPoster,
    ibukiLargeSleepingVideo,
    ibukiLargeSleepingPoster,
  ),
} satisfies Record<Action, ReturnType<typeof builtIn>>;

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

const mariBook = builtIn(mariBookVideo, mariBookPoster, mariLargeBookVideo, mariLargeBookPoster);
const mariBoard = builtIn(
  mariBoardVideo,
  mariBoardPoster,
  mariLargeBoardVideo,
  mariLargeBoardPoster,
);
const mariPortraits = {
  idle: builtIn(mariIdleVideo, mariIdlePoster, mariLargeIdleVideo, mariLargeIdlePoster),
  thinking: builtIn(
    mariThinkingVideo,
    mariThinkingPoster,
    mariLargeThinkingVideo,
    mariLargeThinkingPoster,
  ),
  reading: mariBook,
  coding: mariBoard,
  searching: mariBook,
  running: mariBoard,
  waiting: builtIn(
    mariWaitingVideo,
    mariWaitingPoster,
    mariLargeWaitingVideo,
    mariLargeWaitingPoster,
  ),
  success: builtIn(
    mariSuccessVideo,
    mariSuccessPoster,
    mariLargeSuccessVideo,
    mariLargeSuccessPoster,
  ),
  failed: builtIn(mariFailedVideo, mariFailedPoster, mariLargeFailedVideo, mariLargeFailedPoster),
  happy: builtIn(mariHappyVideo, mariHappyPoster, mariLargeHappyVideo, mariLargeHappyPoster),
  sleepy: builtIn(mariSleepyVideo, mariSleepyPoster, mariLargeSleepyVideo, mariLargeSleepyPoster),
  sleeping: builtIn(
    mariSleepingVideo,
    mariSleepingPoster,
    mariLargeSleepingVideo,
    mariLargeSleepingPoster,
  ),
} satisfies Record<Action, ReturnType<typeof builtIn>>;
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
  const [readySource, setReadySource] = useState<string | null>(null);
  const ready = readySource === source;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Owns the WebGL context and releases both GPU resources and the decoder on unmount.
  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const renderer = canvas
      ? createPackedAlphaRenderer(canvas, {
          onLost: () => setReadySource(null),
          onRestored: () => {
            const loaded = loadedSourceRef.current;
            if (video && loaded !== null && rendererRef.current?.draw(video)) {
              setReadySource(loaded);
            }
            recoverPlaybackRef.current?.();
          },
        })
      : null;
    rendererRef.current = renderer;
    return () => {
      recoverPlaybackRef.current = null;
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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Drives hardware-decoded playback, WebGL draws, and stall recovery without tearing down the decoder on pause.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !rendererRef.current) return;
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

    const paintFrame = () => {
      if (!active) return false;
      if (loadedSourceRef.current === source && rendererRef.current?.draw(video)) {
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
      if (!active || rendererRef.current?.isContextLost()) return;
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
  const custom = usePortraits(
    (library) => library.images[key]?.[action] ?? library.images[key]?.idle,
  );
  const placeholder = !custom && !isBuiltInCompanionId(id) && id !== "legacy";
  const preset = (isBuiltInCompanionId(id) ? builtInPortraits[id] : defaults)[action];
  const portrait = custom ?? (frameless ? preset.figure : preset.compact);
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
      ) : animate ? (
        <AnimatedPortrait
          portrait={portrait}
          wide={pose === "wide"}
          desktop={animate === "desktop"}
        />
      ) : (
        <img src={portrait.preview} alt={name} />
      )}
    </span>
  );
}
