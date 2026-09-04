import assert from "node:assert/strict";

export const HISTORICAL_EVENTS_PATH = "src/projects/live-events.json";
const UNPUBLISHED_VENUE = "会場未公表";
const venueSnapshot = (name) =>
  name === null
    ? { displayName: UNPUBLISHED_VENUE, nameStatus: "unpublished" }
    : { displayName: name };
export const EVENT_TYPES = [
  "concert",
  "tour",
  "anniversary",
  "graduation",
  "fan-club",
  "festival",
  "release",
  "livestream",
];
const SITES = ["equal-love", "nearly-equal-joy", "not-equal-me"];
const date = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const url = (value) => {
  const parsed = new URL(value);
  return parsed.protocol === "https:" && !parsed.username && !parsed.password;
};
const keys = (value, allowed) => {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  assert.ok(
    Object.keys(value).every((key) => allowed.includes(key)),
    "unknown historical catalog field",
  );
};

export function validateHistoricalEvents(catalog) {
  keys(catalog, ["schemaVersion", "asOf", "events", "coverage"]);
  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.asOf, "2026-09-04");
  assert.ok(Array.isArray(catalog.events));
  assert.ok(Array.isArray(catalog.coverage));
  const ids = new Set();
  for (const event of catalog.events) {
    keys(event, [
      "id",
      "title",
      "type",
      "siteIds",
      "timezone",
      "sourceUrls",
      "performances",
      "series",
      "announcedOn",
    ]);
    assert.match(event.id, /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/);
    assert.ok(!ids.has(event.id), `duplicate event ${event.id}`);
    ids.add(event.id);
    assert.ok(typeof event.title === "string" && event.title.trim());
    assert.ok(EVENT_TYPES.includes(event.type));
    assert.ok(
      event.siteIds.length > 0 &&
        event.siteIds.every((id) => SITES.includes(id)),
    );
    assert.equal(new Set(event.siteIds).size, event.siteIds.length);
    assert.ok(event.sourceUrls.length > 0 && event.sourceUrls.every(url));
    if (event.announcedOn)
      assert.ok(date(event.announcedOn) && event.announcedOn <= catalog.asOf);
    assert.ok(typeof event.timezone === "string");
    new Intl.DateTimeFormat("en", { timeZone: event.timezone });
    assert.ok(
      event.performances.length > 0,
      `${event.id}: no confirmed performance`,
    );
    const performanceIds = new Set();
    for (const performance of event.performances) {
      keys(performance, [
        "id",
        "label",
        "date",
        "venue",
        "siteIds",
        "lifecycle",
        "sourceUrls",
        "setlistStatus",
        "startAt",
      ]);
      assert.match(performance.id, /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/);
      assert.ok(!performanceIds.has(performance.id));
      performanceIds.add(performance.id);
      assert.ok(date(performance.date));
      if (performance.date > catalog.asOf)
        assert.ok(
          date(event.announcedOn) && event.announcedOn <= catalog.asOf,
          "upcoming performance needs an announcement by the census cutoff",
        );
      assert.ok(
        performance.venue === null ||
          (typeof performance.venue === "string" && performance.venue.trim()),
      );
      assert.ok(
        typeof performance.label === "string" && performance.label.trim(),
      );
      assert.ok(
        [
          "scheduled",
          "completed",
          "cancelled",
          "postponed",
          "unknown",
        ].includes(performance.lifecycle),
      );
      assert.ok(
        performance.sourceUrls.length > 0 && performance.sourceUrls.every(url),
      );
      assert.ok(
        performance.siteIds.length > 0 &&
          performance.siteIds.every((id) => event.siteIds.includes(id)),
      );
      assert.equal(
        new Set(performance.siteIds).size,
        performance.siteIds.length,
      );
      // This catalog supplements the protected, verified setlists in live-experiences.
      assert.equal(performance.setlistStatus, "unavailable");
      if (performance.startAt) {
        assert.match(
          performance.startAt,
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/,
        );
        assert.ok(Number.isFinite(Date.parse(performance.startAt)));
        assert.equal(
          new Date(performance.startAt).toISOString(),
          performance.startAt,
        );
        const parts = new Intl.DateTimeFormat("en-CA", {
          timeZone: event.timezone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(Date.parse(performance.startAt));
        const local = Object.fromEntries(
          parts.map(({ type, value }) => [type, value]),
        );
        assert.equal(
          `${local.year}-${local.month}-${local.day}`,
          performance.date,
        );
      }
    }
  }
  const coverageKeys = new Set();
  for (const item of catalog.coverage) {
    keys(item, ["siteId", "year", "status", "sourceUrls", "gaps"]);
    assert.ok(SITES.includes(item.siteId));
    assert.ok(
      Number.isInteger(item.year) && item.year >= 2017 && item.year <= 2026,
    );
    assert.ok(["partial", "complete"].includes(item.status));
    assert.ok(item.sourceUrls.length > 0 && item.sourceUrls.every(url));
    assert.ok(Array.isArray(item.gaps));
    assert.ok(item.gaps.every((gap) => typeof gap === "string" && gap.trim()));
    assert.ok(item.status !== "complete" || item.gaps.length === 0);
    const key = `${item.siteId}:${item.year}`;
    assert.ok(!coverageKeys.has(key));
    coverageKeys.add(key);
  }
  for (const [siteId, first] of [
    ["equal-love", 2017],
    ["not-equal-me", 2019],
    ["nearly-equal-joy", 2022],
  ]) {
    for (let year = first; year <= 2026; year++)
      assert.ok(
        coverageKeys.has(`${siteId}:${year}`),
        `missing coverage ${siteId}:${year}`,
      );
  }
  return catalog;
}

export function appendHistoricalEvents(groups, catalog) {
  validateHistoricalEvents(catalog);
  for (const event of catalog.events) {
    const group = groups.find((item) => item.siteId === event.siteIds[0]);
    const eventId = `${group.siteId}:event:${event.id}`;
    assert.ok(
      !groups.some((item) =>
        item.events.some((existing) => existing.id === eventId),
      ),
    );
    const dates = event.performances.map((item) => item.date).sort();
    const evidence = (sourceUrls) => ({
      verificationStatus: "verified",
      sourceUrls,
      coverage: { included: 1, total: 1 },
      excluded: [],
      unresolved: [],
    });
    const performances = event.performances.map((performance) => ({
      id: `${group.siteId}:performance:${event.id}:${performance.id}`,
      displayName: performance.label,
      venue: venueSnapshot(performance.venue),
      date: performance.date,
      ...(performance.startAt ? { startAt: performance.startAt } : {}),
      timezone: event.timezone,
      lifecycle: performance.lifecycle,
      setlist: [],
      participatingSiteIds: performance.siteIds,
      setlistStatus: performance.setlistStatus,
      ...evidence(performance.sourceUrls),
    }));
    group.events.push({
      id: eventId,
      displayName: event.title,
      venue: venueSnapshot(event.performances[0].venue),
      dates: { start: dates[0], end: dates.at(-1) },
      timezone: event.timezone,
      lifecycle: historicalLifecycle(performances),
      participatingSiteIds: event.siteIds,
      eventType: event.type,
      ...(event.series ? { series: event.series } : {}),
      performances,
      ...evidence(event.sourceUrls),
    });
  }
}

export function historicalLifecycle(performances) {
  const states = new Set(performances.map((item) => item.lifecycle));
  if (states.size === 1) return performances[0].lifecycle;
  if (states.has("postponed")) return "postponed";
  if (states.has("unknown")) return "unknown";
  if (states.has("scheduled")) return "scheduled";
  // A partly cancelled series is not a wholly completed Event.
  return "unknown";
}
