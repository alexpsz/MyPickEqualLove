"use client";

import { useState } from "react";
import { SONGS_BY_ID } from "../data/songs";
import { useLocale } from "../i18n/LocaleProvider";
import { TIME_CAPSULE_COPY } from "../i18n/timeCapsule";
import type { PickSlot } from "../schema/music";
import type { BoardSnapshot } from "../utils/boardStorage";
import {
  compareBoardSnapshots,
  deriveBoardChanges,
} from "../utils/boardTimeCapsule";
import AnchoredOptionMenu from "./AnchoredOptionMenu";

const songIds = new Set(Object.keys(SONGS_BY_ID));

export default function BoardTimeCapsule({
  snapshots,
  slots,
  generating,
  onGenerate,
}: {
  snapshots: BoardSnapshot[];
  slots: PickSlot[];
  generating: boolean;
  onGenerate: (before: BoardSnapshot, after: BoardSnapshot) => void;
}) {
  const { locale } = useLocale();
  const copy = TIME_CAPSULE_COPY[locale];
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");
  const eligible = snapshots
    .filter((board) => compareBoardSnapshots(board, board, slots, songIds))
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  const before = eligible.find((board) => board.id === beforeId) ?? eligible[0];
  const after =
    eligible.find((board) => board.id === afterId) ?? eligible.at(-1);
  const comparison =
    before && after
      ? compareBoardSnapshots(before, after, slots, songIds)
      : null;
  const changes = comparison ? deriveBoardChanges(comparison) : [];
  const options = eligible.map((board) => ({
    value: board.id,
    label: `${board.name} · ${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(board.createdAt))}`,
  }));

  return (
    <section className="official-panel-soft grid min-w-0 gap-3 p-4">
      <h3 className="text-sm font-bold">{copy.title}</h3>
      <p className="text-xs text-[var(--muted)]">{copy.hint}</p>
      {eligible.length < 2 ? (
        <p role="status" className="text-sm">
          {copy.empty}
        </p>
      ) : (
        <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <AnchoredOptionMenu
              label={copy.before}
              selectionRole="listbox"
              value={before!.id}
              onValueChange={setBeforeId}
              options={options}
              disabled={generating}
              fullWidth
            />
            <AnchoredOptionMenu
              label={copy.after}
              selectionRole="listbox"
              value={after!.id}
              onValueChange={setAfterId}
              options={options}
              disabled={generating}
              fullWidth
            />
          </div>
          {!comparison ? (
            <p role="status">{copy.invalid}</p>
          ) : (
            <div aria-live="polite">
              {changes.every((change) => change.kind === "unchanged") ? (
                <p className="mb-2 text-sm">{copy.same}</p>
              ) : null}
              <ul className="grid gap-2">
                {changes.map((change) => (
                  <li
                    key={change.songId}
                    className="flex min-w-0 items-center gap-2 text-sm"
                  >
                    <span className="w-16 shrink-0 tabular-nums">
                      {change.before ?? "—"} → {change.after ?? "—"}
                    </span>
                    <span lang="ja" className="min-w-0 flex-1 break-words">
                      {SONGS_BY_ID[change.songId].title.ja}
                    </span>
                    <span className="shrink-0 text-xs text-[var(--muted)]">
                      {copy[change.kind]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button
            type="button"
            className="official-button official-button-primary"
            disabled={generating || !comparison}
            onClick={() => onGenerate(before!, after!)}
          >
            {generating ? copy.busy : copy.generate}
          </button>
        </>
      )}
    </section>
  );
}
