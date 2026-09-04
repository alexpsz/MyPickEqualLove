"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getPreviewMedia } from "../utils/previewMedia";

export type PreviewAudioStatus =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "error";

interface PreviewAudioContextValue {
  playingSongId: string | null;
  status: PreviewAudioStatus;
  failedSongIds: ReadonlySet<string>;
  toggle: (songId: string) => void;
  stop: () => void;
  queue: readonly string[];
  elapsed: number;
  startQueue: (songIds: readonly string[]) => void;
  moveQueue: (direction: -1 | 1) => void;
  pauseResume: () => void;
}

interface ActivePreview {
  songId: string;
  generation: number;
}

const PreviewAudioContext = createContext<PreviewAudioContextValue | null>(
  null,
);

export default function PreviewAudioProvider({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activePreviewRef = useRef<ActivePreview | null>(null);
  const removeListenersRef = useRef<(() => void) | null>(null);
  const generationRef = useRef(0);
  const wantsPlaybackRef = useRef(false);
  const queueRef = useRef<readonly string[]>([]);
  const [queue, setQueue] = useState<readonly string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const failedSongIdsRef = useRef<ReadonlySet<string>>(new Set());
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);
  const [status, setStatus] = useState<PreviewAudioStatus>("idle");
  const [failedSongIds, setFailedSongIds] = useState<ReadonlySet<string>>(
    new Set(),
  );

  const stop = useCallback(() => {
    wantsPlaybackRef.current = false;
    queueRef.current = [];
    setQueue([]);
    setElapsed(0);
    generationRef.current += 1;
    activePreviewRef.current = null;
    removeListenersRef.current?.();
    removeListenersRef.current = null;

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }

    setPlayingSongId(null);
    setStatus("idle");
  }, []);

  const play = useCallback(function playSong(songId: string, autoplay = true) {
    const media = getPreviewMedia(songId);
    if (!media || failedSongIdsRef.current.has(songId)) return;
    wantsPlaybackRef.current = autoplay;

    const generation = generationRef.current + 1;
    generationRef.current = generation;
    activePreviewRef.current = { songId, generation };
    removeListenersRef.current?.();
    removeListenersRef.current = null;

    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.preload = "none";
    audio.pause();
    audio.removeAttribute("src");
    audio.load();

    const isCurrent = () =>
      activePreviewRef.current?.songId === songId &&
      activePreviewRef.current.generation === generation;
    const removeListeners = () => {
      audio.removeEventListener("playing", handlePlaying);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
    };
    const clearCurrentSource = () => {
      removeListeners();
      if (removeListenersRef.current === removeListeners) {
        removeListenersRef.current = null;
      }
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      activePreviewRef.current = null;
      setPlayingSongId(null);
    };
    const markFailed = () => {
      if (!isCurrent()) return;
      clearCurrentSource();
      const nextFailedSongIds = new Set(failedSongIdsRef.current);
      nextFailedSongIds.add(songId);
      failedSongIdsRef.current = nextFailedSongIds;
      setFailedSongIds(nextFailedSongIds);
      setStatus("error");
      const next = queueRef.current
        .slice(queueRef.current.indexOf(songId) + 1)
        .find((id) => !nextFailedSongIds.has(id));
      if (next && !document.hidden) playSong(next, wantsPlaybackRef.current);
    };
    function handlePlaying() {
      if (isCurrent() && wantsPlaybackRef.current) setStatus("playing");
    }
    function handleEnded() {
      if (!isCurrent()) return;
      clearCurrentSource();
      setStatus("idle");
      const next = queueRef.current
        .slice(queueRef.current.indexOf(songId) + 1)
        .find((id) => !failedSongIdsRef.current.has(id));
      if (next && !document.hidden) playSong(next, wantsPlaybackRef.current);
    }
    function handleTimeUpdate() {
      if (!isCurrent()) return;
      setElapsed(Math.min(30, audio.currentTime));
      if (audio.currentTime >= 30) handleEnded();
    }
    function handleError() {
      markFailed();
    }

    audio.addEventListener("playing", handlePlaying);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    removeListenersRef.current = removeListeners;
    audio.src = media.previewUrl;

    setPlayingSongId(songId);
    setElapsed(0);
    setStatus(autoplay ? "loading" : "paused");
    if (!autoplay) return;

    try {
      const playResult = audio.play();
      void playResult.catch((error: unknown) => {
        if (!isCurrent()) return;
        if (!wantsPlaybackRef.current) return;
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          wantsPlaybackRef.current = false;
          setStatus("paused");
          return;
        }
        markFailed();
      });
    } catch {
      markFailed();
    }
  }, []);

  const toggle = useCallback(
    (songId: string) => {
      const wasActive = activePreviewRef.current?.songId === songId;
      stop();
      if (!wasActive) play(songId);
    },
    [play, stop],
  );

  const startQueue = useCallback(
    (songIds: readonly string[]) => {
      stop();
      const approved = songIds.filter(
        (id) => getPreviewMedia(id) && !failedSongIdsRef.current.has(id),
      );
      queueRef.current = approved;
      setQueue(approved);
      if (approved[0]) play(approved[0]);
    },
    [play, stop],
  );

  const moveQueue = useCallback(
    (direction: -1 | 1) => {
      const current = activePreviewRef.current?.songId;
      if (!current) return;
      const available = queueRef.current.filter(
        (id) => !failedSongIdsRef.current.has(id),
      );
      const next = available[available.indexOf(current) + direction];
      if (next) play(next, status !== "paused");
    },
    [play, status],
  );

  const pauseResume = useCallback(() => {
    const audio = audioRef.current;
    const active = activePreviewRef.current;
    if (!audio || !active) return;
    if (status !== "paused") {
      wantsPlaybackRef.current = false;
      audio.pause();
      setStatus("paused");
    } else {
      wantsPlaybackRef.current = true;
      setStatus("loading");
      void audio.play().catch(() => {
        if (activePreviewRef.current === active) {
          wantsPlaybackRef.current = false;
          setStatus("paused");
        }
      });
    }
  }, [status]);

  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, [stop]);

  useEffect(() => () => stop(), [pathname, stop]);

  const contextValue = useMemo<PreviewAudioContextValue>(
    () => ({
      playingSongId,
      status,
      failedSongIds,
      toggle,
      stop,
      queue,
      elapsed,
      startQueue,
      moveQueue,
      pauseResume,
    }),
    [
      failedSongIds,
      playingSongId,
      status,
      stop,
      toggle,
      queue,
      elapsed,
      startQueue,
      moveQueue,
      pauseResume,
    ],
  );

  return (
    <PreviewAudioContext.Provider value={contextValue}>
      {children}
    </PreviewAudioContext.Provider>
  );
}

export function usePreviewAudio() {
  const context = useContext(PreviewAudioContext);
  if (!context) {
    throw new Error("usePreviewAudio must be used within PreviewAudioProvider");
  }
  return context;
}
