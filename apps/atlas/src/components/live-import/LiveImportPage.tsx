"use client";
import { useSyncExternalStore } from "react";
import { useShell } from "../../i18n/shell/shell-context";
import { LIVE_ATLAS_COPY } from "../../../../../src/i18n/liveAtlas";
import {
  resolveLiveImport,
  type LiveImportSource,
} from "../../features/live-import/resolve-live-import";
import { EventRecordForm } from "../events/EventRecordForm";
function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
const getFragment = () => window.location.hash;
const serverFragment = () => "";
export function LiveImportPage({ source }: { source: LiveImportSource }) {
  const { locale } = useShell();
  const copy = LIVE_ATLAS_COPY[locale];
  const fragment = useSyncExternalStore(subscribe, getFragment, serverFragment);
  const preview = resolveLiveImport(fragment, source);
  async function beforeRecord() {
    if (
      window.location.hash !== fragment ||
      !resolveLiveImport(window.location.hash, source)
    )
      return false;
    try {
      const response = await fetch(window.location.pathname, {
        cache: "no-store",
        credentials: "omit",
      });
      if (!response.ok) return false;
      const document = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      return (
        document
          .querySelector('meta[name="atlas-live-source-revision"]')
          ?.getAttribute("content") === source.sourceRevision &&
        window.location.hash === fragment
      );
    } catch {
      return false;
    }
  }
  return (
    <div className="atlas-events atlas-events--performance">
      <h1>{copy.preview}</h1>
      {!preview ? (
        <p role="alert">{copy.failed}</p>
      ) : (
        <>
          <h2>
            {preview.performance.eventName} ·{" "}
            {preview.performance.performanceName}
          </h2>
          <p>{copy.hint}</p>
          <ul>
            {preview.candidates.map((song) => (
              <li key={song.id}>{song.title}</li>
            ))}
          </ul>
          <EventRecordForm
            key={fragment}
            action={preview.performance.recordAction}
            locale={locale}
            songs={preview.songs}
            beforeRecord={beforeRecord}
            beforeRecordFailure={copy.changed}
            initialSongIds={preview.songs.map(
              (song) => song.songReference.entityId,
            )}
            singleSave
          />
        </>
      )}
    </div>
  );
}
