import {
  currentJourneyDocument,
  parseJourneyDocumentValue,
  type ChapterPerformance,
  type JourneyDocument,
  type SetlistChapterWork,
} from "../../contracts/journey-document.js";
import type { PublicAtlasProjectionV1 } from "../../contracts/public-atlas-projection.js";
import {
  expectationChoices,
  nextCreativeDocument,
} from "../expectations/expectations.js";

export function chapterPerformance(
  projection: PublicAtlasProjectionV1,
  id: string,
): ChapterPerformance {
  for (const { group, event } of expectationChoices(projection)) {
    const p = event.performances.find((item) => item.id === id);
    if (!p) continue;
    if (p.setlist.length < 3)
      throw new Error("No collected setlist for this performance");
    return {
      performanceRef: {
        entityId: p.id,
        sourceRevision: projection.sourceRevision,
        fallback: {
          groupName: group.displayName,
          title: `${event.displayName} · ${p.displayName}`,
          date: p.date,
          venueName:
            p.venue.nameStatus === "unpublished" ? null : p.venue.displayName,
        },
      },
      setlistSnapshot: p.setlist.map((row) => ({
        order: row.order,
        songRef: row.songRef,
      })),
      chapters: Array.from({ length: 3 }, (_, index) => ({
        id: `chapter-${index + 1}`,
        title: String(index + 1),
        startOrder: p.setlist[Math.floor((index * p.setlist.length) / 3)].order,
        endOrder:
          p.setlist[Math.floor(((index + 1) * p.setlist.length) / 3) - 1].order,
        privateText: "",
      })),
    };
  }
  throw new Error("Unknown performance");
}
export function saveChapterWork(
  current: JourneyDocument | null,
  work: SetlistChapterWork,
  now: string,
) {
  const next = nextCreativeDocument(current, now);
  const existing = next.setlistChapters.find((item) => item.id === work.id);
  if (
    existing &&
    (existing.createdAt !== work.createdAt ||
      JSON.stringify(
        existing.performances.map((p) => [p.performanceRef, p.setlistSnapshot]),
      ) !==
        JSON.stringify(
          work.performances.map((p) => [p.performanceRef, p.setlistSnapshot]),
        ))
  )
    throw new Error("The saved source snapshot cannot be replaced");
  return currentJourneyDocument(
    parseJourneyDocumentValue({
      ...next,
      setlistChapters: existing
        ? next.setlistChapters.map((item) =>
            item.id === work.id ? { ...work, updatedAt: now } : item,
          )
        : [...next.setlistChapters, { ...work, updatedAt: now }],
    }),
  );
}
export function deleteCreativeWork(
  current: JourneyDocument,
  kind: "expectations" | "setlistChapters",
  id: string,
  now: string,
) {
  const next = nextCreativeDocument(current, now);
  return currentJourneyDocument(
    parseJourneyDocumentValue({
      ...next,
      [kind]: next[kind].filter((item) => item.id !== id),
    }),
  );
}
