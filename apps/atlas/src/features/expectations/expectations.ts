import {
  currentJourneyDocument,
  eventIdForPerformance,
  parseJourneyDocumentValue,
  type JourneyDocument,
  type JourneyDocumentV2,
  type EventExpectation,
} from "../../contracts/journey-document.js";
import type { PublicAtlasProjectionV1 } from "../../contracts/public-atlas-projection.js";
import type { PublicEntityReference } from "../../contracts/public-reference.js";

export function expectationChoices(projection: PublicAtlasProjectionV1) {
  return projection.groups.flatMap((group) =>
    group.events.map((event) => ({
      group,
      event,
      eventRef: {
        entityId: event.id,
        sourceRevision: projection.sourceRevision,
        fallback: {
          groupName: group.displayName,
          title: event.displayName,
          date: event.dates.start,
          venueName:
            event.venue.nameStatus === "unpublished"
              ? null
              : event.venue.displayName,
        },
      } satisfies PublicEntityReference<"event">,
    })),
  );
}
export function expectedSongCandidates(
  projection: PublicAtlasProjectionV1,
  eventId: string,
) {
  const choice = expectationChoices(projection).find(
    (row) => row.event.id === eventId,
  );
  if (!choice) return [];
  const groupIds = choice.event.participatingSiteIds ?? [choice.group.siteId];
  return [
    ...new Map(
      projection.groups
        .filter((group) => groupIds.includes(group.siteId))
        .flatMap((group) =>
          group.events.flatMap((event) =>
            event.performances.flatMap((p) =>
              p.setlist.map((row) => row.songRef),
            ),
          ),
        )
        .map((ref) => [ref.entityId, ref]),
    ).values(),
  ];
}
export function nextCreativeDocument(
  current: JourneyDocument | null,
  now: string,
): JourneyDocumentV2 {
  return {
    ...(current
      ? currentJourneyDocument(current)
      : {
          schemaVersion: 2 as const,
          journeys: [],
          expectations: [],
          setlistChapters: [],
        }),
    revision: current ? current.revision + 1 : 0,
    updatedAt: now,
  };
}
export function saveExpectation(
  current: JourneyDocument | null,
  projection: PublicAtlasProjectionV1,
  input: {
    id: string;
    eventId: string;
    performanceId: string | null;
    songIds: readonly string[];
    privateText: string;
    now: string;
  },
): JourneyDocumentV2 {
  if (!input.songIds.length && !input.privateText.trim())
    throw new Error("Choose songs or write an expectation");
  const choice = expectationChoices(projection).find(
    (row) => row.event.id === input.eventId,
  );
  if (!choice) throw new Error("Unknown event");
  const performance = input.performanceId
    ? choice.event.performances.find((p) => p.id === input.performanceId)
    : null;
  if (input.performanceId && !performance)
    throw new Error("Unknown performance");
  const candidates = expectedSongCandidates(projection, input.eventId);
  const songRefs = input.songIds.map((id) => {
    const ref = candidates.find((song) => song.entityId === id);
    if (!ref) throw new Error("Unknown song");
    return ref;
  });
  const next = nextCreativeDocument(current, input.now);
  if (next.expectations.some((item) => item.id === input.id))
    throw new Error("A frozen expectation cannot be edited");
  const expectation: EventExpectation = {
    id: input.id,
    snapshot: {
      capturedAt: input.now,
      eventRef: choice.eventRef,
      performanceRef: performance
        ? {
            entityId: performance.id,
            sourceRevision: projection.sourceRevision,
            fallback: {
              groupName: choice.group.displayName,
              title: performance.displayName,
              date: performance.date,
              venueName:
                performance.venue.nameStatus === "unpublished"
                  ? null
                  : performance.venue.displayName,
            },
          }
        : null,
      songRefs,
      privateText: input.privateText.trim(),
    },
    comparisonTarget: null,
  };
  return currentJourneyDocument(
    parseJourneyDocumentValue({
      ...next,
      expectations: [...next.expectations, expectation],
    }),
  );
}
export function matchingExperiences(
  document: JourneyDocument,
  expectation: EventExpectation,
) {
  return document.journeys.flatMap((journey) => {
    if (journey.subject.kind !== "public-reference") return [];
    const ref = journey.subject.reference;
    const eventId = ref.entityId.includes(":performance:")
      ? eventIdForPerformance(ref.entityId)
      : ref.entityId;
    if (
      eventId !== expectation.snapshot.eventRef.entityId ||
      (expectation.snapshot.performanceRef &&
        ref.entityId !== expectation.snapshot.performanceRef.entityId)
    )
      return [];
    return journey.experienceEntries.map((entry) => ({ journey, entry }));
  });
}
export function associateExpectation(
  current: JourneyDocument,
  expectationId: string,
  target: EventExpectation["comparisonTarget"],
  now: string,
): JourneyDocumentV2 {
  const next = nextCreativeDocument(current, now);
  const expectation = next.expectations.find(
    (item) => item.id === expectationId,
  );
  if (!expectation) throw new Error("Expectation no longer exists");
  if (
    target &&
    !matchingExperiences(current, expectation).some(
      ({ journey, entry }) =>
        journey.id === target.journeyId &&
        entry.id === target.experienceEntryId,
    )
  )
    throw new Error(
      "Choose a real experience for the same event and performance",
    );
  return currentJourneyDocument(
    parseJourneyDocumentValue({
      ...next,
      expectations: next.expectations.map((item) =>
        item.id === expectationId
          ? { ...item, comparisonTarget: target }
          : item,
      ),
    }),
  );
}
