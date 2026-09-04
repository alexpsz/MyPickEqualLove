import { parseLiveAtlasFragment } from "../../../../../src/utils/liveAtlasProtocol";
import type { PerformanceDetailViewModel } from "../events/event-presentation";
export interface LiveImportSource {
  readonly sourceRevision: string;
  readonly performances: readonly PerformanceDetailViewModel[];
}
export function resolveLiveImport(fragment: string, source: LiveImportSource) {
  const payload = parseLiveAtlasFragment(fragment);
  if (!payload || payload.sourceRevision !== source.sourceRevision) return null;
  const performance = source.performances.find(
    (item) =>
      item.performanceId === payload.performanceId &&
      item.eventId === payload.eventId,
  );
  if (
    !performance ||
    payload.songIds.some(
      (id) =>
        !performance.setlist.some((song) => song.songReference.entityId === id),
    )
  )
    return null;
  const songs = payload.songIds.map((id) => ({
    id,
    title: performance.setlist.find(
      (song) => song.songReference.entityId === id,
    )!.songTitle,
  }));
  return {
    performance,
    candidates: songs,
    songs: performance.setlist.filter(
      (song, index, all) =>
        payload.songIds.includes(song.songReference.entityId) &&
        all.findIndex(
          (item) => item.songReference.entityId === song.songReference.entityId,
        ) === index,
    ),
  };
}
