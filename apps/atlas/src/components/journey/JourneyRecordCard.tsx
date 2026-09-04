"use client";

import { useRef, useState, type FormEvent } from "react";
import type {
  ExperienceMode,
  JourneyDocumentV1,
  JourneyIntent,
  JourneyRecord,
} from "../../contracts/journey-document";
import {
  addJourneyExperienceEntry,
  bindJourneyInteraction,
  deleteJourneyExperienceEntry,
  deleteJourneyRecord,
  updateJourneyExperienceEntry,
  updateJourneyIntent,
  updateLocalCustomSubject,
  type JourneyInteractionBinding,
} from "../../features/journey/journey-controller";
import { journeyMessage } from "../../i18n/journey/messages";
import {
  formatJourneyDate,
  formatJourneyDateTime,
  type JourneyLocale,
} from "../../i18n/journey/translate";
import { InlineConfirmation } from "./InlineConfirmation";
import {
  JourneyNativeSelect,
  JourneyNativeTemporalInput,
} from "./JourneyFormControls";
import styles from "./journey-ui.module.css";

export type JourneyMutation = (current: JourneyDocumentV1) => JourneyDocumentV1;

type JourneyMutationRunner = (
  binding: JourneyInteractionBinding,
  mutation: JourneyMutation,
) => Promise<boolean>;

function createEntryId() {
  if (typeof crypto.randomUUID !== "function") {
    throw new Error("Secure browser UUID generation is unavailable");
  }
  return `entry-${crypto.randomUUID()}`;
}

function parseIntent(value: FormDataEntryValue | null): JourneyIntent {
  return value === "interested" || value === "planned" ? value : null;
}

function parseMode(value: FormDataEntryValue | null): ExperienceMode {
  if (value === "in-person" || value === "livestream" || value === "archive") {
    return value;
  }
  throw new Error("A supported experience mode is required");
}

function canonicalTimestamp(value: FormDataEntryValue | null) {
  const parsed = new Date(String(value ?? ""));
  if (!Number.isFinite(parsed.getTime())) {
    throw new Error("A valid experience date and time is required");
  }
  return parsed.toISOString();
}

function localDateTimeValue(timestamp: string) {
  const date = new Date(timestamp);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function highlightLines(value: FormDataEntryValue | null) {
  return String(value ?? "").split(/\r?\n/);
}

function modeLabel(locale: JourneyLocale, mode: ExperienceMode) {
  return journeyMessage(
    locale,
    mode === "in-person"
      ? "modeInPerson"
      : mode === "livestream"
        ? "modeLivestream"
        : "modeArchive",
  );
}

function subjectFallback(record: JourneyRecord) {
  return record.subject.kind === "local-custom-event"
    ? record.subject.fallback
    : record.subject.reference.fallback;
}

function ExperienceFields({
  locale,
  disabled,
  entry,
}: {
  readonly locale: JourneyLocale;
  readonly disabled: boolean;
  readonly entry?: JourneyRecord["experienceEntries"][number];
}) {
  return (
    <>
      <div className={styles.twoColumns}>
        <label className={styles.field}>
          <span>{journeyMessage(locale, "mode")}</span>
          <JourneyNativeSelect
            defaultValue={entry?.mode ?? "in-person"}
            disabled={disabled}
            name="mode"
          >
            <option value="in-person">
              {journeyMessage(locale, "modeInPerson")}
            </option>
            <option value="livestream">
              {journeyMessage(locale, "modeLivestream")}
            </option>
            <option value="archive">
              {journeyMessage(locale, "modeArchive")}
            </option>
          </JourneyNativeSelect>
        </label>
        <label className={styles.field}>
          <span>{journeyMessage(locale, "occurredAt")}</span>
          <JourneyNativeTemporalInput
            defaultValue={
              entry === undefined ? "" : localDateTimeValue(entry.occurredAt)
            }
            disabled={disabled}
            name="occurredAt"
            required
            type="datetime-local"
          />
          <span className={styles.fieldHint}>
            {journeyMessage(locale, "occurredAtHint")}
          </span>
        </label>
      </div>
      <label className={styles.field}>
        <span>{journeyMessage(locale, "memo")}</span>
        <textarea
          defaultValue={entry?.memo ?? ""}
          disabled={disabled}
          maxLength={10_000}
          name="memo"
        />
        <span className={styles.fieldHint}>
          {journeyMessage(locale, "memoHint")}
        </span>
      </label>
      <label className={styles.field}>
        <span>{journeyMessage(locale, "highlights")}</span>
        <textarea
          defaultValue={entry?.highlights.join("\n") ?? ""}
          disabled={disabled}
          name="highlights"
        />
        <span className={styles.fieldHint}>
          {journeyMessage(locale, "highlightsHint")}
        </span>
      </label>
    </>
  );
}

export function JourneyRecordCard({
  locale,
  record,
  busy,
  documentRevision,
  interactionGeneration,
  onMutate,
  onFocusFallback,
}: {
  readonly locale: JourneyLocale;
  readonly record: JourneyRecord;
  readonly busy: boolean;
  readonly documentRevision: number;
  readonly interactionGeneration: number;
  readonly onMutate: JourneyMutationRunner;
  readonly onFocusFallback: () => void;
}) {
  const interactionBinding = bindJourneyInteraction(
    documentRevision,
    interactionGeneration,
  );
  const cardRef = useRef<HTMLElement>(null);
  const journeyDeleteButtonRef = useRef<HTMLButtonElement>(null);
  const entryDeleteButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const [confirmingJourneyDelete, setConfirmingJourneyDelete] = useState(false);
  const [confirmingEntryDelete, setConfirmingEntryDelete] = useState<
    string | null
  >(null);
  const fallback = subjectFallback(record);

  function focusAfterConfirmation(
    findButton: () => HTMLButtonElement | undefined | null,
  ) {
    requestAnimationFrame(() => {
      const button = findButton();
      if (button?.isConnected) button.focus();
      else if (cardRef.current?.isConnected) cardRef.current.focus();
      else onFocusFallback();
    });
  }

  async function submitIntent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const intent = parseIntent(data.get("intent"));
    await onMutate(interactionBinding, (current) =>
      updateJourneyIntent(current, record.id, intent, new Date().toISOString()),
    );
  }

  async function submitSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onMutate(interactionBinding, (current) =>
      updateLocalCustomSubject(current, record.id, {
        title: String(data.get("title") ?? ""),
        date: String(data.get("date") ?? "") || null,
        venueName: String(data.get("venue") ?? "") || null,
        now: new Date().toISOString(),
      }),
    );
  }

  async function submitNewExperience(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const saved = await onMutate(interactionBinding, (current) =>
      addJourneyExperienceEntry(current, record.id, {
        entryId: createEntryId(),
        mode: parseMode(data.get("mode")),
        occurredAt: canonicalTimestamp(data.get("occurredAt")),
        memo: String(data.get("memo") ?? ""),
        highlights: highlightLines(data.get("highlights")),
        now: new Date().toISOString(),
      }),
    );
    if (saved) form.reset();
  }

  async function submitExperience(
    event: FormEvent<HTMLFormElement>,
    entryId: string,
  ) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onMutate(interactionBinding, (current) =>
      updateJourneyExperienceEntry(current, record.id, entryId, {
        mode: parseMode(data.get("mode")),
        occurredAt: canonicalTimestamp(data.get("occurredAt")),
        memo: String(data.get("memo") ?? ""),
        highlights: highlightLines(data.get("highlights")),
        now: new Date().toISOString(),
      }),
    );
  }

  return (
    <article
      id={`journey-${record.id}`}
      className={styles.card}
      ref={cardRef}
      tabIndex={-1}
    >
      <header className={styles.cardHeader}>
        <p className={styles.eyebrow}>
          {record.subject.kind === "public-reference"
            ? record.subject.reference.fallback.groupName
            : journeyMessage(locale, "localOnly")}
        </p>
        <h2
          className={styles.cardTitle}
          lang={record.subject.kind === "public-reference" ? "ja" : undefined}
        >
          {fallback.title}
        </h2>
        <div className={styles.metaRow}>
          <span className={styles.meta}>
            {record.subject.kind === "local-custom-event"
              ? journeyMessage(locale, "localOnly")
              : journeyMessage(locale, "publicCatalog")}
          </span>
          <span className={styles.meta}>
            {journeyMessage(locale, "experienceCount", {
              count: record.experienceEntries.length,
            })}
          </span>
        </div>
        <div className={styles.metaRow}>
          {fallback.date ? (
            <span className={styles.meta}>
              {formatJourneyDate(locale, fallback.date)}
            </span>
          ) : null}
          {fallback.venueName ? (
            <span
              className={styles.meta}
              lang={
                record.subject.kind === "public-reference" ? "ja" : undefined
              }
            >
              {fallback.venueName}
            </span>
          ) : null}
        </div>
      </header>

      <div className={styles.cardBody}>
        {record.experienceEntries.length > 0 ? (
          <p
            className={`${styles.compactForm} ${styles.attendedStatus}`}
            data-journey-status="attended"
          >
            {journeyMessage(locale, "intentAttended")}
          </p>
        ) : (
          <form className={styles.compactForm} onSubmit={submitIntent}>
            <label className={styles.field}>
              <span>{journeyMessage(locale, "intent")}</span>
              <JourneyNativeSelect
                defaultValue={record.intent ?? ""}
                disabled={busy}
                key={`${record.id}-intent-${record.updatedAt}`}
                name="intent"
              >
                <option value="">{journeyMessage(locale, "intentNone")}</option>
                <option value="interested">
                  {journeyMessage(locale, "intentInterested")}
                </option>
                <option value="planned">
                  {journeyMessage(locale, "intentPlanned")}
                </option>
              </JourneyNativeSelect>
            </label>
            <div className={styles.actionRow}>
              <button
                className={styles.buttonSecondary}
                disabled={busy}
                type="submit"
              >
                {journeyMessage(locale, "saveIntent")}
              </button>
            </div>
          </form>
        )}

        {record.subject.kind === "local-custom-event" ? (
          <details className={styles.disclosure}>
            <summary>{journeyMessage(locale, "editEvent")}</summary>
            <div className={styles.disclosureContent}>
              <form className={styles.form} onSubmit={submitSubject}>
                <label className={styles.field}>
                  <span>{journeyMessage(locale, "title")}</span>
                  <input
                    defaultValue={record.subject.fallback.title}
                    disabled={busy}
                    maxLength={256}
                    name="title"
                    placeholder={journeyMessage(locale, "titlePlaceholder")}
                    required
                    type="text"
                  />
                </label>
                <div className={styles.twoColumns}>
                  <label className={styles.field}>
                    <span>{journeyMessage(locale, "date")}</span>
                    <JourneyNativeTemporalInput
                      defaultValue={record.subject.fallback.date ?? ""}
                      disabled={busy}
                      name="date"
                      type="date"
                    />
                  </label>
                  <label className={styles.field}>
                    <span>{journeyMessage(locale, "venue")}</span>
                    <input
                      defaultValue={record.subject.fallback.venueName ?? ""}
                      disabled={busy}
                      maxLength={256}
                      name="venue"
                      placeholder={journeyMessage(locale, "venuePlaceholder")}
                      type="text"
                    />
                  </label>
                </div>
                <button
                  className={styles.buttonSecondary}
                  disabled={busy}
                  type="submit"
                >
                  {journeyMessage(locale, "saveChanges")}
                </button>
              </form>
            </div>
          </details>
        ) : (
          <p className={styles.muted}>
            {journeyMessage(locale, "publicSubjectLocked")}
          </p>
        )}

        <section>
          <h3 className={styles.sectionTitle}>
            {journeyMessage(locale, "experiences")}
          </h3>
          <div className={styles.spacer} />
          {record.experienceEntries.length === 0 ? (
            <p className={styles.muted}>
              {journeyMessage(locale, "noExperiences")}
            </p>
          ) : (
            <ol className={styles.entryList}>
              {record.experienceEntries.map((entry) => (
                <li className={styles.entry} key={entry.id}>
                  <div className={styles.entryHeader}>
                    <h4>{modeLabel(locale, entry.mode)}</h4>
                    <time className={styles.meta} dateTime={entry.occurredAt}>
                      {formatJourneyDateTime(locale, entry.occurredAt)}
                    </time>
                  </div>
                  {entry.memo ? (
                    <p className={styles.memo}>{entry.memo}</p>
                  ) : null}
                  {entry.highlights.length > 0 ? (
                    <ul className={styles.highlightList}>
                      {entry.highlights.map((highlight) => (
                        <li key={highlight}>{highlight}</li>
                      ))}
                    </ul>
                  ) : null}
                  <details className={styles.disclosure}>
                    <summary>
                      {journeyMessage(locale, "editExperience")}
                    </summary>
                    <div className={styles.disclosureContent}>
                      <form
                        className={styles.form}
                        onSubmit={(event) =>
                          void submitExperience(event, entry.id)
                        }
                      >
                        <ExperienceFields
                          disabled={busy}
                          entry={entry}
                          locale={locale}
                        />
                        <button
                          className={styles.buttonSecondary}
                          disabled={busy}
                          type="submit"
                        >
                          {journeyMessage(locale, "saveChanges")}
                        </button>
                      </form>
                      <div className={styles.spacer} />
                      {confirmingEntryDelete === entry.id ? (
                        <InlineConfirmation
                          busy={busy}
                          confirmLabel="confirmDeleteExperience"
                          locale={locale}
                          message="deleteExperience"
                          onCancel={() => {
                            setConfirmingEntryDelete(null);
                            focusAfterConfirmation(() =>
                              entryDeleteButtonRefs.current.get(entry.id),
                            );
                          }}
                          onConfirm={() => {
                            void onMutate(interactionBinding, (current) =>
                              deleteJourneyExperienceEntry(
                                current,
                                record.id,
                                entry.id,
                                new Date().toISOString(),
                              ),
                            ).finally(() => {
                              setConfirmingEntryDelete(null);
                              focusAfterConfirmation(() =>
                                entryDeleteButtonRefs.current.get(entry.id),
                              );
                            });
                          }}
                        />
                      ) : (
                        <button
                          className={styles.buttonDanger}
                          disabled={busy}
                          onClick={() => setConfirmingEntryDelete(entry.id)}
                          ref={(button) => {
                            if (button === null) {
                              entryDeleteButtonRefs.current.delete(entry.id);
                            } else {
                              entryDeleteButtonRefs.current.set(
                                entry.id,
                                button,
                              );
                            }
                          }}
                          type="button"
                        >
                          {journeyMessage(locale, "deleteExperience")}
                        </button>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ol>
          )}
        </section>

        <details className={styles.disclosure}>
          <summary>{journeyMessage(locale, "addExperience")}</summary>
          <div className={styles.disclosureContent}>
            <form className={styles.form} onSubmit={submitNewExperience}>
              <ExperienceFields disabled={busy} locale={locale} />
              <button className={styles.button} disabled={busy} type="submit">
                {journeyMessage(locale, "saveExperience")}
              </button>
            </form>
          </div>
        </details>

        <details className={`${styles.disclosure} ${styles.dangerDisclosure}`}>
          <summary>{journeyMessage(locale, "recordOptions")}</summary>
          <div className={styles.disclosureContent}>
            {confirmingJourneyDelete ? (
              <InlineConfirmation
                busy={busy}
                confirmLabel="confirmDeleteJourney"
                locale={locale}
                message="deleteJourney"
                onCancel={() => {
                  setConfirmingJourneyDelete(false);
                  focusAfterConfirmation(() => journeyDeleteButtonRef.current);
                }}
                onConfirm={() => {
                  void onMutate(interactionBinding, (current) =>
                    deleteJourneyRecord(
                      current,
                      record.id,
                      new Date().toISOString(),
                    ),
                  ).finally(() => {
                    setConfirmingJourneyDelete(false);
                    focusAfterConfirmation(
                      () => journeyDeleteButtonRef.current,
                    );
                  });
                }}
              />
            ) : (
              <button
                className={styles.buttonDanger}
                disabled={busy}
                onClick={() => setConfirmingJourneyDelete(true)}
                ref={journeyDeleteButtonRef}
                type="button"
              >
                {journeyMessage(locale, "deleteJourney")}
              </button>
            )}
          </div>
        </details>
      </div>
    </article>
  );
}
