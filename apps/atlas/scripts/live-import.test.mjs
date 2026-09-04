import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const cache = new Map();
function load(relative) {
  const path = resolve(root, relative).replace(/\.js$/, ".ts");
  if (cache.has(path)) return cache.get(path);
  const module = { exports: {} };
  cache.set(path, module.exports);
  const output = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  new Function("require", "module", "exports", output)(
    (id) =>
      id.startsWith(".")
        ? load(resolve(dirname(path), /\.[tj]s$/.test(id) ? id : `${id}.ts`))
        : require(id),
    module,
    module.exports,
  );
  return module.exports;
}
const protocol = load("src/utils/liveAtlasProtocol.ts");
const { resolveLiveImport } = load(
  "apps/atlas/src/features/live-import/resolve-live-import.ts",
);
const { mapPerformanceDetail } = load(
  "apps/atlas/src/features/events/event-presentation.ts",
);
const { recordPublicExperience } = load(
  "apps/atlas/src/features/events/public-experience-recorder.ts",
);
const { parsePublicAtlasProjectionValue } = load(
  "apps/atlas/src/contracts/public-atlas-projection.ts",
);
const projection = parsePublicAtlasProjectionValue(
  JSON.parse(
    readFileSync(
      resolve(root, "apps/atlas/src/generated/public-atlas-projection.v1.json"),
      "utf8",
    ),
  ),
);
const links = JSON.parse(
  readFileSync(
    resolve(root, "apps/atlas/src/generated/canonical-mypick-links.v1.json"),
    "utf8",
  ),
);
const performances = projection.groups.flatMap((group) =>
  group.events
    .filter((event) => links.events[event.id])
    .flatMap((event) =>
      event.performances.map((performance) =>
        mapPerformanceDetail(projection, performance.id),
      ),
    ),
);
const songs = Object.fromEntries(
  ["equal-love", "nearly-equal-joy", "not-equal-me"].flatMap((site) =>
    JSON.parse(
      readFileSync(resolve(root, `src/projects/${site}/songs.json`), "utf8"),
    ).map((song) => [`${site}:song:${song.id}`, song.title.ja]),
  ),
);
const source = {
  sourceRevision: projection.sourceRevision,
  performances,
  songs,
};
const performance = performances[0];
const payload = {
  version: 1,
  groupId: "equal-love",
  eventId: performance.eventId,
  performanceId: performance.performanceId,
  sourceRevision: projection.sourceRevision,
  songIds: [
    ...new Set(performance.setlist.map((song) => song.songReference.entityId)),
  ].slice(0, 6),
};
const raw = (value) =>
  protocol.LIVE_ATLAS_FRAGMENT_PREFIX +
  encodeURIComponent(JSON.stringify(value));
test("bounded allowlist roundtrip and no private fields emitted", () => {
  const fragment = protocol.encodeLiveAtlasFragment({
    ...payload,
    nickname: "secret",
    memo: "private",
  });
  assert.deepEqual(protocol.parseLiveAtlasFragment(fragment), payload);
  assert.ok(!decodeURIComponent(fragment).includes("secret"));
  for (const value of [
    "",
    "#live-atlas=%",
    "#live-atlas=" + "x".repeat(4097),
    raw({ ...payload, version: 2 }),
    raw({ ...payload, songIds: [] }),
    raw({ ...payload, songIds: [...payload.songIds, "equal-love:song:extra"] }),
    raw({ ...payload, songIds: Array(6).fill(payload.songIds[0]) }),
    raw({ ...payload, memo: "private" }),
    raw({ ...payload, performanceId: "not-equal-me:performance:x:y" }),
    raw({
      ...payload,
      songIds: [...payload.songIds.slice(1), "not-equal-me:song:x"],
    }),
  ])
    assert.equal(protocol.parseLiveAtlasFragment(value), null);
});
test("only configured HTTPS origins or explicit loopback test origins", () => {
  for (const value of [
    undefined,
    "javascript:alert(1)",
    "http://external.example",
    "https://user:pass@example.com",
    "https://example.com/?q=x",
    "https://example.com/path",
  ])
    assert.equal(protocol.liveAtlasTargetOrigin(value), null);
  assert.equal(
    protocol.liveAtlasTargetOrigin("http://127.0.0.1:3301"),
    "http://127.0.0.1:3301",
  );
});
test("unconfigured target renders a disabled entry, while incomplete boards cannot create a link", () => {
  const { LiveAtlasEntry } = load("src/components/LiveAtlasEntry.tsx");
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const previous = process.env.NEXT_PUBLIC_ATLAS_ORIGIN;
  delete process.env.NEXT_PUBLIC_ATLAS_ORIGIN;
  try {
    const offer = {
      groupId: payload.groupId,
      eventId: payload.eventId,
      sourceRevision: payload.sourceRevision,
      performances: [
        {
          id: payload.performanceId,
          localId: "day1",
          label: "DAY 1",
          songIds: payload.songIds,
        },
      ],
    };
    const songIds = payload.songIds.map((id) => id.split(":")[2]);
    const props = {
      offer,
      songIds,
      songTitles: {},
      contextId: "day1",
      locale: "en",
    };
    const disabled = renderToStaticMarkup(createElement(LiveAtlasEntry, props));
    assert.match(disabled, /Atlas is not configured/);
    assert.match(disabled, /<button[^>]*disabled/);
    assert.doesNotMatch(disabled, /<a /);
    process.env.NEXT_PUBLIC_ATLAS_ORIGIN = "http://127.0.0.1:3302";
    const incomplete = renderToStaticMarkup(
      createElement(LiveAtlasEntry, { ...props, songIds: songIds.slice(1) }),
    );
    assert.match(incomplete, /Choose all six/);
    assert.doesNotMatch(incomplete, /<a /);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ATLAS_ORIGIN;
    else process.env.NEXT_PUBLIC_ATLAS_ORIGIN = previous;
  }
});
test("prepared mapping, revision, unknown songs and unknown performances fail closed", () => {
  assert.equal(Object.keys(links.events).length, 4);
  assert.ok(resolveLiveImport(raw(payload), source));
  for (const value of [
    { ...payload, sourceRevision: "sha256:" + "0".repeat(64) },
    {
      ...payload,
      songIds: [...payload.songIds.slice(1), "equal-love:song:invented"],
    },
    {
      ...payload,
      performanceId: "equal-love:performance:kokuritsu_2026:invented",
    },
  ])
    assert.equal(resolveLiveImport(raw(value), source), null);
});
test("both days and catalog-only way-home remain visible but only verified performance songs are saveable", () => {
  const second = performances.find(
    (item) =>
      item.eventId === performance.eventId &&
      item.performanceId !== performance.performanceId,
  );
  const dayTwoOnly = second.setlist.find(
    (song) =>
      !performance.setlist.some(
        (item) => item.songReference.entityId === song.songReference.entityId,
      ),
  );
  const catalogOnly = Object.keys(songs).find(
    (id) =>
      id.startsWith("equal-love:") &&
      !performances.some((item) =>
        item.setlist.some((song) => song.songReference.entityId === id),
      ),
  );
  assert.ok(dayTwoOnly);
  assert.ok(catalogOnly);
  const mixed = {
    ...payload,
    songIds: [
      ...payload.songIds.slice(0, 4),
      dayTwoOnly.songReference.entityId,
      catalogOnly,
    ],
  };
  assert.equal(resolveLiveImport(raw(mixed), source), null);
  const allowed = mixed.songIds.filter((id) =>
    performance.setlist.some((song) => song.songReference.entityId === id),
  );
  const preview = resolveLiveImport(
    raw({ ...mixed, songIds: allowed }),
    source,
  );
  assert.equal(preview.candidates.length, 4);
  assert.equal(preview.songs.length, 4);
  assert.equal(mixed.songIds.length, 6);
});
test("confirmation reuses exactly one Journey CAS; conflicts do not retry", async () => {
  const preview = resolveLiveImport(raw(payload), source);
  for (const outcome of ["committed", "conflict"]) {
    let writes = 0;
    const repository = {
      read: async () => ({ status: "absent" }),
      compareAndWrite: async (input) => {
        writes++;
        assert.equal(input.next.journeys.length, 1);
        return outcome === "committed"
          ? { status: "committed", readback: { value: input.next } }
          : { status: "conflict" };
      },
    };
    const result = await recordPublicExperience(repository, {
      reference: preview.performance.recordAction.reference,
      journeyId: "live_journey",
      entryId: "live_entry",
      mode: "in-person",
      occurredAt: "2026-06-20T08:30:00.000Z",
      highlight: "Encore",
      songRefs: preview.songs.slice(0, 3).map((song) => song.songReference),
      now: "2026-09-05T00:00:00.000Z",
    });
    assert.equal(writes, 1);
    assert.equal(result.status, outcome === "committed" ? "saved" : "blocked");
    if (outcome === "conflict") assert.equal(result.reason, "write-conflict");
  }
});
