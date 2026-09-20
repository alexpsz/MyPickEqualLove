"use client";
import { useEffect, useMemo, useState } from "react";
import { GENERATED_PUBLIC_ATLAS_PROJECTION as projection } from "../../adapters/generated-public-projection-reader";
import type { PublicAtlasSiteId } from "../../contracts/identity";
import {
  associateExpectation,
  expectationChoices,
  expectedSongCandidates,
  matchingExperiences,
  saveExpectation,
} from "../../features/expectations/expectations";
import { deleteCreativeWork } from "../../features/setlist-chapters/chapters";
import { CREATIVE_MESSAGES } from "../../i18n/creative/messages";
import { getEventsMessages } from "../../i18n/events/messages";
import { useShell } from "../../i18n/shell/shell-context";
import { CreativeShare } from "../creative/CreativeShare";
import { useCreativeRepository } from "../creative/useCreativeRepository";
import styles from "../creative/creative.module.css";

export function ExpectationsPage({
  groupNames,
}: {
  groupNames: Readonly<Record<PublicAtlasSiteId, string>>;
}) {
  const { locale } = useShell();
  const m = CREATIVE_MESSAGES[locale];
  const state = useCreativeRepository();
  const choices = useMemo(() => expectationChoices(projection), []);
  const [query, setQuery] = useState("");
  const [eventId, setEventId] = useState("");
  const [performanceId, setPerformanceId] = useState<string | null>(null);
  const [songIds, setSongIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<"saved" | "error" | null>(null);
  const [deleting, setDeleting] = useState<{
    id: string;
    generation: number;
  } | null>(null);
  const choice = choices.find((item) => item.event.id === eventId);
  const songs = expectedSongCandidates(projection, eventId);
  useEffect(() => {
    function initial() {
      try {
        const id = decodeURIComponent(window.location.hash.slice(1));
        const found = choices.find(
          (item) =>
            item.event.id === id ||
            item.event.performances.some((p) => p.id === id),
        );
        if (found) {
          setEventId(found.event.id);
          setPerformanceId(id.includes(":performance:") ? id : null);
          setSongIds([]);
        }
      } catch {
        /* Malformed fragment is only an ignored public candidate. */
      }
    }
    initial();
    window.addEventListener("hashchange", initial);
    return () => window.removeEventListener("hashchange", initial);
  }, [choices]);
  async function save() {
    const ok = await state.commit(state.generation, (current) =>
      saveExpectation(current, projection, {
        id: `expect-${crypto.randomUUID()}`,
        eventId,
        performanceId,
        songIds,
        privateText: note,
        now: new Date().toISOString(),
      }),
    );
    setFeedback(ok ? "saved" : "error");
    if (ok) {
      setNote("");
      setSongIds([]);
    }
  }
  return (
    <section className={styles.page}>
      <a href="/journey/">{m.back}</a>
      <h1>{m.expectations}</h1>
      <p>{m.expectIntro}</p>
      {state.read && !state.writable && <p role="alert">{m.storage}</p>}
      <button className={styles.button} onClick={() => void state.reload()}>
        {m.reload}
      </button>
      <section className={styles.panel}>
        <label className={styles.field}>
          {m.search}
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <details open={!choice}>
          <summary>
            {choice
              ? `${groupNames[choice.group.siteId]} · ${choice.event.displayName}`
              : m.event}
          </summary>
          {choices
            .filter((item) =>
              `${groupNames[item.group.siteId]} ${item.group.displayName} ${item.event.displayName}`
                .toLocaleLowerCase()
                .includes(query.toLocaleLowerCase()),
            )
            .slice(0, 24)
            .map((item) => (
              <label key={item.event.id} className={styles.choice}>
                <input
                  type="radio"
                  name="expect-event"
                  checked={eventId === item.event.id}
                  onChange={() => {
                    setEventId(item.event.id);
                    setPerformanceId(null);
                    setSongIds([]);
                  }}
                />
                <span>
                  {groupNames[item.group.siteId]} · {item.event.displayName}
                  <small>{item.event.dates.start}</small>
                </span>
              </label>
            ))}
        </details>
        {choice && (
          <>
            <details>
              <summary>
                {m.performance}:{" "}
                {performanceId
                  ? choice.event.performances.find(
                      (p) => p.id === performanceId,
                    )?.displayName
                  : m.wholeEvent}
              </summary>
              <label className={styles.choice}>
                <input
                  type="radio"
                  name="expect-performance"
                  checked={performanceId === null}
                  onChange={() => setPerformanceId(null)}
                />
                {m.wholeEvent}
              </label>
              {choice.event.performances.map((p) => (
                <label className={styles.choice} key={p.id}>
                  <input
                    type="radio"
                    name="expect-performance"
                    checked={performanceId === p.id}
                    onChange={() => setPerformanceId(p.id)}
                  />
                  {p.displayName} · {p.date}
                </label>
              ))}
            </details>
            <details>
              <summary>
                {m.songs} ({songIds.length})
              </summary>
              {!songs.length && <p>{m.noSongs}</p>}
              {songs.map((song) => (
                <label key={song.entityId} className={styles.choice}>
                  <input
                    type="checkbox"
                    checked={songIds.includes(song.entityId)}
                    disabled={
                      !songIds.includes(song.entityId) && songIds.length >= 12
                    }
                    onChange={(event) =>
                      setSongIds(
                        event.target.checked
                          ? [...songIds, song.entityId]
                          : songIds.filter((id) => id !== song.entityId),
                      )
                    }
                  />
                  {song.fallback.title}
                </label>
              ))}
            </details>
            <label className={styles.field}>
              {m.privateText}
              <textarea
                value={note}
                maxLength={2000}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <button
              className={styles.button}
              disabled={
                !state.writable ||
                state.busy ||
                (!songIds.length && !note.trim())
              }
              onClick={() => void save()}
            >
              {m.freeze}
            </button>
          </>
        )}
      </section>
      {feedback && (
        <p role={feedback === "error" ? "alert" : "status"}>{m[feedback]}</p>
      )}
      <h2>{m.library}</h2>
      {!state.document?.expectations.length && <p>{m.emptyExpect}</p>}
      {state.document?.expectations
        .slice()
        .reverse()
        .map((item) => {
          const candidates = matchingExperiences(state.document!, item);
          const linked = candidates.find(
            ({ journey, entry }) =>
              journey.id === item.comparisonTarget?.journeyId &&
              entry.id === item.comparisonTarget.experienceEntryId,
          );
          return (
            <article className={styles.panel} key={item.id}>
              <h2>{item.snapshot.eventRef.fallback.title}</h2>
              {item.snapshot.performanceRef && (
                <p>{item.snapshot.performanceRef.fallback.title}</p>
              )}
              <p className={styles.muted}>
                {m.captured}:{" "}
                {new Date(item.snapshot.capturedAt).toLocaleString(locale)}
              </p>
              <ol>
                {item.snapshot.songRefs.map((song) => (
                  <li key={song.entityId}>{song.fallback.title}</li>
                ))}
              </ol>
              <p className={styles.pre}>{item.snapshot.privateText}</p>
              <details>
                <summary>{m.compare}</summary>
                {!candidates.length && <p>{m.noExperience}</p>}
                {candidates.map(({ journey, entry }) => (
                  <button
                    className={styles.button}
                    key={`${journey.id}-${entry.id}`}
                    disabled={state.busy}
                    onClick={async () => {
                      const ok = await state.commit(
                        state.generation,
                        (current) =>
                          associateExpectation(
                            current!,
                            item.id,
                            {
                              journeyId: journey.id,
                              experienceEntryId: entry.id,
                            },
                            new Date().toISOString(),
                          ),
                      );
                      setFeedback(ok ? "saved" : "error");
                    }}
                  >
                    {new Date(entry.occurredAt).toLocaleString(locale)} ·{" "}
                    {
                      getEventsMessages(locale)[
                        entry.mode === "in-person"
                          ? "modeInPerson"
                          : entry.mode === "livestream"
                            ? "modeLivestream"
                            : "modeArchive"
                      ]
                    }
                  </button>
                ))}
              </details>
              {linked && (
                <section>
                  <h3>{m.after}</h3>
                  <p>
                    {m.actualTime}:{" "}
                    {new Date(linked.entry.occurredAt).toLocaleString(locale)}
                  </p>
                  <ul>
                    {linked.entry.songRefs.map((song, index) => (
                      <li key={`${song.entityId}-${index}`}>
                        {song.fallback.title}
                      </li>
                    ))}
                  </ul>
                  <p className={styles.pre}>{linked.entry.memo}</p>
                </section>
              )}
              {item.comparisonTarget && !linked && <p>{m.missingTarget}</p>}
              <p className={styles.muted}>{m.comparisonHint}</p>
              {item.comparisonTarget && (
                <button
                  className={styles.button}
                  onClick={async () => {
                    const ok = await state.commit(state.generation, (current) =>
                      associateExpectation(
                        current!,
                        item.id,
                        null,
                        new Date().toISOString(),
                      ),
                    );
                    setFeedback(ok ? "saved" : "error");
                  }}
                >
                  {m.unlink}
                </button>
              )}
              <CreativeShare
                key={`${item.id}-${state.generation}`}
                identity={`${item.id}:${state.document!.revision}`}
                heading={m.expectations}
                sources={[
                  item.snapshot.eventRef.fallback.title,
                  ...(item.snapshot.performanceRef
                    ? [item.snapshot.performanceRef.fallback.title]
                    : []),
                ]}
                blocks={[
                  {
                    heading: m.songs,
                    text: item.snapshot.songRefs
                      .map((song) => song.fallback.title)
                      .join("\n"),
                  },
                  { heading: m.privateText, text: item.snapshot.privateText },
                  ...(linked
                    ? [
                        {
                          heading: m.after,
                          text: linked.entry.songRefs
                            .map((song) => song.fallback.title)
                            .join("\n"),
                        },
                      ]
                    : []),
                ]}
              />
              {deleting?.id === item.id &&
              deleting.generation === state.generation ? (
                <div className={styles.actions}>
                  <span>{m.confirmDelete}</span>
                  <button
                    className={styles.button}
                    onClick={async () => {
                      const ok = await state.commit(
                        state.generation,
                        (current) =>
                          deleteCreativeWork(
                            current!,
                            "expectations",
                            item.id,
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
                    setDeleting({ id: item.id, generation: state.generation })
                  }
                >
                  {m.remove}
                </button>
              )}
            </article>
          );
        })}
    </section>
  );
}
