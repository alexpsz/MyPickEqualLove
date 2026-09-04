"use client";

import { useEffect, useMemo } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import type { Picks, PickSlot } from "../schema/music";
import { getPreviewMedia } from "../utils/previewMedia";
import { usePreviewAudio } from "./PreviewAudioProvider";

export default function Top10PreviewQueue({
  slots,
  picks,
}: {
  slots: PickSlot[];
  picks: Picks;
}) {
  const { t } = useLocale();
  const {
    queue,
    playingSongId,
    status,
    elapsed,
    failedSongIds,
    startQueue,
    moveQueue,
    pauseResume,
    stop,
  } = usePreviewAudio();
  const entries = useMemo(
    () =>
      slots
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .flatMap((slot, index) =>
          picks[slot.id] ? [{ song: picks[slot.id], rank: index + 1 }] : [],
        ),
    [slots, picks],
  );
  const selectionKey = JSON.stringify(
    entries.map(({ song, rank }) => [rank, song.id]),
  );
  // A changed ranking invalidates the explicitly started session, including paused audio.
  useEffect(() => () => stop(), [selectionKey, stop]);
  const available = entries.filter(
    ({ song }) => getPreviewMedia(song.id) && !failedSongIds.has(song.id),
  );
  const skipped = entries.filter(
    ({ song }) => !getPreviewMedia(song.id) || failedSongIds.has(song.id),
  );
  const active =
    queue.length > 0
      ? entries.find(({ song }) => song.id === playingSongId)
      : undefined;
  const activeIndex = available.findIndex(
    ({ song }) => song.id === active?.song.id,
  );
  const media = active ? getPreviewMedia(active.song.id) : undefined;
  return (
    <section
      aria-labelledby="top10-preview-title"
      className="my-4 rounded-2xl border border-[var(--line)] bg-[var(--chrome-surface)] p-4"
      data-top10-preview-queue
    >
      <h2 id="top10-preview-title" className="text-base font-semibold">
        {t("previewQueue.title")}
      </h2>
      <p className="mt-1 text-sm">{t("previewQueue.hint")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {active ? (
          <>
            <button
              type="button"
              className="official-button min-h-11"
              disabled={activeIndex <= 0}
              onClick={() => moveQueue(-1)}
            >
              {t("previewQueue.previous")}
            </button>
            <button
              type="button"
              className="official-button official-button-primary min-h-11"
              onClick={pauseResume}
            >
              {t(
                status === "paused"
                  ? "previewQueue.resume"
                  : "previewQueue.pause",
              )}
            </button>
            <button
              type="button"
              className="official-button min-h-11"
              disabled={activeIndex >= available.length - 1}
              onClick={() => moveQueue(1)}
            >
              {t("previewQueue.next")}
            </button>
            <button
              type="button"
              className="official-button min-h-11"
              onClick={stop}
            >
              {t("previewQueue.stop")}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="official-button official-button-primary min-h-11"
            disabled={available.length === 0}
            onClick={() => startQueue(entries.map(({ song }) => song.id))}
          >
            {t("previewQueue.start")}
          </button>
        )}
      </div>
      <p role="status" className="mt-3 break-words text-sm">
        {active
          ? t(
              status === "paused"
                ? "previewQueue.paused"
                : status === "loading"
                  ? "previewQueue.loading"
                  : "previewQueue.current",
              { rank: active.rank, title: active.song.title.ja },
            )
          : t(queue.length ? "previewQueue.finished" : "previewQueue.ready", {
              count: available.length,
            })}
      </p>
      {active ? (
        <div className="mt-2 flex items-center gap-3">
          <progress
            aria-label={t("previewQueue.progress")}
            max={30}
            value={elapsed}
            className="h-2 min-w-0 flex-1 accent-[var(--project-accent)]"
          />
          <span className="text-xs tabular-nums">
            {Math.floor(elapsed)} / 30 s
          </span>
        </div>
      ) : null}
      {skipped.length > 0 ? (
        <p className="mt-2 break-words text-sm" role="status">
          {t("previewQueue.skipped", { count: skipped.length })}{" "}
          {skipped
            .map(({ song, rank }) => `#${rank} ${song.title.ja}`)
            .join(" · ")}
        </p>
      ) : null}
      {media ? (
        <a
          className="mt-2 inline-block min-h-11 py-3 text-sm underline"
          href={media.trackViewUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("songDetail.preview.attribution")} · {t("songDetail.appleMusic")}
        </a>
      ) : null}
    </section>
  );
}
