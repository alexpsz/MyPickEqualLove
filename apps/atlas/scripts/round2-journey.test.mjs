import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { after, test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const source = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const output = await mkdtemp(join(tmpdir(), "atlas-round2-"));
after(() => rm(output, { recursive: true, force: true }));
const files = [
  "contracts/strict.ts",
  "contracts/identity.ts",
  "contracts/public-reference.ts",
  "contracts/public-atlas-projection.ts",
  "contracts/experience-limits.ts",
  "contracts/journey-document.ts",
  "ports/journey-repository.ts",
  "ports/restore-plan.ts",
  "backup/backup-codec.ts",
  "storage/journey-storage.ts",
  "features/journey/journey-controller.ts",
  "features/expectations/expectations.ts",
  "features/setlist-chapters/chapters.ts",
  "features/setlist-chapters/samples.ts",
  "share/creative-png.ts",
];
for (const file of files) {
  const path = join(output, file.replace(/\.ts$/, ".js"));
  await mkdir(dirname(path), { recursive: true });
  let javascript = ts.transpileModule(
    await readFile(join(source, file), "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ES2022,
      },
    },
  ).outputText;
  javascript = javascript.replace(
    /(from\s+["'])(\.[^"']+)(["'])/g,
    (_, a, b, c) => `${a}${/\.[^/]+$/.test(b) ? b : `${b}.js`}${c}`,
  );
  await writeFile(path, javascript);
}
const load = (path) => import(pathToFileURL(join(output, path)).href);
const doc = await load("contracts/journey-document.js");
const projectionContract = await load("contracts/public-atlas-projection.js");
const projection = projectionContract.parsePublicAtlasProjectionValue(
  JSON.parse(
    await readFile(
      join(source, "generated/public-atlas-projection.v1.json"),
      "utf8",
    ),
  ),
);
const expect = await load("features/expectations/expectations.js");
const chapter = await load("features/setlist-chapters/chapters.js");
const samples = (await load("features/setlist-chapters/samples.js"))
  .CHAPTER_SAMPLE_PERFORMANCE_IDS;
const controller = await load("features/journey/journey-controller.js");
const storage = await load("storage/journey-storage.js");
const port = await load("ports/journey-repository.js");
const backup = await load("backup/backup-codec.js");
const share = await load("share/creative-png.js");
const now = "2026-09-09T01:00:00.000Z",
  later = "2026-09-09T02:00:00.000Z";
const eventId = doc.eventIdForPerformance(samples[0]);
const songIds = expect
  .expectedSongCandidates(projection, eventId)
  .slice(0, 3)
  .map((song) => song.entityId);
function expectation(current = null, id = "expect-one") {
  return expect.saveExpectation(current, projection, {
    id,
    eventId,
    performanceId: samples[0],
    songIds,
    privateText: "SECRET 私人 🫶",
    now,
  });
}
function work() {
  return {
    id: "work-one",
    title: "Private interpretation",
    performances: samples.map((id) =>
      chapter.chapterPerformance(projection, id),
    ),
    createdAt: now,
    updatedAt: now,
  };
}
function store(raw = null) {
  return {
    raw,
    writes: 0,
    getItem() {
      return this.raw;
    },
    setItem(_key, value) {
      this.writes++;
      this.raw = value;
    },
    removeItem() {
      this.writes++;
      this.raw = null;
    },
  };
}
async function write(repository, current, next) {
  const input = port.validateCompareAndWriteJourneyInput({
    expectedRevision: current
      ? { state: "present", revision: current.revision }
      : { state: "absent" },
    next,
  });
  assert.equal(input.ok, true);
  return repository.compareAndWrite(input.value);
}

test("legacy read and compatibility view do not write; first save retains original entries", async () => {
  const legacy = {
    schemaVersion: 1,
    revision: 8,
    updatedAt: now,
    journeys: [],
  };
  const raw = ` ${JSON.stringify(legacy)}\n`;
  const medium = store(raw);
  const repository = new storage.LocalStorageJourneyRepository(medium);
  const read = await repository.read();
  assert.equal(read.value.schemaVersion, 1);
  assert.deepEqual(doc.currentJourneyDocument(read.value).expectations, []);
  assert.equal(medium.writes, 0);
  assert.equal(medium.raw, raw);
  const result = await write(repository, legacy, expectation(legacy));
  assert.equal(result.status, "committed");
  assert.equal(result.readback.value.schemaVersion, 2);
  assert.equal(result.readback.value.revision, 9);
  assert.equal(result.readback.value.journeys.length, 0);
});
test("expectation freezes source and text without creating attendance", () => {
  const value = expectation();
  assert.equal(value.journeys.length, 0);
  assert.equal(value.expectations[0].snapshot.privateText, "SECRET 私人 🫶");
  assert.throws(() => expectation(value), /frozen/);
  assert.throws(
    () =>
      expect.saveExpectation(null, projection, {
        id: "x",
        eventId,
        performanceId: samples[1],
        songIds,
        privateText: "",
        now,
      }),
    /Unknown performance/,
  );
  assert.throws(
    () =>
      expect.saveExpectation(null, projection, {
        id: "x",
        eventId,
        performanceId: null,
        songIds: ["invalid"],
        privateText: "",
        now,
      }),
    /Unknown song/,
  );
});
test("expectation association requires a real matching experience and preserves the frozen snapshot", () => {
  let value = expectation();
  const before = JSON.stringify(value.expectations[0].snapshot);
  assert.throws(() =>
    expect.associateExpectation(
      value,
      "expect-one",
      { journeyId: "missing", experienceEntryId: "missing" },
      later,
    ),
  );
  value = controller.recordPublicJourney(value, {
    journeyId: "journey-one",
    reference: value.expectations[0].snapshot.performanceRef,
    now: later,
  }).document;
  assert.equal(
    expect.matchingExperiences(value, value.expectations[0]).length,
    0,
  );
  value = controller.addJourneyExperienceEntry(value, "journey-one", {
    entryId: "entry-one",
    mode: "archive",
    occurredAt: later,
    memo: "private actual memory",
    highlights: [],
    songRefs: [],
    now: later,
  });
  value = expect.associateExpectation(
    value,
    "expect-one",
    { journeyId: "journey-one", experienceEntryId: "entry-one" },
    later,
  );
  assert.equal(JSON.stringify(value.expectations[0].snapshot), before);
  assert.equal(value.journeys.length, 1);
  value = controller.deleteJourneyExperienceEntry(
    value,
    "journey-one",
    "entry-one",
    later,
  );
  assert.equal(
    expect.matchingExperiences(value, value.expectations[0]).length,
    0,
  );
  assert.equal(JSON.stringify(value.expectations[0].snapshot), before);
});
test("legacy journey mutations preserve both new collections", () => {
  let value = chapter.saveChapterWork(expectation(), work(), now);
  const frozen = JSON.stringify([value.expectations, value.setlistChapters]);
  value = controller.createLocalCustomJourney(value, {
    journeyId: "local-one",
    localEventId: "custom-one",
    title: "My event",
    date: null,
    venueName: null,
    intent: "planned",
    now: later,
  });
  value = controller.updateJourneyIntent(
    value,
    "local-one",
    "interested",
    later,
  );
  value = controller.deleteJourneyRecord(value, "local-one", later);
  assert.equal(
    JSON.stringify([value.expectations, value.setlistChapters]),
    frozen,
  );
});
test("two samples keep actual occurrence order including excluded overture gap", () => {
  const value = chapter.saveChapterWork(null, work(), now);
  assert.equal(value.journeys.length, 0);
  assert.equal(
    value.setlistChapters[0].performances[0].setlistSnapshot[0].order,
    1,
  );
  assert.equal(
    value.setlistChapters[0].performances[1].setlistSnapshot[0].order,
    2,
  );
  assert.equal(
    value.setlistChapters[0].performances[1].setlistSnapshot.at(-1).order,
    29,
  );
  for (const p of value.setlistChapters[0].performances)
    for (const row of p.setlistSnapshot) assert.ok(row.songRef.sourceRevision);
});
test("chapters validate partition coverage, duplicate performances and frozen source", () => {
  const initial = work();
  const bad = structuredClone(initial);
  bad.performances[0].chapters[0].startOrder = 2;
  assert.throws(() => chapter.saveChapterWork(null, bad, now), /partition/);
  const value = chapter.saveChapterWork(null, initial, now);
  const changed = structuredClone(initial);
  changed.performances[0].setlistSnapshot[0].order = 999;
  assert.throws(
    () => chapter.saveChapterWork(value, changed, later),
    /source snapshot/,
  );
  assert.throws(
    () =>
      chapter.saveChapterWork(
        null,
        {
          ...initial,
          performances: [initial.performances[0], initial.performances[0]],
        },
        now,
      ),
    /distinct/,
  );
});
test("duplicate songs remain distinct setlist occurrences", () => {
  const value = work();
  const p = value.performances[0];
  p.setlistSnapshot = [
    p.setlistSnapshot[0],
    { ...p.setlistSnapshot[0], order: 2 },
    { ...p.setlistSnapshot[0], order: 3 },
  ];
  p.chapters = [1, 2, 3].map((order) => ({
    ...p.chapters[0],
    id: `part-${order}`,
    startOrder: order,
    endOrder: order,
  }));
  value.performances = [p];
  const saved = chapter.saveChapterWork(null, value, now);
  assert.equal(
    saved.setlistChapters[0].performances[0].setlistSnapshot.length,
    3,
  );
});
test("each performance allows exactly three through six personal chapters", () => {
  for (const count of [2, 3, 6, 7]) {
    const draft = work();
    draft.performances = [draft.performances[0]];
    const p = draft.performances[0];
    p.chapters = Array.from({ length: count }, (_, index) => ({
      id: `part-${index}`,
      title: String(index + 1),
      startOrder:
        p.setlistSnapshot[
          Math.floor((index * p.setlistSnapshot.length) / count)
        ].order,
      endOrder:
        p.setlistSnapshot[
          Math.floor(((index + 1) * p.setlistSnapshot.length) / count) - 1
        ].order,
      privateText: "Personal interpretation",
    }));
    if (count === 3 || count === 6)
      assert.equal(
        chapter.saveChapterWork(null, draft, now).setlistChapters[0]
          .performances[0].chapters.length,
        count,
      );
    else
      assert.throws(
        () => chapter.saveChapterWork(null, draft, now),
        /three to six/,
      );
  }
});
test("v2 exact keys and future versions fail closed with original raw", () => {
  const current = expectation();
  const invalid = JSON.stringify({ ...current, mystery: "secret" });
  assert.equal(doc.parseJourneyDocument(invalid).status, "invalid");
  assert.equal(doc.parseJourneyDocument(invalid).raw, invalid);
  const future = '{"schemaVersion":3,"future":"retained"}';
  assert.equal(doc.parseJourneyDocument(future).status, "future-version");
  assert.equal(doc.parseJourneyDocument(future).raw, future);
});
test("stale writes preserve newer works", async () => {
  const current = expectation();
  const medium = store(JSON.stringify(current));
  const repository = new storage.LocalStorageJourneyRepository(medium);
  const newer = expectation(current, "expect-two");
  assert.equal((await write(repository, current, newer)).status, "committed");
  const savedRaw = medium.raw;
  assert.equal(
    (
      await write(
        repository,
        current,
        chapter.saveChapterWork(current, work(), now),
      )
    ).status,
    "conflict",
  );
  assert.equal(medium.raw, savedRaw);
});
test("failed write restores exact prior v1 raw", async () => {
  const legacy = {
    schemaVersion: 1,
    revision: 0,
    updatedAt: now,
    journeys: [],
  };
  const raw = ` \n${JSON.stringify(legacy)}\n`;
  const medium = store(raw);
  let fail = true;
  medium.setItem = function (_key, value) {
    this.raw = value;
    this.writes++;
    if (fail) {
      fail = false;
      throw new Error("quota");
    }
  };
  const repository = new storage.LocalStorageJourneyRepository(medium);
  const result = await write(repository, legacy, expectation(legacy));
  assert.equal(result.status, "failure");
  assert.equal(medium.raw, raw);
});
test("new backup preserves works; old whole replacement explicitly counts deletions", () => {
  const current = chapter.saveChapterWork(expectation(), work(), now);
  const encoded = backup.encodeAtlasBackup({
    exportedAt: later,
    journey: current,
  });
  const roundTrip = backup.parseAtlasBackup(encoded);
  assert.equal(roundTrip.status, "valid");
  assert.deepEqual(roundTrip.value.journey, current);
  const old = JSON.stringify({
    productFamilySiteId: "atlas",
    schemaVersion: 1,
    exportedAt: now,
    journey: { schemaVersion: 1, revision: 0, updatedAt: now, journeys: [] },
  });
  const result = backup.dryRunAtlasBackupRestore({
    import: {
      status: "selected",
      raw: old,
      limits: { maximumBytes: backup.ATLAS_BACKUP_MAX_BYTES },
    },
    current,
    now: later,
    transaction: {
      expectedRevision: { state: "present", revision: current.revision },
      availableBytes: backup.ATLAS_BACKUP_MAX_BYTES,
    },
  });
  assert.equal(result.status, "ready");
  assert.equal(result.applyPlan.summary.expectations.deleted, 1);
  assert.equal(result.applyPlan.summary.setlistChapters.deleted, 1);
  assert.equal(result.applyPlan.replacement.schemaVersion, 2);
  assert.equal(current.expectations.length, 1);
});
test("unselected private text and internal properties have no share projection", () => {
  const blocks = [
    { heading: "My note", text: "SECRET", memo: "NEVER", id: "private-id" },
  ];
  const empty = share.createCreativeShareSnapshot(
    "Expectations",
    ["Public event"],
    blocks,
    [],
    true,
    "Separate summary",
  );
  assert.doesNotMatch(JSON.stringify(empty), /SECRET|NEVER|private-id|memo/);
  const explicit = share.createCreativeShareSnapshot(
    "Expectations",
    [],
    blocks,
    [0],
    false,
    "",
  );
  assert.match(JSON.stringify(explicit), /SECRET/);
  assert.doesNotMatch(JSON.stringify(explicit), /NEVER|private-id/);
  assert.throws(() =>
    share.createCreativeShareSnapshot("Title", [], blocks, [5], false, ""),
  );
});
test("draw plan wraps long CJK and graphemes without truncating selected text", () => {
  const content = "私人故事👩‍👩‍👧‍👧한글日本語".repeat(30);
  const snapshot = share.createCreativeShareSnapshot(
    "Story",
    [],
    [{ heading: "Chapter", text: content }],
    [0],
    false,
    "",
  );
  const plan = share.creativeDrawPlan(
    snapshot,
    (text, size) => Array.from(text).length * size * 0.6,
  );
  assert.equal(plan.width, 1080);
  assert.ok(plan.height > 630);
  assert.equal(
    plan.lines
      .filter((line) => line.size === 28)
      .map((line) => line.text)
      .join(""),
    content,
  );
  assert.ok(plan.lines.every((line) => line.y < plan.height));
});
