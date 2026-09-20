"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { useShell } from "../../i18n/shell/shell-context";
import { CREATIVE_MESSAGES } from "../../i18n/creative/messages";
import {
  createCreativeShareSnapshot,
  generateCreativePng,
  type CreativeShareBlock,
  type CreativeShareSnapshot,
} from "../../share/creative-png";
import styles from "./creative.module.css";

export function CreativeShare({
  heading,
  sources,
  blocks,
  identity,
}: {
  heading: string;
  sources: readonly string[];
  blocks: readonly CreativeShareBlock[];
  identity: string;
}) {
  const { locale, theme } = useShell();
  const m = CREATIVE_MESSAGES[locale];
  const [selected, setSelected] = useState<number[]>([]);
  const [includeSources, setIncludeSources] = useState(true);
  const [summary, setSummary] = useState("");
  const binding = JSON.stringify([
    identity,
    locale,
    theme,
    selected,
    includeSources,
    summary,
    sources,
    blocks,
  ]);
  return (
    <details className={styles.panel}>
      <summary>{m.share}</summary>
      <p>{m.exportHint}</p>
      <label className={styles.choice}>
        <input
          type="checkbox"
          checked={includeSources}
          onChange={(event) => setIncludeSources(event.target.checked)}
        />
        {m.discloseSources}
      </label>
      <p>{m.notes}</p>
      {blocks.map((block, index) => (
        <label className={styles.choice} key={index}>
          <input
            type="checkbox"
            checked={selected.includes(index)}
            onChange={(event) =>
              setSelected(
                event.target.checked
                  ? [...selected, index]
                  : selected.filter((item) => item !== index),
              )
            }
          />
          <span>
            {m.disclose}: {block.heading}
            <small className={styles.pre}>{block.text}</small>
          </span>
        </label>
      ))}
      <label className={styles.field}>
        {m.publicSummary}
        <textarea
          maxLength={2000}
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
        />
      </label>
      {/* A changed input unmounts the entire publication session. A→B→A cannot revive an old URL or pending state. */}
      <CreativePublication
        key={binding}
        dark={theme === "dark"}
        messages={m}
        makeSnapshot={() => {
          if (!includeSources && !selected.length && !summary.trim())
            throw new Error("Empty disclosure");
          return createCreativeShareSnapshot(
            heading,
            sources,
            blocks,
            selected,
            includeSources,
            summary,
          );
        }}
      />
    </details>
  );
}

function CreativePublication({
  makeSnapshot,
  dark,
  messages: m,
}: {
  makeSnapshot: () => CreativeShareSnapshot;
  dark: boolean;
  messages: (typeof CREATIVE_MESSAGES)["en"];
}) {
  const [artifact, setArtifact] = useState<{ url: string; blob: Blob } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const epoch = useRef(0);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      epoch.current += 1;
    };
  }, []);
  useLayoutEffect(
    () => () => {
      if (artifact) URL.revokeObjectURL(artifact.url);
    },
    [artifact],
  );
  async function generate() {
    const ticket = ++epoch.current;
    setBusy(true);
    setError(false);
    try {
      const blob = await generateCreativePng(makeSnapshot(), dark);
      if (mounted.current && ticket === epoch.current)
        setArtifact({ blob, url: URL.createObjectURL(blob) });
    } catch {
      if (mounted.current && ticket === epoch.current) setError(true);
    } finally {
      if (mounted.current && ticket === epoch.current) setBusy(false);
    }
  }
  async function share() {
    if (!artifact) return;
    try {
      const file = new File([artifact.blob], "atlas-story.png", {
        type: "image/png",
      });
      if (!navigator.canShare?.({ files: [file] }))
        throw new Error("Unsupported");
      await navigator.share({ files: [file] });
    } catch (error) {
      if (
        mounted.current &&
        !(error instanceof DOMException && error.name === "AbortError")
      )
        setError(true);
    }
  }
  return (
    <>
      <button
        className={styles.button}
        disabled={busy}
        onClick={() => void generate()}
      >
        {m.generate}
      </button>
      {error && <p role="alert">{m.exportError}</p>}
      {artifact && (
        <div>
          {/* Exact generated Blob preview; no runtime image optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.preview} alt={m.preview} src={artifact.url} />
          <div className={styles.actions}>
            <a
              className={styles.button}
              href={artifact.url}
              download="atlas-story.png"
            >
              {m.download}
            </a>
            <button className={styles.button} onClick={() => void share()}>
              {m.nativeShare}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
