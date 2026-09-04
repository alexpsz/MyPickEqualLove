"use client";

import { useState } from "react";
import {
  filterMemoryLibrary,
  type MemoryLibraryEntry,
} from "../../features/memory-library/library.js";
import { LIBRARY_MESSAGES } from "../../i18n/memory/library-messages.js";
import type { MemoryMessages } from "../../i18n/memory/messages.js";
import type { ShellLocale } from "../../i18n/shell/messages.js";
import styles from "./memory-page.module.css";

export function MemoryLibrary({
  entries,
  locale,
  messages,
  selectedIndex,
  onOpen,
}: {
  readonly entries: readonly MemoryLibraryEntry[];
  readonly locale: ShellLocale;
  readonly messages: MemoryMessages;
  readonly selectedIndex: number | null;
  readonly onOpen: (value: string) => void;
}) {
  const m = LIBRARY_MESSAGES[locale];
  const [year, setYear] = useState("");
  const [group, setGroup] = useState("");
  const [query, setQuery] = useState("");
  const years = [...new Set(entries.map((entry) => entry.year))]
    .sort()
    .reverse();
  const groups = [
    ...new Set(
      entries.map(({ candidate }) => candidate.event.groupName ?? "local"),
    ),
  ];
  const visible = filterMemoryLibrary(entries, year, group, query);
  return (
    <section className={styles.panel} aria-label={m.title}>
      <div className={styles.libraryFilters}>
        <fieldset className={styles.libraryFilter}>
          <legend>{m.year}</legend>
          {["", ...years].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={year === value}
              onClick={() => setYear(value)}
            >
              {value || m.all}
            </button>
          ))}
        </fieldset>
        <fieldset className={styles.libraryFilter}>
          <legend>{m.group}</legend>
          {["", ...groups].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={group === value}
              onClick={() => setGroup(value)}
            >
              {value === "local" ? messages.localGroupName : value || m.all}
            </button>
          ))}
        </fieldset>
        <label className={styles.summaryField}>
          <span>{m.search}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <ul className={styles.libraryGrid}>
        {visible.map(
          ({ candidateIndex, journeyId, entryId, occurredAt, candidate }) => (
            <li key={`${journeyId}:${entryId}`}>
              <button
                className={styles.libraryCard}
                type="button"
                aria-pressed={selectedIndex === candidateIndex}
                onClick={() => onOpen(String(candidateIndex))}
              >
                <span className={styles.experienceGroup}>
                  {candidate.event.groupName ?? messages.localGroupName}
                </span>
                <strong>{candidate.event.eventName}</strong>
                {candidate.event.performanceName ? (
                  <span>{candidate.event.performanceName}</span>
                ) : null}
                <span>
                  {occurredAt.slice(0, 10)} ·{" "}
                  {messages.card.modes[candidate.mode]}
                </span>
                <span>{m.open} →</span>
              </button>
            </li>
          ),
        )}
      </ul>
      {visible.length === 0 ? <p role="status">{m.noResults}</p> : null}
      <p className={styles.assistiveCopy}>{m.session}</p>
    </section>
  );
}
