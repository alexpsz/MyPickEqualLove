"use client";
import { useState } from "react";
import type { LiveAtlasOffer } from "../schema/live-atlas";
import { LIVE_ATLAS_COPY } from "../i18n/liveAtlas";
import type { AppLocale } from "../i18n/locales";
import {
  encodeLiveAtlasFragment,
  LIVE_ATLAS_IMPORT_PATH,
  liveAtlasTargetOrigin,
} from "../utils/liveAtlasProtocol";

export function LiveAtlasEntry({
  offer,
  songIds,
  songTitles,
  contextId,
  locale,
}: {
  offer: LiveAtlasOffer | null;
  songIds: readonly string[];
  songTitles: Readonly<Record<string, string>>;
  contextId?: string;
  locale: AppLocale;
}) {
  const copy = LIVE_ATLAS_COPY[locale];
  const [chosen, setChosen] = useState<string | null>(null);
  const target = liveAtlasTargetOrigin(process.env.NEXT_PUBLIC_ATLAS_ORIGIN);
  const complete = songIds.length === 6 && new Set(songIds).size === 6;
  const publicSongIds = songIds.map((id) => `${offer?.groupId}:song:${id}`);
  const candidates =
    offer?.performances.filter(
      (performance) =>
        performance.id === chosen ||
        (chosen === null && performance.localId === contextId),
    ) ?? [];
  const performance = candidates.length === 1 ? candidates[0] : null;
  const eligible = publicSongIds.filter((id) =>
    performance?.songIds.includes(id),
  );
  const fragment =
    complete && offer && performance
      ? encodeLiveAtlasFragment({
          version: 1,
          groupId: offer.groupId,
          eventId: offer.eventId,
          performanceId: performance.id,
          songIds: eligible,
          sourceRevision: offer.sourceRevision,
        })
      : null;
  const href =
    target && fragment ? `${target}${LIVE_ATLAS_IMPORT_PATH}${fragment}` : null;
  return (
    <section
      className="official-panel-soft my-4 flex flex-col gap-3 p-4"
      aria-label={copy.title}
    >
      <h2 className="font-semibold">{copy.title}</h2>
      {complete && offer && offer.performances.length > 0 ? (
        <fieldset className="flex flex-wrap gap-3">
          <legend>{copy.choose}</legend>
          {offer.performances.map((item) => (
            <label key={item.id} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="atlas-performance"
                checked={performance?.id === item.id}
                onChange={() => setChosen(item.id)}
              />
              {item.label}
            </label>
          ))}
        </fieldset>
      ) : null}
      <p className="text-sm">
        {!complete
          ? copy.incomplete
          : !fragment
            ? copy.unmapped
            : !target
              ? copy.unavailable
              : copy.hint}
      </p>
      {complete && performance ? (
        <ul className="text-sm">
          {songIds.map((id, index) => (
            <li key={id}>
              {songTitles[id]} —{" "}
              {eligible.includes(publicSongIds[index])
                ? LIVE_ATLAS_TRANSFER_COPY[locale].included
                : LIVE_ATLAS_TRANSFER_COPY[locale].excluded}
            </li>
          ))}
        </ul>
      ) : null}
      {href ? (
        <a
          className="official-button official-button-primary min-h-11"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy.title} ↗
        </a>
      ) : (
        <button className="official-button min-h-11" type="button" disabled>
          {copy.title}
        </button>
      )}
    </section>
  );
}

const LIVE_ATLAS_TRANSFER_COPY = {
  en: {
    included: "Will be sent to Atlas",
    excluded: "Not in this performance’s setlist; stays only in MyPick",
  },
  "zh-CN": {
    included: "将发送到 Atlas",
    excluded: "不在本场歌单中，仅保留在 MyPick",
  },
  ja: {
    included: "Atlas に送信",
    excluded: "この公演の曲ではないため MyPick にのみ残ります",
  },
  ko: {
    included: "Atlas로 전송",
    excluded: "이 공연의 곡이 아니므로 MyPick에만 유지됨",
  },
};
