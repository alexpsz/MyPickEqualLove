"use client";
import { useState } from "react";
import { PROJECT_ID } from "../config/project";
import { useLocale } from "../i18n/LocaleProvider";
import { expressionText, type ExpressionKey } from "../i18n/expression";
import {
  BOOKMARK_NOTE_LIMIT,
  MAX_VIDEO_SECONDS,
  currentVideoCueUrl,
  parseSongBookmark,
} from "../utils/guideDocument";
import { getPrimaryOfficialMediaLink } from "../utils/officialMedia";
import { useExpressionLibrary } from "./useExpressionLibrary";

export default function SongMoments({ songId }: { songId: string }) {
  const { locale } = useLocale();
  const text = (key: ExpressionKey) => expressionText(locale, key);
  const library = useExpressionLibrary();
  const [seconds, setSeconds] = useState("0");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<ExpressionKey | null>(null);
  const source = getPrimaryOfficialMediaLink(songId)?.sourceUrl;
  const bookmarks =
    library.loaded?.document.bookmarks.filter(
      (item) => item.songId === songId,
    ) ?? [];
  const save = () => {
    const now = new Date().toISOString();
    const bookmark = parseSongBookmark(
      {
        id: crypto.randomUUID(),
        projectId: PROJECT_ID,
        songId,
        videoId: source?.slice(-11),
        seconds: Number(seconds),
        privateNote: note,
        createdAt: now,
        updatedAt: now,
      },
      PROJECT_ID,
    );
    if (!seconds.trim() || !bookmark || !source) {
      setStatus("invalidMoment");
      return;
    }
    const ok = library.mutate((document) => ({
      ...document,
      bookmarks: [...document.bookmarks, bookmark],
    }));
    setStatus(ok ? "saved" : "failed");
    if (ok) setNote("");
  };
  return (
    <section className="official-panel mt-4 grid gap-3 p-4">
      <h3 className="font-semibold">{text("moments")}</h3>
      {source ? (
        <>
          <label className="grid gap-1 text-sm">
            {text("seconds")}
            <input
              type="number"
              min={0}
              max={MAX_VIDEO_SECONDS}
              step={1}
              value={seconds}
              onChange={(event) => setSeconds(event.target.value)}
              className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3"
            />
          </label>
          <label className="grid gap-1 text-sm">
            {text("privateNote")}
            <textarea
              value={note}
              maxLength={BOOKMARK_NOTE_LIMIT}
              onChange={(event) => setNote(event.target.value)}
              className="min-h-20 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-3"
            />
          </label>
          <p className="text-xs text-[var(--muted)]">{text("duration")}</p>
          <button
            type="button"
            className="official-button min-h-11"
            disabled={!library.writable}
            onClick={save}
          >
            {text("save")}
          </button>
        </>
      ) : (
        <p className="text-sm text-[var(--muted)]">{text("noVideo")}</p>
      )}
      {!bookmarks.length ? (
        <p className="text-sm text-[var(--muted)]">{text("noMoments")}</p>
      ) : (
        bookmarks.map((bookmark) => {
          const url = currentVideoCueUrl(songId, bookmark, source);
          return (
            <div
              key={bookmark.id}
              className="grid gap-2 border-t border-[var(--line)] pt-3"
            >
              <p className="whitespace-pre-wrap break-words text-sm">
                {bookmark.seconds}s · {bookmark.privateNote}
              </p>
              {url ? (
                <a
                  className="official-button min-h-11"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {text("watch")}
                </a>
              ) : (
                <p className="text-sm text-[var(--muted)]">
                  {text("staleVideo")}
                </p>
              )}
              <button
                type="button"
                className="official-button min-h-11"
                disabled={!library.writable}
                onClick={() => {
                  if (window.confirm(text("confirmDelete")))
                    setStatus(
                      library.mutate((document) => ({
                        ...document,
                        bookmarks: document.bookmarks.filter(
                          (item) => item.id !== bookmark.id,
                        ),
                      }))
                        ? "saved"
                        : "failed",
                    );
                }}
              >
                {text("delete")}
              </button>
            </div>
          );
        })
      )}
      {(!library.writable && library.loaded) || library.conflict ? (
        <div>
          <p role="alert">{text("failed")}</p>
          <button
            type="button"
            className="official-button min-h-11"
            onClick={library.reload}
          >
            {text("reload")}
          </button>
        </div>
      ) : null}
      {status ? (
        <p role="status" className="text-sm">
          {text(status)}
        </p>
      ) : null}
    </section>
  );
}
