"use client";
import Link from "next/link";
import { SONGS } from "../data/songs";
import { useLocale } from "../i18n/LocaleProvider";
import { expressionText } from "../i18n/expression";
import type { Song } from "../schema/music";
import { creatorNextSteps } from "../utils/creatorNextSteps";
import { getSongPagePath } from "../utils/songRoutes";

export default function CreatorNextSteps({ song }: { song: Song }) {
  const { locale, t } = useLocale();
  const steps = creatorNextSteps(song, SONGS);
  if (!steps.length) return null;
  return (
    <section className="official-panel mt-4 grid gap-3 p-4">
      <h3 className="font-semibold">{expressionText(locale, "next")}</h3>
      <p className="text-sm text-[var(--muted)]">
        {expressionText(locale, "relation")}
      </p>
      {steps.map((step) => (
        <Link
          key={step.song.id}
          className="min-h-11 rounded-lg border border-[var(--line)] p-3"
          href={getSongPagePath(step.song.id)}
          prefetch={false}
        >
          <span lang="ja" className="block font-medium">
            {step.song.title.ja}
          </span>
          <span className="text-sm text-[var(--muted)]">
            {t(`songDetail.${step.role}`)} ·{" "}
            <span lang="ja">{step.creatorName}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
