"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { PROJECT_ID, PROJECT_THEME_COLOR } from "../config/project";
import { SONGS, SONGS_BY_ID } from "../data/songs";
import { useLocale } from "../i18n/LocaleProvider";
import { expressionText, type ExpressionKey } from "../i18n/expression";
import {
  GUIDE_NOTE_LIMIT,
  GUIDE_PATH,
  GUIDE_READ_PATH,
  GUIDE_TITLE_LIMIT,
  currentVideoCueUrl,
  decodeGuideFragment,
  encodeGuideFragment,
  parseGuideDocument,
  publicGuide,
  type GuideDocument,
  type GuidePublic,
  type GuideSong,
} from "../utils/guideDocument";
import { getPrimaryOfficialMediaLink } from "../utils/officialMedia";
import { creatorGuideExamples } from "../utils/creatorNextSteps";
import { getSongPagePath } from "../utils/songRoutes";
import AppTopBar from "./AppTopBar";
import ExpressionTaskLinks from "./ExpressionTaskLinks";
import OfficialMediaLinks, {
  PreviewMediaIconControl,
} from "./OfficialMediaLinks";
import { useExpressionLibrary } from "./useExpressionLibrary";

const lookupSong = (id: string) =>
  Object.hasOwn(SONGS_BY_ID, id) ? SONGS_BY_ID[id] : undefined;

function emptyGuide(): GuidePublic {
  return {
    version: 1,
    projectId: PROJECT_ID,
    title: "",
    songs: [],
    featuredSongId: "",
  };
}

export function GuideEditorPage() {
  const { locale, t } = useLocale();
  const text = (key: ExpressionKey) => expressionText(locale, key);
  const library = useExpressionLibrary();
  const [draft, setDraft] = useState<GuidePublic>(emptyGuide);
  const [editing, setEditing] = useState<{
    id: string;
    createdAt: string;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ExpressionKey | null>(null);
  const [disclose, setDisclose] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [preview, setPreview] = useState(false);
  const update = (next: GuidePublic) => {
    setDraft(next);
    setShareUrl("");
    setDisclose(false);
    setPreview(false);
    setStatus(null);
  };
  const newDraft = () => {
    setEditing(null);
    update(emptyGuide());
  };
  const examples = useMemo(() => creatorGuideExamples(SONGS), []);
  const save = () => {
    const now = new Date().toISOString();
    const document = parseGuideDocument(
      {
        ...draft,
        id: editing?.id ?? crypto.randomUUID(),
        createdAt: editing?.createdAt ?? now,
        updatedAt: now,
      },
      PROJECT_ID,
    );
    if (!document) {
      setStatus("invalid");
      return;
    }
    const ok = library.mutate((current) => ({
      ...current,
      guides: editing
        ? current.guides.map((item) =>
            item.id === editing.id ? document : item,
          )
        : [...current.guides, document],
    }));
    setStatus(ok ? "saved" : "failed");
    if (ok) setEditing({ id: document.id, createdAt: document.createdAt });
  };
  const changeSong = (index: number, entry: GuideSong) =>
    update({
      ...draft,
      songs: draft.songs.map((song, i) => (i === index ? entry : song)),
    });
  const move = (index: number, delta: number) => {
    const songs = [...draft.songs];
    [songs[index], songs[index + delta]] = [songs[index + delta], songs[index]];
    update({ ...draft, songs });
  };
  const results = SONGS.filter(
    (song) =>
      !draft.songs.some((entry) => entry.songId === song.id) &&
      `${song.title.ja} ${song.title.romaji}`
        .toLocaleLowerCase()
        .includes(query.toLocaleLowerCase()),
  ).slice(0, 12);
  return (
    <GuideShell>
      <h1 className="text-3xl font-semibold">{text("guides")}</h1>
      <p className="text-[var(--muted)]">{text("intro")}</p>
      <section className="official-panel grid gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-semibold">
            {editing ? text("edit") : text("new")}
          </h2>
          <button
            type="button"
            className="official-button min-h-11"
            onClick={newDraft}
          >
            {text("new")}
          </button>
        </div>
        <label className="grid gap-1 text-sm">
          {text("title")}
          <input
            className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3"
            value={draft.title}
            maxLength={GUIDE_TITLE_LIMIT}
            onChange={(event) =>
              update({ ...draft, title: event.target.value })
            }
          />
        </label>
        <ol className="grid gap-4">
          {draft.songs.map((entry, index) => {
            const song = lookupSong(entry.songId);
            const bookmarks =
              library.loaded?.document.bookmarks.filter(
                (item) => item.songId === entry.songId,
              ) ?? [];
            return (
              <li
                key={entry.songId}
                className="grid gap-3 rounded-xl border border-[var(--line)] p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-words font-semibold">
                    {index + 1}.{" "}
                    <span lang="ja">{song?.title?.ja ?? entry.songId}</span>
                  </span>
                  <div className="ml-auto flex gap-1">
                    <button
                      type="button"
                      aria-label={text("up")}
                      className="official-button min-h-11 min-w-11"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={text("down")}
                      className="official-button min-h-11 min-w-11"
                      disabled={index === draft.songs.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="official-button min-h-11"
                      onClick={() => {
                        const songs = draft.songs.filter(
                          (item) => item.songId !== entry.songId,
                        );
                        update({
                          ...draft,
                          songs,
                          featuredSongId:
                            draft.featuredSongId === entry.songId
                              ? (songs[0]?.songId ?? "")
                              : draft.featuredSongId,
                        });
                      }}
                    >
                      {text("remove")}
                    </button>
                  </div>
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="featured-song"
                    checked={draft.featuredSongId === entry.songId}
                    onChange={() =>
                      update({ ...draft, featuredSongId: entry.songId })
                    }
                  />
                  {text("featured")}
                </label>
                <label className="grid gap-1 text-sm">
                  {text("note")}
                  <textarea
                    className="min-h-20 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-3"
                    maxLength={GUIDE_NOTE_LIMIT}
                    value={entry.note ?? ""}
                    disabled={
                      !entry.note &&
                      draft.songs.filter((item) => item.note).length >= 3
                    }
                    onChange={(event) => {
                      const base = { ...entry };
                      delete base.note;
                      changeSong(index, {
                        ...base,
                        ...(event.target.value
                          ? { note: event.target.value }
                          : {}),
                      });
                    }}
                  />
                </label>
                {entry.videoCue ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span>{entry.videoCue.seconds}s</span>
                    <button
                      type="button"
                      className="official-button min-h-11"
                      onClick={() => {
                        const base = { ...entry };
                        delete base.videoCue;
                        changeSong(index, base);
                      }}
                    >
                      {text("clearCue")}
                    </button>
                  </div>
                ) : null}
                {bookmarks.map((bookmark) =>
                  currentVideoCueUrl(
                    entry.songId,
                    bookmark,
                    getPrimaryOfficialMediaLink(entry.songId)?.sourceUrl,
                  ) ? (
                    <button
                      key={bookmark.id}
                      type="button"
                      className="official-button min-h-11 text-left"
                      onClick={() =>
                        changeSong(index, {
                          ...entry,
                          videoCue: {
                            videoId: bookmark.videoId,
                            seconds: bookmark.seconds,
                          },
                        })
                      }
                    >
                      {bookmark.seconds}s · {text("cue")}
                    </button>
                  ) : null,
                )}
              </li>
            );
          })}
        </ol>
        {draft.songs.length < 5 ? (
          <div className="grid gap-2">
            <label className="grid gap-1 text-sm">
              {text("search")}
              <input
                className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              {results.map((song) => (
                <button
                  type="button"
                  key={song.id}
                  className="official-button min-h-11 justify-between text-left"
                  onClick={() =>
                    update({
                      ...draft,
                      songs: [...draft.songs, { songId: song.id }],
                      featuredSongId: draft.featuredSongId || song.id,
                    })
                  }
                >
                  <span lang="ja">{song.title.ja}</span>
                  <span>{text("add")}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="official-button official-button-primary min-h-11"
            disabled={!library.writable}
            onClick={save}
          >
            {text("save")}
          </button>
          <button
            type="button"
            className="official-button min-h-11"
            onClick={() => {
              if (!encodeGuideFragment(draft)) setStatus("invalid");
              else setPreview((value) => !value);
            }}
          >
            {text("preview")}
          </button>
        </div>
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={disclose}
            onChange={(event) => {
              setDisclose(event.target.checked);
              setShareUrl("");
            }}
          />
          {text("disclose")}
        </label>
        <button
          type="button"
          className="official-button min-h-11"
          disabled={!disclose}
          onClick={() => {
            const fragment = encodeGuideFragment(draft);
            if (!fragment) setStatus("invalid");
            else
              setShareUrl(
                `${window.location.origin}${GUIDE_READ_PATH}${fragment}`,
              );
          }}
        >
          {text("share")}
        </button>
        {shareUrl ? (
          <div className="grid gap-2">
            <textarea
              aria-label={text("share")}
              className="min-h-24 w-full break-all rounded-lg border border-[var(--line)] bg-[var(--paper)] p-3 text-sm"
              value={shareUrl}
              readOnly
              onFocus={(event) => event.target.select()}
            />
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="official-button min-h-11"
            >
              {text("read")}
            </a>
          </div>
        ) : null}
        {status ? <p role="status">{text(status)}</p> : null}
        {(!library.writable && library.loaded) || library.conflict ? (
          <div>
            <p role="alert">{text("failed")}</p>
            <button
              type="button"
              className="official-button min-h-11"
              onClick={() => {
                library.reload();
                newDraft();
              }}
            >
              {text("reload")}
            </button>
          </div>
        ) : null}
      </section>
      {preview ? <GuideReading guide={draft} /> : null}
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold">{text("local")}</h2>
        {!library.loaded?.document.guides.length ? (
          <p className="text-[var(--muted)]">{text("empty")}</p>
        ) : (
          library.loaded.document.guides.map((guide) => (
            <div
              key={guide.id}
              className="official-panel flex flex-wrap items-center gap-2 p-4"
            >
              <p className="min-w-0 flex-1 break-words font-medium">
                {guide.title}
              </p>
              <button
                type="button"
                className="official-button min-h-11"
                onClick={() => {
                  setEditing({ id: guide.id, createdAt: guide.createdAt });
                  update(publicGuide(guide));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                {text("edit")}
              </button>
              <button
                type="button"
                className="official-button min-h-11"
                disabled={!library.writable}
                onClick={() => {
                  if (window.confirm(text("confirmDelete"))) {
                    const ok = library.mutate((document) => ({
                      ...document,
                      guides: document.guides.filter(
                        (item) => item.id !== guide.id,
                      ),
                    }));
                    setStatus(ok ? "saved" : "failed");
                    if (ok && editing?.id === guide.id) newDraft();
                  }
                }}
              >
                {text("delete")}
              </button>
            </div>
          ))
        )}
      </section>
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold">{text("examples")}</h2>
        <p className="text-sm text-[var(--muted)]">{text("exampleNote")}</p>
        {examples.map((example) => (
          <button
            key={`${example.role}:${example.title}`}
            type="button"
            className="official-panel min-h-11 p-4 text-left"
            onClick={() => {
              setEditing(null);
              update({
                version: 1,
                projectId: PROJECT_ID,
                title: `${example.title} · ${t(`songDetail.${example.role}`)}`,
                songs: example.songs.slice(0, 5).map((songId) => ({ songId })),
                featuredSongId: example.songs[0],
              });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <span lang="ja">{example.title}</span> ·{" "}
            {t(`songDetail.${example.role}`)}
            <span className="mt-2 block text-sm text-[var(--muted)]">
              {example.songs
                .slice(0, 5)
                .map((id) => SONGS_BY_ID[id]?.title.ja)
                .join(" → ")}
            </span>
          </button>
        ))}
      </section>
    </GuideShell>
  );
}

export function GuideReaderPage() {
  const { locale } = useLocale();
  const text = (key: ExpressionKey) => expressionText(locale, key);
  const [guide, setGuide] = useState<GuidePublic | null>(null);
  const [status, setStatus] = useState<ExpressionKey | null>(null);
  const [copied, setCopied] = useState(false);
  const library = useExpressionLibrary();
  useEffect(() => {
    const read = () => {
      const parsed = decodeGuideFragment(window.location.hash, PROJECT_ID);
      setGuide(
        parsed &&
          parsed.songs.every((song) => Object.hasOwn(SONGS_BY_ID, song.songId))
          ? parsed
          : null,
      );
      setStatus(null);
      setCopied(false);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return (
    <GuideShell>
      {guide ? (
        <>
          <GuideReading guide={guide} />
          <button
            type="button"
            className="official-button min-h-11"
            disabled={!library.writable || copied}
            onClick={() => {
              const now = new Date().toISOString();
              const document: GuideDocument = {
                ...publicGuide(guide),
                id: crypto.randomUUID(),
                createdAt: now,
                updatedAt: now,
              };
              const ok = library.mutate((current) => ({
                ...current,
                guides: [...current.guides, document],
              }));
              setStatus(ok ? "saved" : "failed");
              setCopied(ok);
            }}
          >
            {text("copy")}
          </button>
        </>
      ) : (
        <p role="status">{text("invalidLink")}</p>
      )}
      {status ? <p role="status">{text(status)}</p> : null}
      {library.conflict ? (
        <button
          type="button"
          className="official-button min-h-11"
          onClick={library.reload}
        >
          {text("reload")}
        </button>
      ) : null}
      <Link className="official-button min-h-11" href={GUIDE_PATH}>
        {text("new")}
      </Link>
    </GuideShell>
  );
}

function GuideReading({ guide }: { guide: GuidePublic }) {
  const { locale } = useLocale();
  const text = (key: ExpressionKey) => expressionText(locale, key);
  return (
    <article className="grid gap-5">
      <h2 className="break-words text-3xl font-semibold">{guide.title}</h2>
      <button
        type="button"
        className="official-button min-h-11 w-fit"
        onClick={() =>
          document
            .getElementById(`song-${guide.featuredSongId}`)
            ?.scrollIntoView({ block: "start", behavior: "smooth" })
        }
      >
        {text("featured")} · {lookupSong(guide.featuredSongId)?.title.ja}
      </button>
      <ol className="grid gap-4">
        {guide.songs.map((entry, index) => {
          const song = lookupSong(entry.songId);
          if (!song) return null;
          const cueUrl = entry.videoCue
            ? currentVideoCueUrl(
                song.id,
                entry.videoCue,
                getPrimaryOfficialMediaLink(song.id)?.sourceUrl,
              )
            : null;
          return (
            <li
              key={song.id}
              id={`song-${song.id}`}
              className="official-panel scroll-mt-24 p-4 sm:p-6"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl text-[var(--muted)]">{index + 1}</span>
                <Link
                  href={getSongPagePath(song.id)}
                  className="min-h-11 flex-1 py-2 font-semibold"
                  lang="ja"
                >
                  {song.title.ja}
                </Link>
                <PreviewMediaIconControl
                  songId={song.id}
                  title={song.title.ja}
                  className="icon-button min-h-11 min-w-11"
                />
              </div>
              {entry.note ? (
                <p className="my-3 whitespace-pre-wrap break-words leading-relaxed">
                  {entry.note}
                </p>
              ) : null}
              <OfficialMediaLinks songId={song.id} headingLevel="h3" />
              {entry.videoCue ? (
                cueUrl ? (
                  <a
                    href={cueUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="official-button mt-3 min-h-11"
                  >
                    {text("watch")} · {entry.videoCue.seconds}s
                  </a>
                ) : (
                  <p className="mt-3 text-sm text-[var(--muted)]">
                    {text("staleVideo")}
                  </p>
                )
              ) : null}
            </li>
          );
        })}
      </ol>
    </article>
  );
}

function GuideShell({ children }: { children: ReactNode }) {
  return (
    <div className="site-shell min-h-full">
      <AppTopBar memberColorBackground={PROJECT_THEME_COLOR} />
      <main className="app-content-shell mx-auto grid max-w-4xl gap-6 px-4 py-6 sm:px-6">
        <ExpressionTaskLinks />
        {children}
      </main>
    </div>
  );
}
