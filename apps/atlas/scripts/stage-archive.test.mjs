import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import test, { after } from "node:test";
import ts from "typescript";

const source = new URL("../src/", import.meta.url);
const temporary = await mkdtemp(join(tmpdir(), "atlas-stage-archive-"));
after(async () => {
  const target = resolve(temporary);
  if (!target.startsWith(`${resolve(tmpdir())}${sep}atlas-stage-archive-`)) {
    throw new Error("Temporary test directory escaped its assigned parent");
  }
  await rm(target, { recursive: true, force: true });
});
await writeFile(join(temporary, "package.json"), '{"type":"module"}');
for (const file of [
  "contracts/strict.ts",
  "contracts/identity.ts",
  "contracts/public-reference.ts",
  "contracts/public-atlas-projection.ts",
  "features/events/event-routes.ts",
  "features/events/event-status.ts",
  "features/events/event-presentation.ts",
  "features/stage-archive/archive.ts",
  "i18n/stage-archive/messages.ts",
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

const {
  deriveStageArchive,
  compareStageOccurrences,
  reportStageArchiveCoverage,
} = await import(
  pathToFileURL(join(temporary, "features/stage-archive/archive.js"))
);
const { parsePublicAtlasProjectionValue } = await import(
  pathToFileURL(join(temporary, "contracts/public-atlas-projection.js"))
);
const { STAGE_ARCHIVE_MESSAGES } = await import(
  pathToFileURL(join(temporary, "i18n/stage-archive/messages.js"))
);
const rawProjection = JSON.parse(
  await readFile(
    new URL("generated/public-atlas-projection.v1.json", source),
    "utf8",
  ),
);
const projection = parsePublicAtlasProjectionValue(rawProjection);

test("real projected samples retain all ten appearances, including repeated songs", () => {
  const before = JSON.stringify(projection);
  const archive = deriveStageArchive(projection);
  assert.deepEqual(
    archive.songs.map((song) => song.occurrences.length),
    [3, 4, 3],
  );
  const rows = archive.songs.flatMap((song) => song.occurrences);
  assert.equal(new Set(rows.map((row) => row.key)).size, 10);
  assert.deepEqual(
    archive.songs[1].occurrences.map((row) => row.order),
    [22, 27, 22, 27],
  );
  assert.deepEqual(
    archive.songs[2].occurrences.map((row) => row.order),
    [24, 24, 29],
  );
  assert.equal(JSON.stringify(projection), before);
  for (const row of rows) {
    const performance = projection.groups
      .flatMap((g) => g.events)
      .flatMap((e) => e.performances)
      .find((p) => p.id === row.performanceId);
    assert.deepEqual(row.sourceUrls, performance.sourceUrls);
    assert.deepEqual(row.coverage, performance.coverage);
    assert.equal(row.sourceRevision, projection.sourceRevision);
    assert.ok(
      row.performanceHref.endsWith(`/${performance.id.split(":").at(-1)}/`),
    );
    assert.equal(row.canonicalSongHref, null);
    assert.equal(
      row.groupName,
      projection.groups.find(
        (group) => group.siteId === row.songId.split(":")[0],
      ).displayName,
    );
    assert.equal(Object.hasOwn(row, "versionNote"), false);
    assert.equal(Object.hasOwn(row, "section"), false);
    assert.equal(Object.hasOwn(row, "videoUrl"), false);
  }
});

test("two occurrences of one song in the same show remain independently comparable", () => {
  const song = deriveStageArchive(projection).songs[1];
  const [first, second] = song.occurrences;
  const pair = compareStageOccurrences(song, first.key, second.key);
  assert.equal(pair[0].performanceId, pair[1].performanceId);
  assert.deepEqual(
    pair.map((row) => row.order),
    [22, 27],
  );
  assert.equal(compareStageOccurrences(song, first.key, first.key), null);
  assert.equal(compareStageOccurrences(song, first.key, "missing"), null);
});

test("other-song keys and obsolete source-revision selections cannot borrow a replacement", () => {
  const archive = deriveStageArchive(projection);
  assert.equal(
    compareStageOccurrences(
      archive.songs[0],
      archive.songs[0].occurrences[0].key,
      archive.songs[1].occurrences[0].key,
    ),
    null,
  );
  const newer = structuredClone(projection);
  newer.sourceRevision = `sha256:${"a".repeat(64)}`;
  for (const group of newer.groups)
    for (const event of group.events)
      for (const performance of event.performances)
        for (const entry of performance.setlist)
          entry.songRef.sourceRevision = newer.sourceRevision;
  const updated = deriveStageArchive(newer);
  assert.equal(
    compareStageOccurrences(
      updated.songs[0],
      archive.songs[0].occurrences[0].key,
      archive.songs[0].occurrences[1].key,
    ),
    null,
  );
});

test("song navigation uses the exact existing resolver and rejects stale or hostile mappings", () => {
  const songId = "nearly-equal-joy:song:nearly-equal-joy";
  const exact = {
    entityId: songId,
    sourceRevision: projection.sourceRevision,
    canonicalHref: "https://joy.example/songs/nearly-equal-joy/",
  };
  const options = {
    canonicalSongLinks: [exact],
    canonicalSongSiteOrigins: { "nearly-equal-joy": "https://joy.example" },
  };
  assert.equal(
    deriveStageArchive(projection, options).songs[0].occurrences[0]
      .canonicalSongHref,
    exact.canonicalHref,
  );
  for (const override of [
    { sourceRevision: "obsolete" },
    { canonicalHref: "https://other.example/songs/nearly-equal-joy/" },
    { canonicalHref: "javascript:alert(1)" },
    {
      canonicalHref: "https://joy.example/songs/nearly-equal-joy/?memo=private",
    },
  ]) {
    assert.equal(
      deriveStageArchive(projection, {
        ...options,
        canonicalSongLinks: [{ ...exact, ...override }],
      }).songs[0].occurrences[0].canonicalSongHref,
      null,
    );
  }
});

test("missing references and source URLs are counted as unavailable instead of invented", () => {
  const changed = structuredClone(projection);
  const group = changed.groups.find((group) => group.siteId === "not-equal-me");
  const event = group.events.find((event) =>
    event.performances.some((p) => p.setlist.length),
  );
  event.performances[0].sourceUrls = [];
  event.performances[1].setlist.find((entry) =>
    entry.songRef.entityId.endsWith(":song:not-equal-me"),
  ).songRef.sourceRevision = "obsolete";
  const sample = deriveStageArchive(changed).songs[2];
  assert.equal(sample.occurrences.length, 1);
  assert.equal(sample.occurrences[0].order, 29);
  assert.equal(sample.unavailableCount, 2);
  assert.equal(
    compareStageOccurrences(sample, sample.occurrences[0].key, "missing"),
    null,
  );
});

test("preparation report uses the real projection contract and limits readiness to sample coverage", () => {
  const before = JSON.stringify(rawProjection);
  const ready = reportStageArchiveCoverage(rawProjection);
  assert.equal(ready.status, "ready");
  assert.deepEqual(
    ready.samples.map((row) => row.occurrenceCount),
    [3, 4, 3],
  );
  assert.deepEqual(
    ready.samples.map((row) => row.performanceCount),
    [2, 2, 2],
  );
  assert.equal(JSON.stringify(rawProjection), before);
  assert.deepEqual(
    reportStageArchiveCoverage({ ...rawProjection, schemaVersion: 999 }),
    { status: "invalid-projection" },
  );
  const invalid = structuredClone(rawProjection);
  invalid.groups[0].events[0].performances[0].setlist[0].songRef.sourceRevision =
    "obsolete";
  assert.deepEqual(reportStageArchiveCoverage(invalid), {
    status: "invalid-projection",
  });
  const missing = structuredClone(rawProjection);
  for (const group of missing.groups)
    for (const event of group.events)
      for (const performance of event.performances)
        for (const entry of performance.setlist)
          if (
            entry.songRef.entityId === "nearly-equal-joy:song:nearly-equal-joy"
          )
            entry.songRef.entityId = "nearly-equal-joy:song:nonfikushon";
  const partial = reportStageArchiveCoverage(missing);
  assert.equal(partial.status, "partial");
  assert.equal(partial.samples[0].comparable, false);
  assert.equal(partial.samples[0].occurrenceCount, 0);
  const archive = deriveStageArchive(parsePublicAtlasProjectionValue(missing));
  assert.equal(archive.songs[0].title, null);
  assert.deepEqual(archive.songs[0].occurrences, []);
});

test("all four locales explain scope, unavailable data, selection and occurrence numbering", () => {
  assert.deepEqual(Object.keys(STAGE_ARCHIVE_MESSAGES).sort(), [
    "en",
    "ja",
    "ko",
    "zh-CN",
  ]);
  for (const messages of Object.values(STAGE_ARCHIVE_MESSAGES)) {
    for (const value of Object.values(messages))
      if (typeof value === "string") assert.ok(value.trim());
    assert.match(messages.order(29), /29/);
    assert.match(messages.appearances(4), /4/);
    assert.match(messages.coverage(28, 29), /28/);
    assert.match(messages.coverage(28, 29), /29/);
    assert.match(messages.exclusions(1, 2), /1/);
  }
});
