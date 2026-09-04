import type {
  JourneyDocumentReadResult,
  ExperienceMode,
} from "../../contracts/journey-document.js";

export interface RecapCount {
  readonly label: string;
  readonly count: number;
}
export interface AnnualRecap {
  readonly year: number;
  readonly total: number;
  readonly modes: Readonly<Record<ExperienceMode, number>>;
  readonly groups: readonly RecapCount[];
  readonly venues: readonly RecapCount[];
  readonly songs: readonly RecapCount[];
  readonly unknownGroups: number;
  readonly unknownVenues: number;
}

/** Read-only lossy projection: identifiers, notes and raw storage never escape. */
export function aggregateAnnualRecaps(
  read: JourneyDocumentReadResult,
  groupNames?: Readonly<Record<string, string>>,
): readonly AnnualRecap[] {
  if (read.status !== "valid") return [];
  const displayGroupName = (value: string) =>
    groupNames && Object.hasOwn(groupNames, value) ? groupNames[value] : value;
  const years = new Map<
    number,
    {
      total: number;
      modes: Record<ExperienceMode, number>;
      groups: Map<string, number>;
      venues: Map<string, number>;
      songs: Map<string, RecapCount>;
      unknownGroups: number;
      unknownVenues: number;
    }
  >();
  const increment = (map: Map<string, number>, label: string) =>
    map.set(label, (map.get(label) ?? 0) + 1);
  for (const journey of read.value.journeys) {
    const fallback =
      journey.subject.kind === "public-reference"
        ? journey.subject.reference.fallback
        : journey.subject.fallback;
    const group =
      journey.subject.kind === "public-reference"
        ? journey.subject.reference.fallback.groupName
        : null;
    for (const entry of journey.experienceEntries) {
      const year = new Date(entry.occurredAt).getUTCFullYear();
      let bucket = years.get(year);
      if (!bucket) {
        bucket = {
          total: 0,
          modes: { "in-person": 0, livestream: 0, archive: 0 },
          groups: new Map(),
          venues: new Map(),
          songs: new Map(),
          unknownGroups: 0,
          unknownVenues: 0,
        };
        years.set(year, bucket);
      }
      bucket.total++;
      bucket.modes[entry.mode]++;
      if (group) increment(bucket.groups, displayGroupName(group));
      else bucket.unknownGroups++;
      if (fallback.venueName) increment(bucket.venues, fallback.venueName);
      else bucket.unknownVenues++;
      const seen = new Set<string>();
      for (const song of entry.songRefs) {
        if (seen.has(song.entityId)) continue;
        seen.add(song.entityId);
        const previous = bucket.songs.get(song.entityId);
        bucket.songs.set(song.entityId, {
          label:
            previous?.label ??
            `${displayGroupName(song.fallback.groupName)} · ${song.fallback.title}`,
          count: (previous?.count ?? 0) + 1,
        });
      }
    }
  }
  const sorted = (values: RecapCount[]) =>
    values.sort(
      (a, b) =>
        b.count - a.count ||
        (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
    );
  const counts = (map: Map<string, number>) =>
    sorted([...map].map(([label, count]) => ({ label, count })));
  return [...years]
    .sort(([a], [b]) => b - a)
    .map(([year, bucket]) => ({
      year,
      total: bucket.total,
      modes: bucket.modes,
      groups: counts(bucket.groups),
      venues: counts(bucket.venues),
      songs: sorted([...bucket.songs.values()]),
      unknownGroups: bucket.unknownGroups,
      unknownVenues: bucket.unknownVenues,
    }));
}
