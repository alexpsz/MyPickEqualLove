"use client";
import { useEffect, useMemo, useState } from "react";
import { GENERATED_PUBLIC_ATLAS_PROJECTION as projection } from "../../adapters/generated-public-projection-reader";
import type { SetlistChapterWork } from "../../contracts/journey-document";
import type { PublicAtlasSiteId } from "../../contracts/identity";
import {
  chapterPerformance,
  deleteCreativeWork,
  saveChapterWork,
} from "../../features/setlist-chapters/chapters";
import { CHAPTER_SAMPLE_PERFORMANCE_IDS } from "../../features/setlist-chapters/samples";
import { expectationChoices } from "../../features/expectations/expectations";
import { CREATIVE_MESSAGES } from "../../i18n/creative/messages";
import { useShell } from "../../i18n/shell/shell-context";
import { CreativeShare } from "../creative/CreativeShare";
import { useCreativeRepository } from "../creative/useCreativeRepository";
import styles from "../creative/creative.module.css";

export function ChaptersPage({
  groupNames,
}: {
  groupNames: Readonly<Record<PublicAtlasSiteId, string>>;
}) {
  const { locale } = useShell();
  const m = CREATIVE_MESSAGES[locale];
  const state = useCreativeRepository();
  const [selected, setSelected] = useState<string[]>([
    CHAPTER_SAMPLE_PERFORMANCE_IDS[0],
  ]);
  const [draft, setDraft] = useState<SetlistChapterWork | null>(null);
  const [draftGeneration, setDraftGeneration] = useState(0);
  const [feedback, setFeedback] = useState<"saved" | "error" | null>(null);
  const [deleting, setDeleting] = useState<{
    id: string;
    generation: number;
  } | null>(null);
  const options = useMemo(
    () =>
      expectationChoices(projection).flatMap(({ group, event }) =>
        event.performances
          .filter((p) => p.setlist.length >= 3)
          .map((p) => ({
            id: p.id,
            label: `${groupNames[group.siteId]} · ${event.displayName} · ${p.displayName}`,
            date: p.date,
          })),
      ),
    [groupNames],
  );
  useEffect(() => {
    function readCandidate() {
      try {
        const id = decodeURIComponent(window.location.hash.slice(1));
        if (options.some((p) => p.id === id)) setSelected([id]);
      } catch {
        /* Ignore malformed public candidate. */
      }
    }
    const initial = requestAnimationFrame(readCandidate);
    window.addEventListener("hashchange", readCandidate);
    return () => {
      cancelAnimationFrame(initial);
      window.removeEventListener("hashchange", readCandidate);
    };
  }, [options]);
  function begin() {
    try {
      const now = new Date().toISOString();
      setDraft({
        id: `chapter-${crypto.randomUUID()}`,
        title: m.chapters,
        performances: selected.map((id) => chapterPerformance(projection, id)),
        createdAt: now,
        updatedAt: now,
      });
      setDraftGeneration(state.generation);
    } catch {
      setFeedback("error");
    }
  }
  function updateChapter(
    pi: number,
    ci: number,
    field: "title" | "privateText",
    value: string,
  ) {
    setDraft((old) =>
      old
        ? {
            ...old,
            performances: old.performances.map((p, pIndex) =>
              pIndex === pi
                ? {
                    ...p,
                    chapters: p.chapters.map((c, cIndex) =>
                      cIndex === ci ? { ...c, [field]: value } : c,
                    ),
                  }
                : p,
            ),
          }
        : null,
    );
  }
  function split(pi: number, order: number) {
    setDraft((old) => {
      if (!old) return old;
      return {
        ...old,
        performances: old.performances.map((p, pIndex) => {
          if (pIndex !== pi || p.chapters.length >= 6) return p;
          const ci = p.chapters.findIndex(
            (c) => order > c.startOrder && order <= c.endOrder,
          );
          if (ci < 0) return p;
          const index = p.setlistSnapshot.findIndex(
            (row) => row.order === order,
          );
          const chapter = p.chapters[ci];
          return {
            ...p,
            chapters: [
              ...p.chapters.slice(0, ci),
              { ...chapter, endOrder: p.setlistSnapshot[index - 1].order },
              {
                id: `part-${crypto.randomUUID()}`,
                title: `${m.chapter} ${p.chapters.length + 1}`,
                startOrder: order,
                endOrder: chapter.endOrder,
                privateText: "",
              },
              ...p.chapters.slice(ci + 1),
            ],
          };
        }),
      };
    });
  }
  function join(pi: number, ci: number) {
    setDraft((old) =>
      old
        ? {
            ...old,
            performances: old.performances.map((p, pIndex) => {
              if (pIndex !== pi || !ci || p.chapters.length <= 3) return p;
              const previous = p.chapters[ci - 1],
                current = p.chapters[ci];
              return {
                ...p,
                chapters: [
                  ...p.chapters.slice(0, ci - 1),
                  {
                    ...previous,
                    endOrder: current.endOrder,
                    privateText: [
                      previous.privateText,
                      current.title,
                      current.privateText,
                    ]
                      .filter(Boolean)
                      .join("\n"),
                  },
                  ...p.chapters.slice(ci + 1),
                ],
              };
            }),
          }
        : null,
    );
  }
  async function save() {
    if (!draft) return;
    const ok = await state.commit(draftGeneration, (current) =>
      saveChapterWork(current, draft, new Date().toISOString()),
    );
    setFeedback(ok ? "saved" : "error");
    if (ok) setDraft(null);
  }
  return (
    <section className={styles.page}>
      <a href="/journey/">{m.back}</a>
      <h1>{m.chapters}</h1>
      <p>{m.chapterIntro}</p>
      <p>{m.chapterLimits}</p>
      <p className={styles.muted}>{m.incomplete}</p>
      {state.read && !state.writable && <p role="alert">{m.storage}</p>}
      <button className={styles.button} onClick={() => void state.reload()}>
        {m.reload}
      </button>
      {!draft ? (
        <section className={styles.panel}>
          <h2>{m.samples}</h2>
          {options
            .filter((p) =>
              CHAPTER_SAMPLE_PERFORMANCE_IDS.some((id) => id === p.id),
            )
            .map((p) => (
              <label className={styles.choice} key={p.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(p.id)}
                  disabled={!selected.includes(p.id) && selected.length >= 2}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked
                        ? [...selected, p.id]
                        : selected.filter((id) => id !== p.id),
                    )
                  }
                />
                {p.label}
              </label>
            ))}
          <details>
            <summary>{m.allPerformances}</summary>
            {options
              .filter(
                (p) =>
                  !CHAPTER_SAMPLE_PERFORMANCE_IDS.some((id) => id === p.id),
              )
              .map((p) => (
                <label className={styles.choice} key={p.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(p.id)}
                    disabled={!selected.includes(p.id) && selected.length >= 2}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, p.id]
                          : selected.filter((id) => id !== p.id),
                      )
                    }
                  />
                  {p.label}
                </label>
              ))}
          </details>
          <button
            className={styles.button}
            disabled={!state.writable || !selected.length}
            onClick={begin}
          >
            {m.createChapter}
          </button>
        </section>
      ) : (
        <section className={styles.panel}>
          <label className={styles.field}>
            {m.title}
            <input
              value={draft.title}
              maxLength={100}
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
            />
          </label>
          <p>{m.snapshotHint}</p>
          {draft.performances.map((p, pi) => (
            <section key={p.performanceRef.entityId}>
              <h2>
                {p.performanceRef.fallback.title} · {p.chapters.length}/6
              </h2>
              {p.chapters.map((chapter, ci) => (
                <div className={styles.panel} key={chapter.id}>
                  <label className={styles.field}>
                    {m.chapter} · {chapter.startOrder}–{chapter.endOrder}
                    <input
                      value={chapter.title}
                      maxLength={100}
                      onChange={(event) =>
                        updateChapter(pi, ci, "title", event.target.value)
                      }
                    />
                  </label>
                  <label className={styles.field}>
                    {m.privateText}
                    <textarea
                      value={chapter.privateText}
                      maxLength={2000}
                      onChange={(event) =>
                        updateChapter(pi, ci, "privateText", event.target.value)
                      }
                    />
                  </label>
                  {ci > 0 && p.chapters.length > 3 && (
                    <button
                      className={styles.button}
                      onClick={() => join(pi, ci)}
                    >
                      {m.join}
                    </button>
                  )}
                  {p.setlistSnapshot
                    .filter(
                      (row) =>
                        row.order >= chapter.startOrder &&
                        row.order <= chapter.endOrder,
                    )
                    .map((row) => (
                      <div className={styles.order} key={row.order}>
                        <span>
                          {row.order}. {row.songRef.fallback.title}
                        </span>
                        {row.order !== chapter.startOrder &&
                          p.chapters.length < 6 && (
                            <button
                              className={styles.button}
                              onClick={() => split(pi, row.order)}
                            >
                              {m.split}
                            </button>
                          )}
                      </div>
                    ))}
                </div>
              ))}
            </section>
          ))}
          <div className={styles.actions}>
            <button
              className={styles.button}
              disabled={
                state.busy ||
                draftGeneration !== state.generation ||
                !draft.title.trim()
              }
              onClick={() => void save()}
            >
              {m.save}
            </button>
            <button className={styles.button} onClick={() => setDraft(null)}>
              {m.cancel}
            </button>
          </div>
          {draftGeneration !== state.generation && (
            <p role="alert">{m.error}</p>
          )}
        </section>
      )}
      {feedback && (
        <p role={feedback === "error" ? "alert" : "status"}>{m[feedback]}</p>
      )}
      <h2>{m.library}</h2>
      {!state.document?.setlistChapters.length && <p>{m.emptyChapter}</p>}
      {state.document?.setlistChapters
        .slice()
        .reverse()
        .map((work) => (
          <article className={styles.panel} key={work.id}>
            <h2>{work.title}</h2>
            {work.performances.map((p) => (
              <section key={p.performanceRef.entityId}>
                <h3>{p.performanceRef.fallback.title}</h3>
                {p.performanceRef.sourceRevision !==
                  projection.sourceRevision && <p>{m.sourceChanged}</p>}
                {p.chapters.map((c) => (
                  <div key={c.id}>
                    <h4>
                      {c.startOrder}–{c.endOrder} · {c.title}
                    </h4>
                    <p className={styles.pre}>{c.privateText}</p>
                    <p>
                      {p.setlistSnapshot
                        .filter(
                          (row) =>
                            row.order >= c.startOrder &&
                            row.order <= c.endOrder,
                        )
                        .map(
                          (row) =>
                            `${row.order}. ${row.songRef.fallback.title}`,
                        )
                        .join(" / ")}
                    </p>
                  </div>
                ))}
              </section>
            ))}
            <button
              className={styles.button}
              onClick={() => {
                setDraft(work);
                setDraftGeneration(state.generation);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              {m.edit}
            </button>
            <CreativeShare
              key={`${work.id}-${state.generation}`}
              identity={`${work.id}:${state.document!.revision}`}
              heading={m.chapters}
              sources={work.performances.map(
                (p) => p.performanceRef.fallback.title,
              )}
              blocks={work.performances.flatMap((p) =>
                p.chapters.flatMap((c) => [
                  { heading: `${c.startOrder}–${c.endOrder}`, text: c.title },
                  {
                    heading: `${c.startOrder}–${c.endOrder} · ${m.privateText}`,
                    text: c.privateText,
                  },
                  {
                    heading: `${c.startOrder}–${c.endOrder} · ${m.knownSetlist}`,
                    text: p.setlistSnapshot
                      .filter(
                        (row) =>
                          row.order >= c.startOrder && row.order <= c.endOrder,
                      )
                      .map(
                        (row) => `${row.order}. ${row.songRef.fallback.title}`,
                      )
                      .join("\n"),
                  },
                ]),
              )}
            />
            {deleting?.id === work.id &&
            deleting.generation === state.generation ? (
              <div className={styles.actions}>
                <span>{m.confirmDelete}</span>
                <button
                  className={styles.button}
                  onClick={async () => {
                    const ok = await state.commit(state.generation, (current) =>
                      deleteCreativeWork(
                        current!,
                        "setlistChapters",
                        work.id,
                        new Date().toISOString(),
                      ),
                    );
                    setFeedback(ok ? "saved" : "error");
                    setDeleting(null);
                  }}
                >
                  {m.remove}
                </button>
                <button
                  className={styles.button}
                  onClick={() => setDeleting(null)}
                >
                  {m.cancel}
                </button>
              </div>
            ) : (
              <button
                className={styles.button}
                onClick={() =>
                  setDeleting({ id: work.id, generation: state.generation })
                }
              >
                {m.remove}
              </button>
            )}
          </article>
        ))}
    </section>
  );
}
