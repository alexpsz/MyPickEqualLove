import React from "react";
import type { ExportComposition } from "../config/exportPresets";
import { SONGS_BY_ID } from "../data/songs";
import type { AppLocale } from "../i18n/locales";
import { TIME_CAPSULE_COPY } from "../i18n/timeCapsule";
import type { AvailableBoardComparison } from "../utils/boardComparison";
import { deriveBoardChanges } from "../utils/boardTimeCapsule";
import ExportQrCode from "./ExportQrCode";

export default function BoardTimeCapsuleExport({
  exportCanvasId,
  comparison,
  locale,
  labels,
  composition,
  selectedBy,
  pageUrl,
  showQrCode,
}: {
  exportCanvasId: string;
  comparison: AvailableBoardComparison;
  locale: AppLocale;
  labels: { before: string; after: string };
  composition: ExportComposition;
  selectedBy: string;
  pageUrl: string;
  showQrCode: boolean;
}) {
  const { size, canvas, visual } = composition;
  const copy = TIME_CAPSULE_COPY[locale];
  const changes = deriveBoardChanges(comparison);
  return (
    <div
      id={exportCanvasId}
      lang={locale}
      data-export-content-kind="time-capsule"
      style={{
        width: size.width,
        height: size.height,
        padding: canvas.padding,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: 20,
        overflow: "hidden",
        background: visual.canvasBackground,
        color: visual.songTitleColor,
        border: visual.rootBorder,
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans JP", sans-serif',
      }}
    >
      <header style={{ flexShrink: 0 }}>
        <h1 style={{ margin: "0 0 12px", fontSize: 42 }}>{copy.title}</h1>
        <p style={{ margin: 0, fontSize: 20, overflowWrap: "anywhere" }}>
          {labels.before} → {labels.after}
        </p>
        {selectedBy ? <p style={{ fontSize: 20 }}>{selectedBy}</p> : null}
      </header>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minHeight: 0,
          gap: 5,
        }}
      >
        {changes.map((change) => (
          <div
            key={change.songId}
            style={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              alignItems: "center",
              gap: 14,
              borderBottom: visual.cardBorder,
              fontSize: changes.length > 15 ? 19 : 24,
            }}
          >
            <span style={{ width: 105, flexShrink: 0 }}>
              {change.before ?? "—"} → {change.after ?? "—"}
            </span>
            <span
              lang="ja"
              style={{
                flex: 1,
                minWidth: 0,
                overflowWrap: "anywhere",
                lineHeight: 1.15,
              }}
            >
              {SONGS_BY_ID[change.songId]?.title.ja ?? change.songId}
            </span>
            <span style={{ fontSize: 16, flexShrink: 0 }}>
              {copy[change.kind]}
            </span>
          </div>
        ))}
      </div>
      <footer
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
          gap: 16,
        }}
      >
        <span style={{ fontSize: 16, overflowWrap: "anywhere" }}>
          {pageUrl}
        </span>
        {showQrCode ? <ExportQrCode pageUrl={pageUrl} /> : null}
      </footer>
    </div>
  );
}
