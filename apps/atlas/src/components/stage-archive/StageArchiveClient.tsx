"use client";

import { useId, useState } from "react";
import Link from "next/link";
import {
  compareStageOccurrences,
  type StageArchive,
  type StageArchiveSong,
  type StageOccurrence,
} from "../../features/stage-archive/archive";
import { getEventsMessages } from "../../i18n/events/messages";
import { useShell } from "../../i18n/shell/shell-context";
import {
  STAGE_ARCHIVE_MESSAGES,
  type StageArchiveMessages,
} from "../../i18n/stage-archive/messages";
import styles from "./stage-archive.module.css";

function occurrenceLabel(
  entry: StageOccurrence,
  messages: StageArchiveMessages,
) {
  return `${entry.date} · ${entry.performanceName} · ${messages.order(entry.order)}`;
}

function OccurrenceCard({
  entry,
  label,
}: {
  entry: StageOccurrence;
  label: string;
}) {
  const { locale } = useShell();
  const messages = STAGE_ARCHIVE_MESSAGES[locale];
  const eventsMessages = getEventsMessages(locale);
  const headingId = useId();
  return (
    <article className={styles.card} aria-labelledby={headingId}>
      <header className={styles.cardHeader}>
        <p className={styles.eyebrow}>{label}</p>
        <p className={styles.position}>{messages.order(entry.order)}</p>
        <h3 id={headingId}>{entry.eventName}</h3>
        <p>{entry.performanceName}</p>
      </header>
      <dl className={styles.facts}>
        <div>
          <dt>{messages.date}</dt>
          <dd>
            <time dateTime={entry.date}>{entry.date}</time>
          </dd>
        </div>
        <div>
          <dt>{messages.venue}</dt>
          <dd>{entry.venueName ?? messages.unknownVenue}</dd>
        </div>
        <div>
          <dt>{messages.timezone}</dt>
          <dd>{entry.timezone}</dd>
        </div>
      </dl>
      <Link
        className={styles.primaryLink}
        href={entry.performanceHref}
        prefetch={false}
      >
        {messages.openPerformance}
        <span aria-hidden="true"> →</span>
      </Link>
      <section className={styles.evidence} aria-label={messages.sources}>
        <h4>{messages.sources}</h4>
        <p>{eventsMessages[entry.verificationStatus]}</p>
        <p>
          {messages.coverage(entry.coverage.included, entry.coverage.total)}
        </p>
        <p className={styles.muted}>{messages.coverageHint}</p>
        <p className={styles.muted}>
          {messages.exclusions(entry.excludedCount, entry.unresolvedCount)}
        </p>
        <ul className={styles.sourceList}>
          {entry.sourceUrls.map((url, index) => (
            <li key={url}>
              <a href={url} rel="noopener noreferrer" target="_blank">
                {messages.source(index + 1)} · {new URL(url).hostname}
                <span aria-hidden="true"> ↗</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

function SongComparison({ song }: { song: StageArchiveSong }) {
  const { locale } = useShell();
  const messages = STAGE_ARCHIVE_MESSAGES[locale];
  const [firstKey, setFirstKey] = useState(song.occurrences[0]?.key ?? "");
  const [secondKey, setSecondKey] = useState(
    song.occurrences.at(-1)?.key ?? "",
  );
  const controlId = useId();
  const pair = compareStageOccurrences(song, firstKey, secondKey);
  const songHref = song.occurrences.find(
    (entry) => entry.canonicalSongHref !== null,
  )?.canonicalSongHref;

  return (
    <section
      className={styles.comparison}
      aria-labelledby={`${controlId}-title`}
    >
      <header className={styles.comparisonHeader}>
        <div>
          <p className={styles.eyebrow}>{song.groupName}</p>
          <h2 id={`${controlId}-title`}>
            {song.title ?? messages.sampleUnavailable}
          </h2>
        </div>
        <p className={styles.muted}>
          {messages.appearances(song.occurrences.length)}
        </p>
      </header>
      {song.unavailableCount > 0 && (
        <p role="status" className={styles.notice}>
          {messages.unavailable}
        </p>
      )}
      {song.occurrences.length < 2 ? (
        <p role="status" className={styles.notice}>
          {messages.noComparison}
        </p>
      ) : (
        <>
          <fieldset className={styles.choices}>
            <legend>{messages.chooseTwo}</legend>
            {(
              [
                {
                  id: "first",
                  label: messages.first,
                  value: firstKey,
                  other: secondKey,
                  set: setFirstKey,
                },
                {
                  id: "second",
                  label: messages.second,
                  value: secondKey,
                  other: firstKey,
                  set: setSecondKey,
                },
              ] as const
            ).map((choice) => (
              <fieldset className={styles.field} key={choice.id}>
                <legend>{choice.label}</legend>
                <div className={styles.appearanceChoices}>
                  {song.occurrences.map((entry) => (
                    <button
                      type="button"
                      key={entry.key}
                      aria-label={`${entry.eventName} · ${occurrenceLabel(entry, messages)}`}
                      aria-pressed={entry.key === choice.value}
                      disabled={entry.key === choice.other}
                      onClick={() => {
                        if (entry.key !== choice.other) choice.set(entry.key);
                      }}
                    >
                      <span className={styles.appearanceCopy}>
                        <strong>{messages.order(entry.order)}</strong>
                        <span>
                          {entry.date} · {entry.performanceName}
                        </span>
                        {entry.key === choice.other && (
                          <span className={styles.choiceDetail}>
                            {messages.selectedElsewhere}
                          </span>
                        )}
                      </span>
                      <span className={styles.checkmark} aria-hidden="true">
                        {entry.key === choice.value ? "✓" : ""}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
            ))}
          </fieldset>
          <p className={styles.muted}>{messages.orderHint}</p>
          <p
            role="status"
            aria-live="polite"
            className={styles.comparisonStatus}
          >
            {pair
              ? pair[0].performanceId === pair[1].performanceId
                ? messages.samePerformance
                : messages.differentPerformances
              : messages.noComparison}
          </p>
          {pair && (
            <div className={styles.pair} aria-label={messages.comparison}>
              <OccurrenceCard entry={pair[0]} label={messages.first} />
              <OccurrenceCard entry={pair[1]} label={messages.second} />
            </div>
          )}
        </>
      )}
      <footer className={styles.songLink}>
        {songHref ? (
          <>
            <a href={songHref} target="_blank" rel="noopener noreferrer">
              {messages.openSong}
              <span aria-hidden="true"> ↗</span>
            </a>
            <p className={styles.muted}>{messages.songLinkHint}</p>
          </>
        ) : (
          <p className={styles.muted}>{messages.missingSongLink}</p>
        )}
      </footer>
    </section>
  );
}

export function StageArchiveClient({ archive }: { archive: StageArchive }) {
  const { locale } = useShell();
  const messages = STAGE_ARCHIVE_MESSAGES[locale];
  const [selectedId, setSelectedId] = useState(archive.songs[0]?.songId ?? "");
  const selected = archive.songs.find((song) => song.songId === selectedId);
  return (
    <div className={styles.page} data-stage-archive>
      <header className={styles.hero}>
        <Link className={styles.backLink} href="/events/" prefetch={false}>
          <span aria-hidden="true">← </span>
          {messages.backToEvents}
        </Link>
        <h1>{messages.title}</h1>
        <p className={styles.lead}>{messages.description}</p>
        <p className={styles.muted}>{messages.scope}</p>
      </header>
      <nav className={styles.songChoices} aria-label={messages.chooseSong}>
        {archive.songs.map((song) => (
          <button
            type="button"
            key={song.songId}
            aria-pressed={song.songId === selectedId}
            onClick={() => setSelectedId(song.songId)}
          >
            <span>{song.title ?? messages.sampleUnavailable}</span>
            <span className={styles.choiceDetail}>
              {messages.appearances(song.occurrences.length)}
            </span>
          </button>
        ))}
      </nav>
      {selected ? (
        <SongComparison
          key={`${selected.songId}:${archive.sourceRevision}`}
          song={selected}
        />
      ) : (
        <p role="status" className={styles.notice}>
          {messages.sampleUnavailable}
        </p>
      )}
    </div>
  );
}
