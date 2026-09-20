import type { NamespacedEntityId } from "../../contracts/identity.js";
import {
  parsePublicAtlasProjectionValue,
  type AtlasVerificationStatus,
  type ProjectionCoverage,
  type PublicAtlasProjectionV1,
} from "../../contracts/public-atlas-projection.js";
import { performanceHref } from "../events/event-routes.js";
import {
  resolveExactCanonicalSongHref,
  type EventPresentationOptions,
} from "../events/event-presentation.js";

export const STAGE_ARCHIVE_SAMPLE_SONG_IDS = [
  "nearly-equal-joy:song:nearly-equal-joy",
  "nearly-equal-joy:song:denwabangou-oshie-te",
  "not-equal-me:song:not-equal-me",
] as const;

export interface StageOccurrence {
  readonly key: string;
  readonly songId: NamespacedEntityId<"song">;
  readonly sourceRevision: string;
  readonly eventId: NamespacedEntityId<"event">;
  readonly performanceId: NamespacedEntityId<"performance">;
  readonly eventName: string;
  readonly performanceName: string;
  readonly groupName: string;
  readonly date: string;
  readonly timezone: string;
  readonly startAt: string | null;
  readonly venueName: string | null;
  readonly order: number;
  readonly performanceHref: string;
  readonly canonicalSongHref: string | null;
  readonly sourceUrls: readonly string[];
  readonly coverage: ProjectionCoverage;
  readonly verificationStatus: AtlasVerificationStatus;
  readonly excludedCount: number;
  readonly unresolvedCount: number;
}

export interface StageArchiveSong {
  readonly songId: string;
  readonly title: string | null;
  readonly groupName: string | null;
  readonly occurrences: readonly StageOccurrence[];
  readonly unavailableCount: number;
}

export interface StageArchive {
  readonly sourceRevision: string;
  readonly songs: readonly StageArchiveSong[];
}

/** Only a view of accepted public data: no authoring, media or private records. */
export function deriveStageArchive(
  projection: PublicAtlasProjectionV1,
  options: EventPresentationOptions = {},
): StageArchive {
  const songs = STAGE_ARCHIVE_SAMPLE_SONG_IDS.map((songId) => {
    const sourceGroup = projection.groups.find(
      (group) => group.siteId === songId.split(":")[0],
    );
    const displayGroupName = sourceGroup
      ? (options.groupNames?.[sourceGroup.siteId] ?? sourceGroup.displayName)
      : null;
    const occurrences: StageOccurrence[] = [];
    let title: string | null = null;
    let groupName: string | null = null;
    let unavailableCount = 0;
    for (const group of projection.groups) {
      for (const event of group.events) {
        for (const performance of event.performances) {
          for (const entry of performance.setlist) {
            if (entry.songRef.entityId !== songId) continue;
            if (
              entry.songRef.sourceRevision !== projection.sourceRevision ||
              performance.sourceUrls.length === 0 ||
              performance.setlistStatus === "unavailable"
            ) {
              unavailableCount += 1;
              continue;
            }
            title ??= entry.songRef.fallback.title;
            groupName ??= displayGroupName ?? entry.songRef.fallback.groupName;
            occurrences.push({
              key: JSON.stringify([
                projection.sourceRevision,
                performance.id,
                entry.order,
                entry.songRef.entityId,
              ]),
              songId: entry.songRef.entityId,
              sourceRevision: projection.sourceRevision,
              eventId: event.id,
              performanceId: performance.id,
              eventName: event.displayName,
              performanceName: performance.displayName,
              groupName: displayGroupName ?? entry.songRef.fallback.groupName,
              date: performance.date,
              timezone: performance.timezone,
              startAt: performance.startAt ?? null,
              venueName:
                performance.venue.nameStatus === "unpublished"
                  ? null
                  : performance.venue.displayName,
              order: entry.order,
              performanceHref: performanceHref(performance.id),
              canonicalSongHref: resolveExactCanonicalSongHref(
                entry.songRef,
                options.canonicalSongLinks,
                options.canonicalSongSiteOrigins,
              ),
              sourceUrls: performance.sourceUrls,
              coverage: performance.coverage,
              verificationStatus: performance.verificationStatus,
              excludedCount: performance.excluded.length,
              unresolvedCount: performance.unresolved.length,
            });
          }
        }
      }
    }
    occurrences.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.startAt ?? `${a.date}T99`).localeCompare(
          b.startAt ?? `${b.date}T99`,
        ) ||
        a.performanceId.localeCompare(b.performanceId) ||
        a.order - b.order,
    );
    return { songId, title, groupName, occurrences, unavailableCount };
  });
  return { sourceRevision: projection.sourceRevision, songs };
}

/** A stale selection or another song's key must never select a substitute. */
export function compareStageOccurrences(
  song: StageArchiveSong,
  firstKey: string,
  secondKey: string,
): readonly [StageOccurrence, StageOccurrence] | null {
  if (firstKey === secondKey) return null;
  const first = song.occurrences.find((entry) => entry.key === firstKey);
  const second = song.occurrences.find((entry) => entry.key === secondKey);
  if (
    !first ||
    !second ||
    first.songId !== song.songId ||
    second.songId !== song.songId ||
    first.sourceRevision !== second.sourceRevision
  ) {
    return null;
  }
  return [first, second];
}

export type StageArchiveCoverageReport =
  | { readonly status: "invalid-projection" }
  | {
      readonly status: "ready" | "partial";
      readonly sourceRevision: string;
      readonly samples: readonly {
        readonly songId: string;
        readonly occurrenceCount: number;
        readonly performanceCount: number;
        readonly unavailableCount: number;
        readonly comparable: boolean;
      }[];
    };

/**
 * Read-only preparation report. Readiness covers these samples, not history.
 * It does not establish publication approval, artifact hashes or freshness.
 */
export function reportStageArchiveCoverage(
  value: unknown,
): StageArchiveCoverageReport {
  let projection: PublicAtlasProjectionV1;
  try {
    projection = parsePublicAtlasProjectionValue(value);
  } catch {
    return { status: "invalid-projection" };
  }
  const archive = deriveStageArchive(projection);
  const samples = archive.songs.map((song) => ({
    songId: song.songId,
    occurrenceCount: song.occurrences.length,
    performanceCount: new Set(
      song.occurrences.map((entry) => entry.performanceId),
    ).size,
    unavailableCount: song.unavailableCount,
    comparable: song.occurrences.length >= 2,
  }));
  return {
    status: samples.every(
      (sample) => sample.comparable && sample.unavailableCount === 0,
    )
      ? "ready"
      : "partial",
    sourceRevision: archive.sourceRevision,
    samples,
  };
}
