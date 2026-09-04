import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validateHistoricalEvents,
  historicalLifecycle,
  appendHistoricalEvents,
} from "./historical-events.mjs";
const fixture = () =>
  JSON.parse(
    readFileSync(
      new URL("../../src/projects/live-events.json", import.meta.url),
      "utf8",
    ),
  );
test("historical catalog validates and covers every required group/year", () => {
  assert.equal(validateHistoricalEvents(fixture()).coverage.length, 23);
});
test("past dates never establish completed lifecycle", () => {
  assert.equal(
    historicalLifecycle([{ date: "2017-09-05", lifecycle: "unknown" }]),
    "unknown",
  );
  assert.equal(
    historicalLifecycle([
      { lifecycle: "completed" },
      { lifecycle: "postponed" },
    ]),
    "postponed",
  );
  assert.equal(
    historicalLifecycle([
      { lifecycle: "completed" },
      { lifecycle: "cancelled" },
    ]),
    "unknown",
  );
});
test("participants and unavailable setlists are enforced", () => {
  for (const mutate of [
    (c) => c.events[0].siteIds.push(c.events[0].siteIds[0]),
    (c) => (c.events[0].performances[0].siteIds = []),
    (c) => (c.events[0].performances[0].setlistStatus = "complete"),
  ]) {
    const c = fixture();
    mutate(c);
    assert.throws(() => validateHistoricalEvents(c));
  }
});
test("official multi-date Laqua mini-live contains both dates and exact stage time", () => {
  const event = fixture().events.find((e) =>
    e.sourceUrls.includes("https://equal-love.jp/schedule/detail/61"),
  );
  for (const date of ["2017-09-05", "2017-09-06"])
    assert.ok(
      event.performances.some(
        (p) => p.date === date && p.startAt === `${date}T09:00:00.000Z`,
      ),
    );
});
test("festival opening time is not artist stage time", () => {
  const event = fixture().events.find((e) =>
    e.sourceUrls.includes("https://equal-love.jp/schedule/detail/1190"),
  );
  assert.ok(
    event.performances.every((p) => p.venue === "Zepp Tokyo" && !p.startAt),
  );
});
test("append retains pre-existing event identity and creates namespaced records", () => {
  const original = { id: "retained", performances: [] };
  const groups = ["equal-love", "not-equal-me", "nearly-equal-joy"].map(
    (siteId) => ({ siteId, events: siteId === "equal-love" ? [original] : [] }),
  );
  appendHistoricalEvents(groups, fixture());
  assert.equal(groups[0].events[0], original);
  const events = groups.flatMap((g) => g.events).slice(1);
  assert.ok(events.every((e) => e.id.includes(":event:")));
  assert.ok(
    events
      .flatMap((e) => e.performances)
      .every(
        (p) => p.setlistStatus === "unavailable" && p.setlist.length === 0,
      ),
  );
});
test("reported sports-day music is one joint performance without invented stage time", () => {
  const event = fixture().events.find((e) =>
    e.sourceUrls.includes("https://equal-love.jp/schedule/detail/5555"),
  );
  assert.equal(event.performances.length, 1);
  assert.equal(event.performances[0].siteIds.length, 3);
  assert.equal(event.performances[0].lifecycle, "completed");
  assert.equal(event.performances[0].startAt, undefined);
  assert.ok(
    event.sourceUrls.includes(
      "https://prtimes.jp/main/html/rd/p/000003461.000013546.html",
    ),
  );
});
