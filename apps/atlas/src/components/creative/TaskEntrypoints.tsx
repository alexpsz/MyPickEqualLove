"use client";
import Link from "next/link";
import { useShell } from "../../i18n/shell/shell-context";
import { CREATIVE_MESSAGES } from "../../i18n/creative/messages";
import styles from "./creative.module.css";

export function CreativeNavigation() {
  const { locale } = useShell();
  const m = CREATIVE_MESSAGES[locale];
  return (
    <nav aria-label={m.taskTitle} className={styles.actions}>
      <a className={styles.button} href="/expectations/">
        {m.expectations}
      </a>
      <a className={styles.button} href="/chapters/">
        {m.chapters}
      </a>
      <a className={styles.button} href="/stage-archive/">
        {m.stageArchive}
      </a>
    </nav>
  );
}
export function TaskEntrypoints() {
  const { locale, messages } = useShell();
  const m = CREATIVE_MESSAGES[locale];
  return (
    <section className={styles.page} style={{ paddingBottom: 0 }}>
      <h1>{m.taskTitle}</h1>
      <p>{m.taskBody}</p>
      <div className={styles.grid}>
        <a className={styles.panel} href="/expectations/">
          <h2>{m.expectations}</h2>
          <p>{m.expectIntro}</p>
        </a>
        <a className={styles.panel} href="/chapters/">
          <h2>{m.chapters}</h2>
          <p>{m.chapterIntro}</p>
        </a>
        <a className={styles.panel} href="/stage-archive/">
          <h2>{m.stageArchive}</h2>
          <p>{m.allPerformances}</p>
        </a>
      </div>
      <div className={styles.actions}>
        <a className={styles.button} href="/journey/">
          {messages.navigation.journey}
        </a>
        <a className={styles.button} href="/memory/">
          {messages.navigation.memory}
        </a>
        <Link className={styles.button} href="/events/">
          {messages.navigation.events}
        </Link>
      </div>
    </section>
  );
}
