"use client";
import { useRef, useState } from "react";
import { SONGS_BY_ID } from "../data/songs";
import { useLocale } from "../i18n/LocaleProvider";
import { expressionText, type ExpressionKey } from "../i18n/expression";
import type { StoredPicks } from "../schema/music";
import {
  deriveLocalInsertion,
  insertionPicks,
  type LocalInsertionDecision,
} from "../utils/localRankInsertion";
import { useDialogA11y } from "../utils/useDialogA11y";
import { PreviewMediaIconControl } from "./OfficialMediaLinks";

export default function LocalRankInsertion({
  candidateId,
  orderedIds,
  slotIds,
  onApply,
  onClose,
}: {
  candidateId: string;
  orderedIds: string[];
  slotIds: string[];
  onApply: (picks: StoredPicks) => boolean;
  onClose: () => void;
}) {
  const { locale } = useLocale();
  const text = (key: ExpressionKey) => expressionText(locale, key);
  const [decisions, setDecisions] = useState<LocalInsertionDecision[]>([]);
  const [failed, setFailed] = useState(false);
  const appliedRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y({
    dialogRef,
    onClose,
    active: true,
    returnFocusKey: "pick-assistant",
    returnFocusFallbackKey: "pick-assistant",
  });
  const plan = deriveLocalInsertion(orderedIds, candidateId, decisions);
  const candidate = SONGS_BY_ID[candidateId];
  if (!plan || !candidate) return null;
  const compare = (decision: LocalInsertionDecision) =>
    setDecisions((current) => [...current, decision]);
  const incumbent = SONGS_BY_ID[orderedIds[plan.comparisonIndex]];
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="local-insertion-title"
        tabIndex={-1}
        className="official-panel max-h-[90dvh] w-full max-w-xl overflow-y-auto p-5"
      >
        <h2 id="local-insertion-title" className="text-xl font-semibold">
          {text("insertion")}
        </h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {text("insertionHint")}
        </p>
        {plan.next ? (
          <div className="mt-4 grid gap-3">
            <h3 className="font-semibold">{text("preview")}</h3>
            <ol className="grid gap-1">
              {plan.next.map((id, index) => (
                <li
                  key={id}
                  className={`rounded-lg p-2 ${id === candidateId ? "bg-[var(--project-primary-wash)] font-semibold" : ""}`}
                >
                  {index + 1}.{" "}
                  <span lang="ja">{SONGS_BY_ID[id]?.title.ja}</span>
                  {orderedIds[index] !== id ? (
                    <span className="ml-2 text-sm text-[var(--muted)]">
                      ← {SONGS_BY_ID[orderedIds[index]]?.title.ja}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
            {plan.changed ? (
              <button
                type="button"
                className="official-button official-button-primary min-h-11"
                disabled={failed}
                onClick={() => {
                  if (appliedRef.current) return;
                  appliedRef.current = true;
                  if (onApply(insertionPicks(slotIds, plan.next!))) onClose();
                  else setFailed(true);
                }}
              >
                {text("apply")}
              </button>
            ) : (
              <p>{text("noChange")}</p>
            )}
          </div>
        ) : (
          <div className="mt-4 grid gap-3">
            <div className="official-panel grid gap-3 p-3">
              <div className="flex items-center gap-2">
                <span lang="ja" className="flex-1 font-semibold">
                  {candidate.title.ja}
                </span>
                <PreviewMediaIconControl
                  songId={candidate.id}
                  title={candidate.title.ja}
                  className="icon-button min-h-11 min-w-11"
                />
              </div>
              <button
                type="button"
                className="official-button min-h-11"
                onClick={() => compare("candidate")}
              >
                {text("prefer")}
              </button>
            </div>
            <div className="official-panel grid gap-3 p-3">
              <div className="flex items-center gap-2">
                <span className="flex-1">
                  {plan.comparisonIndex + 1}.{" "}
                  <span lang="ja">{incumbent.title.ja}</span>
                </span>
                <PreviewMediaIconControl
                  songId={incumbent.id}
                  title={incumbent.title.ja}
                  className="icon-button min-h-11 min-w-11"
                />
              </div>
              <button
                type="button"
                className="official-button min-h-11"
                onClick={() => compare("existing")}
              >
                {text("keep")}
              </button>
            </div>
            <button
              type="button"
              className="official-button min-h-11"
              onClick={() => compare("tie")}
            >
              {text("tie")}
            </button>
          </div>
        )}
        {failed ? (
          <p className="mt-3" role="alert">
            {text("refreshed")}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="official-button min-h-11"
            disabled={!decisions.length || failed}
            onClick={() => setDecisions((current) => current.slice(0, -1))}
          >
            {text("undo")}
          </button>
          <button
            type="button"
            className="official-button min-h-11"
            onClick={onClose}
          >
            {text("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
