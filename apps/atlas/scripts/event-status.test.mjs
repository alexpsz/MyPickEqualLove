import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import test, { after } from "node:test";
import ts from "typescript";

const source = new URL("../src/", import.meta.url);
const temporary = await mkdtemp(join(tmpdir(), "atlas-event-status-"));
after(() => rm(temporary, { recursive: true, force: true }));
await writeFile(join(temporary, "package.json"), '{"type":"module"}');
for (const file of [
  "contracts/experience-limits.ts",
  "features/events/event-status.ts",
  "i18n/events/messages.ts",
  "i18n/events/status-messages.ts",
]) {
  const target = join(temporary, file.replace(/\.ts$/, ".js"));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(
    target,
    ts.transpileModule(await readFile(new URL(file, source), "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.ES2022,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  );
}
const { summarizeEventStatus, sortEventPerformances } = await import(
  pathToFileURL(join(temporary, "features/events/event-status.js"))
);
const { formatEventStatus } = await import(
  pathToFileURL(join(temporary, "i18n/events/status-messages.js"))
);
const performances = (...statuses) =>
  statuses.map((lifecycle) => ({ lifecycle }));

test("derived parent postponement or cancellation never claims the entire tour is affected", () => {
  for (const overall of ["postponed", "cancelled"]) {
    const summary = summarizeEventStatus(
      overall,
      performances("scheduled", "postponed", "cancelled"),
    );
    for (const locale of ["zh-CN", "en", "ja", "ko"]) {
      const copy = formatEventStatus(summary, locale);
      assert.match(copy.label, /3/);
      assert.doesNotMatch(
        copy.label,
        /延期|取消|Postponed|Cancelled|연기|취소|中止/,
      );
    }
    const copy = formatEventStatus(summary, "zh-CN");
    assert.match(copy.detail, /已排期 1/);
    assert.match(copy.detail, /已延期 1/);
    assert.match(copy.detail, /已取消 1/);
    assert.match(copy.detail, /活动记录状态/);
    assert.doesNotMatch(copy.detail, /活动整体/);
  }
  assert.equal(
    formatEventStatus(summarizeEventStatus("unknown", []), "zh-CN").detail,
    "暂无已收录场次",
  );
});

test("zero performances does not manufacture an event or schedule status", () => {
  for (const state of [
    "unknown",
    "scheduled",
    "completed",
    "cancelled",
    "postponed",
  ]) {
    const result = summarizeEventStatus(state, []);
    assert.equal(result.overall, state);
    assert.equal(result.kind, "no-performances");
    assert.equal(result.total, 0);
  }
});
test("uniform source states remain counts, not promoted parent lifecycle", () => {
  for (const state of [
    "unknown",
    "scheduled",
    "completed",
    "cancelled",
    "postponed",
  ]) {
    const result = summarizeEventStatus("unknown", performances(state, state));
    assert.equal(result.kind, "uniform");
    assert.equal(result.overall, "unknown");
    assert.deepEqual(result.counts, [{ status: state, count: 2 }]);
  }
});
test("mixed cancellation and postponement stay visible without cancelling the whole event", () => {
  const result = summarizeEventStatus(
    "scheduled",
    performances("cancelled", "postponed", "scheduled", "unknown"),
  );
  assert.equal(result.overall, "scheduled");
  assert.equal(result.kind, "mixed");
  assert.equal(result.counts.length, 4);
  for (const state of ["completed", "cancelled", "postponed"])
    assert.equal(
      summarizeEventStatus(state, performances("scheduled")).overall,
      state,
    );
});
test("real JOY tour explains 14 announced, 9 scheduled and 5 unconfirmed without current-date inference", async () => {
  const projection = JSON.parse(
    await readFile(
      new URL("generated/public-atlas-projection.v1.json", source),
      "utf8",
    ),
  );
  const event = projection.groups
    .flatMap((g) => g.events)
    .find((e) => e.id.endsWith("history-nearly-equal-joy-3599"));
  const result = summarizeEventStatus(event.lifecycle, event.performances);
  assert.equal(result.overall, "unknown");
  assert.equal(result.total, 14);
  assert.equal(result.kind, "mixed");
  assert.deepEqual(result.counts, [
    { status: "scheduled", count: 9 },
    { status: "unknown", count: 5 },
  ]);
  const original = JSON.stringify(event.performances);
  const sorted = sortEventPerformances(event.performances);
  assert.equal(JSON.stringify(event.performances), original);
  assert.deepEqual(
    sorted.slice(0, 5).map((p) => p.date),
    ["2026-08-18", "2026-08-19", "2026-08-19", "2026-09-02", "2026-09-02"],
  );
  assert.equal(
    new Set(event.performances.map((p) => p.venue.displayName)).size,
    7,
  );
  for (const locale of ["zh-CN", "en", "ja", "ko"]) {
    const copy = formatEventStatus(result, locale);
    assert.match(copy.label, /14/);
    assert.match(copy.detail, /9/);
    assert.match(copy.detail, /5/);
  }
});
test("same-date start times sort stably with unknown times last and no invented values", () => {
  const rows = [
    { date: "2026-09-05", id: "missing-a" },
    { date: "2026-09-05", startAt: "2026-09-05T10:00:00.000Z", id: "late" },
    { date: "2026-09-05", startAt: "2026-09-05T05:30:00.000Z", id: "early" },
    { date: "2026-09-05", id: "missing-b" },
  ];
  const sorted = sortEventPerformances(rows);
  assert.deepEqual(
    sorted.map((p) => p.id),
    ["early", "late", "missing-a", "missing-b"],
  );
  assert.equal(sorted[2].startAt, undefined);
  assert.equal(rows[0].id, "missing-a");
});
