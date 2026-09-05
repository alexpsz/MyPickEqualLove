import type {
  ProjectionEvent,
  ProjectionExcludedItem,
  ProjectionGroup,
  ProjectionPerformance,
  ProjectionSetlistEntry,
  ProjectionVenueSnapshot,
  ProjectionUnresolvedItem,
  PublicAtlasProjectionV1,
} from "../../contracts/public-atlas-projection.js";
import type {
  AtlasLifecycle,
  AtlasVerificationStatus,
  ProjectionCoverage,
} from "../../contracts/public-atlas-projection.js";
import {
  parseNamespacedEntityId,
  type NamespacedEntityId,
  type PublicAtlasSiteId,
} from "../../contracts/identity.js";
import type {
  PublicEntityReference,
  ReadableFallbackSnapshot,
} from "../../contracts/public-reference.js";
import { eventHref, performanceHref } from "./event-routes.js";
import {
  summarizeEventStatus,
  sortEventPerformances,
  type EventStatusSummary,
} from "./event-status.js";

export interface EventEvidenceViewModel {
  readonly verificationStatus: AtlasVerificationStatus;
  readonly sourceUrls: readonly string[];
  readonly coverage: ProjectionCoverage;
  readonly excluded: readonly ProjectionExcludedItem[];
  readonly unresolved: readonly ProjectionUnresolvedItem[];
}

export type EventRecordAction =
  | {
      readonly kind: "record-event";
      readonly reference: PublicEntityReference<"event">;
    }
  | {
      readonly kind: "record-performance";
      readonly reference: PublicEntityReference<"performance">;
      readonly officialStartAt: string | null;
      readonly timezone: string;
    };

export type EventRecordHandler = (action: EventRecordAction) => void;

export interface ExactCanonicalSongLink {
  readonly entityId: NamespacedEntityId<"song">;
  readonly sourceRevision: string;
  readonly canonicalHref: string;
}

export interface ExactCanonicalEventLink {
  readonly entityId: NamespacedEntityId<"event">;
  readonly sourceRevision: string;
  readonly canonicalHref: string;
}

/**
 * An explicit coordinator-supplied policy, expected to be backed by the
 * registry adapter. Mapping rows never establish their own trusted origin.
 */
export type CanonicalSongSiteOrigins = Readonly<
  Partial<Record<PublicAtlasSiteId, string>>
>;

export interface EventPresentationOptions {
  readonly canonicalEventLinks?: readonly ExactCanonicalEventLink[];
  readonly canonicalSongLinks?: readonly ExactCanonicalSongLink[];
  readonly canonicalSongSiteOrigins?: CanonicalSongSiteOrigins;
  readonly groupNames?: Readonly<Partial<Record<PublicAtlasSiteId, string>>>;
  readonly groupAccents?: Readonly<Partial<Record<PublicAtlasSiteId, string>>>;
}

export interface EventListItemViewModel {
  readonly statusSummary: EventStatusSummary;
  readonly participatingSiteIds: readonly PublicAtlasSiteId[];
  readonly eventType: NonNullable<ProjectionEvent["eventType"]>;
  readonly years: readonly string[];
  readonly sortDate: string;
  readonly hasUpcoming: boolean;
  readonly venues: readonly string[];
  readonly eventId: NamespacedEntityId<"event">;
  readonly siteId: PublicAtlasSiteId;
  readonly groupName: string;
  readonly accentColor: string;
  readonly eventName: string;
  readonly venueName: string;
  readonly dateRange: string;
  readonly timezone: string;
  readonly lifecycle: AtlasLifecycle;
  readonly performanceCount: number;
  readonly isEventOnly: boolean;
  readonly evidence: EventEvidenceViewModel;
  readonly detailHref: string;
  readonly canonicalEventHref: string | null;
  readonly recordAction: EventRecordAction;
}

export interface PerformanceSummaryViewModel {
  readonly setlistStatus: "complete" | "partial" | "unavailable";
  readonly performanceId: NamespacedEntityId<"performance">;
  readonly performanceName: string;
  readonly venueName: string;
  readonly date: string;
  readonly timezone: string;
  readonly lifecycle: AtlasLifecycle;
  readonly setlistCount: number;
  readonly evidence: EventEvidenceViewModel;
  readonly detailHref: string;
  readonly recordAction: EventRecordAction;
}

export interface EventDetailViewModel extends EventListItemViewModel {
  readonly performances: readonly PerformanceSummaryViewModel[];
}

export interface SetlistSongViewModel {
  readonly order: number;
  readonly songReference: PublicEntityReference<"song">;
  readonly songTitle: string;
  readonly canonicalSongHref: string | null;
}

export interface PerformanceDetailViewModel extends PerformanceSummaryViewModel {
  readonly groupName: string;
  readonly eventId: NamespacedEntityId<"event">;
  readonly eventName: string;
  readonly eventDateRange: string;
  readonly eventDetailHref: string;
  readonly canonicalEventHref: string | null;
  readonly isSetlistAvailable: boolean;
  readonly setlist: readonly SetlistSongViewModel[];
}

export type StaticPublicReferenceContext =
  | {
      readonly status: "resolved";
      readonly sourceRevision: string;
      readonly siteId: PublicAtlasSiteId;
      readonly groupName: string;
      readonly event: {
        readonly id: NamespacedEntityId<"event">;
        readonly name: string;
        readonly dateRange: string;
        readonly venueName: string | null;
      };
      readonly performance: {
        readonly id: NamespacedEntityId<"performance">;
        readonly name: string;
        readonly date: string;
        readonly venueName: string | null;
      } | null;
      readonly canonicalEventHref: string | null;
    }
  | {
      readonly status: "stale" | "missing";
      readonly reference: PublicEntityReference<"event" | "performance">;
    };

function dateRangeLabel(dates: ProjectionEvent["dates"]): string {
  return dates.start === dates.end
    ? dates.start
    : `${dates.start} — ${dates.end}`;
}

function evidenceOf(
  item: Pick<
    ProjectionEvent | ProjectionPerformance,
    "verificationStatus" | "sourceUrls" | "coverage" | "excluded" | "unresolved"
  >,
): EventEvidenceViewModel {
  return {
    verificationStatus: item.verificationStatus,
    sourceUrls: item.sourceUrls,
    coverage: item.coverage,
    excluded: item.excluded,
    unresolved: item.unresolved,
  };
}

function factualVenueName(venue: ProjectionVenueSnapshot): string | null {
  return venue.nameStatus === "unpublished" ? null : venue.displayName;
}

function eventFallback(
  groupName: string,
  event: ProjectionEvent,
): ReadableFallbackSnapshot {
  return {
    groupName,
    title: event.displayName,
    date: event.dates.start,
    venueName: factualVenueName(event.venue),
  };
}

function performanceFallback(
  groupName: string,
  event: ProjectionEvent,
  performance: ProjectionPerformance,
): ReadableFallbackSnapshot {
  return {
    groupName,
    title: `${event.displayName} — ${performance.displayName}`,
    date: performance.date,
    venueName: factualVenueName(performance.venue),
  };
}

function eventAction(
  group: ProjectionGroup,
  event: ProjectionEvent,
  sourceRevision: string,
): EventRecordAction {
  return {
    kind: "record-event",
    reference: {
      entityId: event.id,
      sourceRevision,
      fallback: eventFallback(group.displayName, event),
    },
  };
}

function performanceAction(
  group: ProjectionGroup,
  event: ProjectionEvent,
  performance: ProjectionPerformance,
  sourceRevision: string,
): EventRecordAction {
  return {
    kind: "record-performance",
    officialStartAt: performance.startAt ?? null,
    timezone: performance.timezone,
    reference: {
      entityId: performance.id,
      sourceRevision,
      fallback: performanceFallback(group.displayName, event, performance),
    },
  };
}

function participantNames(
  group: ProjectionGroup,
  siteIds: readonly PublicAtlasSiteId[] | undefined,
  options: EventPresentationOptions,
): string {
  return (siteIds ?? [group.siteId])
    .map(
      (id) =>
        options.groupNames?.[id] ??
        (id === group.siteId ? group.displayName : id),
    )
    .join(" / ");
}

function withProjectionNames(
  projection: PublicAtlasProjectionV1,
  options: EventPresentationOptions,
): EventPresentationOptions {
  return {
    ...options,
    groupNames: {
      ...Object.fromEntries(
        projection.groups.map((group) => [group.siteId, group.displayName]),
      ),
      ...options.groupNames,
    },
  };
}

function mapEventSummary(
  group: ProjectionGroup,
  event: ProjectionEvent,
  sourceRevision: string,
  options: EventPresentationOptions,
): EventListItemViewModel {
  const groupName = participantNames(
    group,
    event.participatingSiteIds,
    options,
  );
  return {
    eventId: event.id,
    statusSummary: summarizeEventStatus(event.lifecycle, event.performances),
    participatingSiteIds: event.participatingSiteIds ?? [group.siteId],
    eventType: event.eventType ?? "concert",
    years: [
      ...new Set([
        event.dates.start.slice(0, 4),
        ...event.performances.map((performance) =>
          performance.date.slice(0, 4),
        ),
      ]),
    ],
    sortDate: event.dates.end,
    hasUpcoming:
      event.lifecycle === "scheduled" ||
      event.performances.some(
        (performance) => performance.lifecycle === "scheduled",
      ),
    venues: [
      ...new Set([
        event.venue.displayName,
        ...event.performances.map(
          (performance) => performance.venue.displayName,
        ),
      ]),
    ],
    siteId: group.siteId,
    groupName,
    accentColor: options.groupAccents?.[group.siteId] ?? "#b99b71",
    eventName: event.displayName,
    venueName: event.venue.displayName,
    dateRange: dateRangeLabel(event.dates),
    timezone: event.timezone,
    lifecycle: event.lifecycle,
    performanceCount: event.performances.length,
    isEventOnly: event.performances.length === 0,
    evidence: evidenceOf(event),
    detailHref: eventHref(event.id),
    canonicalEventHref: resolveExactCanonicalEventHref(
      {
        entityId: event.id,
        sourceRevision,
        fallback: eventFallback(groupName, event),
      },
      options.canonicalEventLinks,
      options.canonicalSongSiteOrigins,
    ),
    recordAction: eventAction(
      { ...group, displayName: groupName },
      event,
      sourceRevision,
    ),
  };
}

function mapPerformanceSummary(
  group: ProjectionGroup,
  event: ProjectionEvent,
  performance: ProjectionPerformance,
  sourceRevision: string,
  options: EventPresentationOptions,
): PerformanceSummaryViewModel {
  const groupName = participantNames(
    group,
    performance.participatingSiteIds,
    options,
  );
  return {
    performanceId: performance.id,
    setlistStatus:
      performance.setlistStatus ??
      (performance.setlist.length
        ? performance.verificationStatus === "verified"
          ? "complete"
          : "partial"
        : "unavailable"),
    performanceName: performance.displayName,
    venueName: performance.venue.displayName,
    date: performance.date,
    timezone: performance.timezone,
    lifecycle: performance.lifecycle,
    setlistCount: performance.setlist.length,
    evidence: evidenceOf(performance),
    detailHref: performanceHref(performance.id),
    recordAction: performanceAction(
      { ...group, displayName: groupName },
      event,
      performance,
      sourceRevision,
    ),
  };
}

function parseTrustedSiteOrigin(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username !== "" ||
      url.password !== "" ||
      url.search !== "" ||
      url.hash !== "" ||
      url.pathname !== "/" ||
      url.href !== `${url.origin}/`
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * A song link is intentionally unavailable unless an explicit site-origin
 * policy and exactly one full-ID mapping agree with the accepted reference.
 */
export function resolveExactCanonicalSongHref(
  songReference: PublicEntityReference<"song">,
  canonicalSongLinks: readonly ExactCanonicalSongLink[] = [],
  canonicalSongSiteOrigins?: CanonicalSongSiteOrigins,
): string | null {
  const parsedSongId = parseNamespacedEntityId(songReference.entityId);
  if (!parsedSongId.ok || parsedSongId.value.kind !== "song") {
    return null;
  }

  const candidatesForSong = canonicalSongLinks.filter(
    (candidate) => candidate.entityId === songReference.entityId,
  );
  if (candidatesForSong.length !== 1) {
    return null;
  }

  const candidate = candidatesForSong[0];
  if (candidate.sourceRevision !== songReference.sourceRevision) {
    return null;
  }

  const trustedOrigin = parseTrustedSiteOrigin(
    canonicalSongSiteOrigins?.[parsedSongId.value.siteId],
  );
  if (!trustedOrigin) {
    return null;
  }

  try {
    const url = new URL(candidate.canonicalHref);
    if (
      url.protocol !== "https:" ||
      url.username !== "" ||
      url.password !== "" ||
      url.search !== "" ||
      url.hash !== "" ||
      url.origin !== trustedOrigin ||
      url.pathname !== `/songs/${parsedSongId.value.localId}/`
    ) {
      return null;
    }
    return candidate.canonicalHref;
  } catch {
    return null;
  }
}

export function resolveExactCanonicalEventHref(
  eventReference: PublicEntityReference<"event">,
  canonicalEventLinks: readonly ExactCanonicalEventLink[] = [],
  canonicalSiteOrigins?: CanonicalSongSiteOrigins,
): string | null {
  const parsedEventId = parseNamespacedEntityId(eventReference.entityId);
  if (!parsedEventId.ok || parsedEventId.value.kind !== "event") return null;

  const candidates = canonicalEventLinks.filter(
    (candidate) => candidate.entityId === eventReference.entityId,
  );
  if (
    candidates.length !== 1 ||
    candidates[0].sourceRevision !== eventReference.sourceRevision
  ) {
    return null;
  }

  const trustedOrigin = parseTrustedSiteOrigin(
    canonicalSiteOrigins?.[parsedEventId.value.siteId],
  );
  if (!trustedOrigin) return null;

  try {
    const url = new URL(candidates[0].canonicalHref);
    return url.protocol === "https:" &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      url.origin === trustedOrigin &&
      /^\/live\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(url.pathname)
      ? candidates[0].canonicalHref
      : null;
  } catch {
    return null;
  }
}

function mapSetlistEntry(
  entry: ProjectionSetlistEntry,
  options: EventPresentationOptions,
): SetlistSongViewModel {
  return {
    order: entry.order,
    songReference: entry.songRef,
    songTitle: entry.songRef.fallback.title,
    canonicalSongHref: resolveExactCanonicalSongHref(
      entry.songRef,
      options.canonicalSongLinks,
      options.canonicalSongSiteOrigins,
    ),
  };
}

function findEvent(
  projection: PublicAtlasProjectionV1,
  eventId: NamespacedEntityId<"event">,
): { readonly group: ProjectionGroup; readonly event: ProjectionEvent } | null {
  for (const group of projection.groups) {
    const event = group.events.find((candidate) => candidate.id === eventId);
    if (event) {
      return { group, event };
    }
  }
  return null;
}

function findPerformance(
  projection: PublicAtlasProjectionV1,
  performanceId: NamespacedEntityId<"performance">,
): {
  readonly group: ProjectionGroup;
  readonly event: ProjectionEvent;
  readonly performance: ProjectionPerformance;
} | null {
  for (const group of projection.groups) {
    for (const event of group.events) {
      const performance = event.performances.find(
        (candidate) => candidate.id === performanceId,
      );
      if (performance) {
        return { group, event, performance };
      }
    }
  }
  return null;
}

/** Maps only a C0-accepted projection; it never parses authoring data. */
export function mapEventList(
  projection: PublicAtlasProjectionV1,
  options: EventPresentationOptions = {},
): readonly EventListItemViewModel[] {
  options = withProjectionNames(projection, options);
  return projection.groups.flatMap((group) =>
    group.events.map((event) =>
      mapEventSummary(group, event, projection.sourceRevision, options),
    ),
  );
}

export function mapEventDetail(
  projection: PublicAtlasProjectionV1,
  eventId: NamespacedEntityId<"event">,
  options: EventPresentationOptions = {},
): EventDetailViewModel | null {
  options = withProjectionNames(projection, options);
  const found = findEvent(projection, eventId);
  if (!found) {
    return null;
  }
  return {
    ...mapEventSummary(
      found.group,
      found.event,
      projection.sourceRevision,
      options,
    ),
    performances: sortEventPerformances(found.event.performances).map(
      (performance) =>
        mapPerformanceSummary(
          found.group,
          found.event,
          performance,
          projection.sourceRevision,
          options,
        ),
    ),
  };
}

export function mapPerformanceDetail(
  projection: PublicAtlasProjectionV1,
  performanceId: NamespacedEntityId<"performance">,
  options: EventPresentationOptions = {},
): PerformanceDetailViewModel | null {
  options = withProjectionNames(projection, options);
  const found = findPerformance(projection, performanceId);
  if (!found) {
    return null;
  }
  return {
    ...mapPerformanceSummary(
      found.group,
      found.event,
      found.performance,
      projection.sourceRevision,
      options,
    ),
    groupName: participantNames(
      found.group,
      found.performance.participatingSiteIds,
      options,
    ),
    eventId: found.event.id,
    eventName: found.event.displayName,
    eventDateRange: dateRangeLabel(found.event.dates),
    eventDetailHref: eventHref(found.event.id),
    canonicalEventHref: resolveExactCanonicalEventHref(
      {
        entityId: found.event.id,
        sourceRevision: projection.sourceRevision,
        fallback: eventFallback(
          participantNames(
            found.group,
            found.event.participatingSiteIds,
            options,
          ),
          found.event,
        ),
      },
      options.canonicalEventLinks,
      options.canonicalSongSiteOrigins,
    ),
    isSetlistAvailable: found.performance.setlist.length > 0,
    setlist: found.performance.setlist.map((entry) =>
      mapSetlistEntry(entry, options),
    ),
  };
}

/** Resolves saved public references against one accepted immutable projection. */
export function resolveStaticPublicReference(
  projection: PublicAtlasProjectionV1,
  reference: PublicEntityReference<"event" | "performance">,
  options: EventPresentationOptions = {},
): StaticPublicReferenceContext {
  options = withProjectionNames(projection, options);
  if (reference.sourceRevision !== projection.sourceRevision) {
    return { status: "stale", reference };
  }

  const parsed = parseNamespacedEntityId(reference.entityId);
  if (
    !parsed.ok ||
    (parsed.value.kind !== "event" && parsed.value.kind !== "performance")
  ) {
    return { status: "missing", reference };
  }

  let found: {
    readonly group: ProjectionGroup;
    readonly event: ProjectionEvent;
  };
  let performance: ProjectionPerformance | null;
  if (parsed.value.kind === "event") {
    const eventResult = findEvent(projection, parsed.value.id);
    if (!eventResult) return { status: "missing", reference };
    found = eventResult;
    performance = null;
  } else {
    const performanceResult = findPerformance(projection, parsed.value.id);
    if (!performanceResult) return { status: "missing", reference };
    found = performanceResult;
    performance = performanceResult.performance;
  }

  const groupName = participantNames(
    found.group,
    performance
      ? performance.participatingSiteIds
      : found.event.participatingSiteIds,
    options,
  );
  const eventReference: PublicEntityReference<"event"> = {
    entityId: found.event.id,
    sourceRevision: projection.sourceRevision,
    fallback: eventFallback(
      participantNames(found.group, found.event.participatingSiteIds, options),
      found.event,
    ),
  };
  return {
    status: "resolved",
    sourceRevision: projection.sourceRevision,
    siteId: found.group.siteId,
    groupName,
    event: {
      id: found.event.id,
      name: found.event.displayName,
      dateRange: dateRangeLabel(found.event.dates),
      venueName: factualVenueName(found.event.venue),
    },
    performance: performance
      ? {
          id: performance.id,
          name: performance.displayName,
          date: performance.date,
          venueName: factualVenueName(performance.venue),
        }
      : null,
    canonicalEventHref: resolveExactCanonicalEventHref(
      eventReference,
      options.canonicalEventLinks,
      options.canonicalSongSiteOrigins,
    ),
  };
}
