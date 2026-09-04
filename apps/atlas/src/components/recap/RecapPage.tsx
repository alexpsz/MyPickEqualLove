"use client";

import { useEffect, useState } from "react";
import type { JourneyDocumentReadResult } from "../../contracts/journey-document.js";
import {
  aggregateAnnualRecaps,
  type AnnualRecap,
  type RecapCount,
} from "../../features/recap/annual-recap.js";
import {
  RECAP_MESSAGES,
  type RecapMessages,
} from "../../i18n/recap/messages.js";
import { useShell } from "../../i18n/shell/shell-context.js";
import { SHELL_ROUTES } from "../../i18n/shell/shell-routes.js";
import {
  ATLAS_JOURNEY_STORAGE_KEY_V1,
  createBrowserJourneyRepository,
} from "../../storage/journey-storage.js";
import {
  createRecapPlan,
  EMPTY_RECAP_DISCLOSURE,
  type RecapDisclosure,
} from "../../share/recap-plan.js";
import {
  canShareMemoryPng,
  createMemoryPublicationGate,
  downloadMemoryPng,
  renderMemoryPng,
  shareMemoryPng,
  type MemoryPngArtifact,
  type MemoryPublicationTicket,
} from "../../share/memory-browser.js";
import { MemoryPreview } from "../memory/MemoryPreview.js";
import memoryStyles from "../memory/memory-page.module.css";
import styles from "./recap.module.css";

function Counts({
  title,
  values,
  missing = 0,
  m,
}: {
  title: string;
  values: readonly RecapCount[];
  missing?: number;
  m: RecapMessages;
}) {
  return (
    <section className={styles.panel}>
      <h2>{title}</h2>
      <ul className={styles.list}>
        {values.map((v, i) => (
          <li key={i}>
            <span>{v.label}</span>
            <strong>{v.count}</strong>
          </li>
        ))}
      </ul>
      {missing > 0 && (
        <p>
          {m.missing} · {missing}
        </p>
      )}
      {!values.length && !missing && (
        <p className={styles.muted}>{m.emptyCategory}</p>
      )}
    </section>
  );
}

function Publication({ recap, m }: { recap: AnnualRecap; m: RecapMessages }) {
  const [selection, setSelection] = useState<RecapDisclosure>(
    EMPTY_RECAP_DISCLOSURE,
  );
  const [gate] = useState(createMemoryPublicationGate);
  const [artifact, setArtifact] = useState<{
    value: MemoryPngArtifact;
    ticket: MemoryPublicationTicket;
  } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const plan = createRecapPlan(recap, selection, m);
  const environment = JSON.stringify(plan);
  useEffect(() => {
    gate.activate();
    const retire = (event: StorageEvent) => {
      if (event.key === null || event.key === ATLAS_JOURNEY_STORAGE_KEY_V1)
        gate.invalidate();
    };
    window.addEventListener("storage", retire);
    return () => {
      gate.deactivate();
      window.removeEventListener("storage", retire);
    };
  }, [gate]);
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);
  const valid = artifact && gate.ownsArtifact(artifact.ticket, environment);
  const generate = async () => {
    const ticket = gate.issue(environment, "generate");
    if (!ticket) return;
    setBusy(true);
    setArtifact(null);
    setUrl(null);
    setNotice("");
    const result = await renderMemoryPng(plan);
    if (!gate.settle(ticket, environment, "generate")) return;
    setBusy(false);
    if (result.status === "ready") {
      try {
        setUrl(URL.createObjectURL(result.artifact.blob));
        setArtifact({ value: result.artifact, ticket });
        setNotice(m.ready);
      } catch {
        setNotice(m.failed);
      }
    } else setNotice(m.failed);
  };
  const share = async () => {
    if (!valid || !gate.ownsArtifact(artifact.ticket, environment)) return;
    const ticket = gate.issue(environment, "share");
    if (!ticket) return;
    const result = await shareMemoryPng(artifact.value);
    if (!gate.settle(ticket, environment, "share")) return;
    setNotice(
      result.status === "shared"
        ? m.shared
        : result.status === "cancelled"
          ? m.cancelled
          : m.unsupported,
    );
  };
  return (
    <section className={styles.panel}>
      <h2>{m.shareTitle}</h2>
      <p className={styles.muted}>{m.consent}</p>
      <div className={styles.actions}>
        {(["modes", "groups", "venues", "songs"] as const).map((field) => (
          <label key={field}>
            <input
              type="checkbox"
              checked={selection[field]}
              onChange={(e) => {
                gate.invalidate();
                setArtifact(null);
                setUrl(null);
                setBusy(false);
                setNotice("");
                setSelection({ ...selection, [field]: e.target.checked });
              }}
            />
            {m[field]}
          </label>
        ))}
      </div>
      <p className={styles.muted}>{m.imageNote}</p>
      <MemoryPreview className={memoryStyles.previewCard} plan={plan} />
      <div className={styles.actions}>
        <button type="button" disabled={busy} onClick={() => void generate()}>
          {busy ? m.busy : m.generate}
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            if (valid && gate.ownsArtifact(artifact.ticket, environment))
              setNotice(
                downloadMemoryPng(artifact.value).status === "started"
                  ? m.downloaded
                  : m.failed,
              );
          }}
        >
          {m.download}
        </button>
        <button
          type="button"
          disabled={!valid || !canShareMemoryPng(artifact.value)}
          onClick={() => void share()}
        >
          {m.share}
        </button>
      </div>
      {valid && !canShareMemoryPng(artifact.value) && (
        <p className={styles.muted}>{m.unsupported}</p>
      )}
      <p role="status">{notice}</p>
      {valid && url && (
        <img
          className={styles.image}
          src={url}
          width={artifact.value.width}
          height={artifact.value.height}
          alt={m.preview}
        />
      )}
    </section>
  );
}

export function RecapPage({
  groupNames,
}: {
  readonly groupNames?: Readonly<Record<string, string>>;
} = {}) {
  const { locale, theme } = useShell();
  const m = RECAP_MESSAGES[locale];
  const [read, setRead] = useState<JourneyDocumentReadResult | null>(null);
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    const repository = createBrowserJourneyRepository();
    let active = true;
    let sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      setRead(null);
      const result = await repository.read();
      if (active && request === sequence) setRead(result);
    };
    const storage = (event: StorageEvent) => {
      if (event.key === null || event.key === ATLAS_JOURNEY_STORAGE_KEY_V1)
        void refresh();
    };
    void refresh();
    window.addEventListener("storage", storage);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const years = read ? aggregateAnnualRecaps(read, groupNames) : [];
  const selectedYear = year ?? years[0]?.year ?? new Date().getUTCFullYear();
  const recap = years.find((item) => item.year === selectedYear);
  const unavailable =
    read !== null && read.status !== "valid" && read.status !== "absent";
  return (
    <div className={styles.page}>
      <h1>{m.title}</h1>
      <p>{m.intro}</p>
      <p className={styles.muted}>{m.rules}</p>
      <a href={SHELL_ROUTES.journey}>{m.journey}</a>
      {read === null ? (
        <p role="status">{m.loading}</p>
      ) : unavailable ? (
        <p role="alert">{m.unavailable}</p>
      ) : (
        <>
          <div className={styles.actions}>
            <label>
              {m.year}
              <input
                type="number"
                min="1"
                max="9999"
                value={selectedYear}
                onChange={(e) => {
                  const value = e.target.valueAsNumber;
                  if (Number.isInteger(value) && value >= 1 && value <= 9999)
                    setYear(value);
                }}
              />
            </label>
            {years.map((item) => (
              <button
                key={item.year}
                type="button"
                aria-pressed={item.year === selectedYear}
                onClick={() => setYear(item.year)}
              >
                {item.year}
              </button>
            ))}
          </div>
          {!recap ? (
            <p>{m.empty}</p>
          ) : (
            <>
              <section className={styles.panel}>
                <h2>
                  {selectedYear} · {m.total}: {recap.total}
                </h2>
                <p>
                  {m.inPerson}: {recap.modes["in-person"]} · {m.livestream}:{" "}
                  {recap.modes.livestream} · {m.archive}: {recap.modes.archive}
                </p>
              </section>
              <div className={styles.grid}>
                <Counts
                  title={m.groups}
                  values={recap.groups}
                  missing={recap.unknownGroups}
                  m={m}
                />
                <Counts
                  title={m.venues}
                  values={recap.venues}
                  missing={recap.unknownVenues}
                  m={m}
                />
                <Counts title={m.songs} values={recap.songs} m={m} />
              </div>
              <Publication
                key={JSON.stringify([recap, locale, theme])}
                recap={recap}
                m={m}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
