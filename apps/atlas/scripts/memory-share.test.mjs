import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const typescript = require("typescript");
const react = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const atlasRoot = resolve(scriptDirectory, "..");
const sourceRoot = join(atlasRoot, "src");
const compiledRoot = await mkdtemp(join(tmpdir(), "atlas-memory-share-"));
const reactJsxRuntimeUrl = pathToFileURL(
  require.resolve("react/jsx-runtime"),
).href;
const reactStubUrl = pathToFileURL(
  join(compiledRoot, "react-test-stub.js"),
).href;
const stylesStubUrl = pathToFileURL(
  join(compiledRoot, "styles-test-stub.js"),
).href;

await writeFile(
  join(compiledRoot, "react-test-stub.js"),
  [
    "let nextId = 0;",
    "export function useCallback(callback) { return callback; }",
    "export function useEffect() {}",
    "export function useLayoutEffect() {}",
    "export function useId() { nextId += 1; return `test-id-${nextId}`; }",
    "export function useMemo(factory) { return factory(); }",
    "export function useRef(value) { return { current: value }; }",
    "export function useState(value) { return [value, () => {}]; }",
    "",
  ].join("\n"),
  "utf8",
);
await writeFile(
  join(compiledRoot, "styles-test-stub.js"),
  "export default {};\n",
  "utf8",
);

after(async () => {
  await rm(compiledRoot, { recursive: true, force: true });
});

async function compileFile(relativePath) {
  const sourcePath = join(sourceRoot, relativePath);
  const outputPath = join(compiledRoot, relativePath.replace(/\.tsx?$/, ".js"));
  await mkdir(dirname(outputPath), { recursive: true });
  const source = await readFile(sourcePath, "utf8");
  const output = typescript
    .transpileModule(source, {
      fileName: sourcePath,
      compilerOptions: {
        target: typescript.ScriptTarget.ES2022,
        module: typescript.ModuleKind.ES2022,
        jsx: typescript.JsxEmit.ReactJSX,
        verbatimModuleSyntax: true,
      },
    })
    .outputText.replaceAll(
      '"react/jsx-runtime"',
      JSON.stringify(reactJsxRuntimeUrl),
    )
    .replaceAll('"react"', JSON.stringify(reactStubUrl))
    .replaceAll('"./memory-page.module.css"', JSON.stringify(stylesStubUrl));
  await writeFile(outputPath, output, "utf8");
}

async function compileDirectory(relativeDirectory) {
  const directory = join(sourceRoot, relativeDirectory);
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relativePath = join(relativeDirectory, entry.name);
    if (entry.isDirectory()) {
      await compileDirectory(relativePath);
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))
    ) {
      await compileFile(relativePath);
    }
  }
}

await compileDirectory("contracts");
await compileFile("ports/memory-snapshot-input.ts");
await compileDirectory("i18n/memory");
await compileDirectory("share");
await compileDirectory("features/recap");
await compileDirectory("features/memory-library");
await compileDirectory("i18n/recap");
await compileFile("components/memory/MemoryCandidatePicker.tsx");
await compileFile("components/memory/MemoryPreview.tsx");
await compileFile("components/memory/MemoryRouteClient.tsx");
await writeFile(
  join(compiledRoot, "components", "memory", "MemoryPage.js"),
  "export function MemoryPage() { return null; }\n",
  "utf8",
);

async function load(relativePath) {
  return import(pathToFileURL(join(compiledRoot, relativePath)).href);
}

const journeyContract = await load("contracts/journey-document.js");
const { createMemoryLibraryEntries, filterMemoryLibrary } = await load(
  "features/memory-library/library.js",
);
const { aggregateAnnualRecaps } = await load("features/recap/annual-recap.js");
const { createRecapPlan, EMPTY_RECAP_DISCLOSURE } = await load(
  "share/recap-plan.js",
);
const { RECAP_MESSAGES } = await load("i18n/recap/messages.js");

function registerRecapTests() {
  test("annual recap counts experiences, ignores intent-only records and uses occurred UTC year", () => {
    const document = journeyDocument();
    const original = document.journeys[0];
    original.experienceEntries[0].occurredAt = "2025-12-31T23:59:59.000Z";
    original.experienceEntries.push({
      ...original.experienceEntries[0],
      id: "repeat",
      mode: "archive",
      occurredAt: "2026-01-01T00:00:00.000Z",
    });
    document.journeys.push({
      ...original,
      id: "planned-only",
      experienceEntries: [],
    });
    const read = journeyContract.parseJourneyDocument(JSON.stringify(document));
    assert.equal(read.status, "valid");
    const recaps = aggregateAnnualRecaps(read);
    assert.deepEqual(
      recaps.map((r) => [r.year, r.total]),
      [
        [2026, 1],
        [2025, 1],
      ],
    );
    assert.equal(recaps[0].modes.archive, 1);
    assert.equal(recaps[1].modes["in-person"], 1);
    assert.equal(recaps[0].groups[0].label, visible.group);
    assert.equal(recaps[0].venues[0].label, "PRIVATE_VENUE_TOKEN");
  });

  test("annual recap retains local venue, reports unknown group and deduplicates selected songs per entry", () => {
    const document = journeyDocument();
    document.journeys[0].subject = {
      kind: "local-custom-event",
      localId: "local-event",
      fallback: { title: "Local event", date: null, venueName: "Local hall" },
    };
    const entry = document.journeys[0].experienceEntries[0];
    entry.songRefs.push(entry.songRefs[0]);
    const read = journeyContract.parseJourneyDocument(JSON.stringify(document));
    assert.equal(read.status, "valid");
    const [recap] = aggregateAnnualRecaps(read);
    assert.equal(recap.total, 1);
    assert.equal(recap.unknownGroups, 1);
    assert.equal(recap.venues[0].label, "Local hall");
    assert.equal(recap.songs.length, 2);
    assert.ok(recap.songs.every((s) => s.count === 1));
    const json = JSON.stringify(recap);
    for (const token of [
      sensitive.memo,
      sensitive.journeyId,
      sensitive.entryId,
      sensitive.sourceRevision,
      visible.selectedHighlight,
    ])
      assert.ok(!json.includes(token));
  });

  test("annual recap keeps song ownership separate from a joint performance participant", () => {
    const document = journeyDocument();
    const journey = document.journeys[0];
    journey.subject.reference.fallback.groupName = "≠ME";
    journey.subject.reference.fallback.venueName = null;
    const song = journey.experienceEntries[0].songRefs[0];
    song.fallback.groupName = "＝LOVE";
    journey.experienceEntries[0].songRefs = [song];
    const read = journeyContract.parseJourneyDocument(JSON.stringify(document));
    assert.equal(read.status, "valid");
    const [recap] = aggregateAnnualRecaps(read);
    assert.deepEqual(recap.groups, [{ label: "≠ME", count: 1 }]);
    assert.deepEqual(recap.songs, [
      { label: `＝LOVE · ${song.fallback.title}`, count: 1 },
    ]);
    assert.equal(recap.unknownVenues, 1);
    assert.deepEqual(recap.venues, []);
  });

  test("annual recap unavailable storage is never treated as valid data", () => {
    for (const raw of [
      null,
      "{",
      JSON.stringify({ schemaVersion: 999 }),
      "{}",
    ]) {
      assert.deepEqual(
        aggregateAnnualRecaps(journeyContract.parseJourneyDocument(raw)),
        [],
      );
    }
  });

  test("annual image allowlist excludes names by default and renders bounded four-language detail plans", () => {
    const [recap] = aggregateAnnualRecaps(validJourneyReadWithUnknownFields());
    for (const m of Object.values(RECAP_MESSAGES)) {
      const empty = createRecapPlan(recap, EMPTY_RECAP_DISCLOSURE, m);
      assert.equal(empty.sections.length, 0);
      const serialized = JSON.stringify(empty);
      for (const token of [
        sensitive.memo,
        visible.group,
        visible.selectedSong,
        "PRIVATE_VENUE_TOKEN",
        sensitive.journeyId,
      ])
        assert.ok(!serialized.includes(token));
      const plan = createRecapPlan(
        {
          ...recap,
          groups: [{ label: "長い団体名".repeat(50), count: 1 }],
          venues: [{ label: "長い会場名".repeat(50), count: 1 }],
        },
        { groups: true, venues: true, songs: true, modes: true },
        m,
      );
      assert.equal(plan.sections.length, 4);
      assert.doesNotThrow(() => drawMemoryPlan(fakeCanvasContext(), plan));
    }
  });
}
const snapshotContract = await load("contracts/memory-snapshot.js");
const selectionModule = await load("share/memory-selection.js");
const drawModule = await load("share/memory-draw-plan.js");
const browserModule = await load("share/memory-browser.js");
const { MEMORY_MESSAGES } = await load("i18n/memory/messages.js");
const { MemoryPreview } = await load("components/memory/MemoryPreview.js");
const {
  MemoryCandidatePicker,
  buildMemoryCandidatePickerOptions,
  commitMemoryCandidatePickerOption,
  resolveMemoryCandidatePickerKey,
  resolveMemoryCandidatePlacement,
} = await load("components/memory/MemoryCandidatePicker.js");
const { createMemoryContextResolver } = await load(
  "components/memory/MemoryRouteClient.js",
);

test("Memory picker fits above bottom triggers and below top triggers within the visible viewport", () => {
  assert.deepEqual(resolveMemoryCandidatePlacement(760, 838, 0, 844, 352), {
    placement: "above",
    maxHeight: 352,
  });
  assert.deepEqual(resolveMemoryCandidatePlacement(120, 198, 0, 844, 352), {
    placement: "below",
    maxHeight: 352,
  });
  assert.deepEqual(resolveMemoryCandidatePlacement(310, 388, 0, 600, 352), {
    placement: "above",
    maxHeight: 296,
  });
  assert.deepEqual(resolveMemoryCandidatePlacement(210, 288, 100, 400, 352), {
    placement: "below",
    maxHeight: 198,
  });
});

const {
  createMemorySnapshot,
  createMemorySourceCandidates,
  MEMORY_SONG_LIMIT,
} = selectionModule;
const {
  createMemoryDrawPlan,
  drawMemoryPlan,
  layoutMemoryPlan,
  MEMORY_STORY_TEMPLATE_ID,
  MEMORY_CANVAS_HEIGHT,
  MEMORY_CANVAS_WIDTH,
  MEMORY_TEMPLATE_ID,
} = drawModule;
const {
  canShareMemoryPng,
  createMemoryPublicationEnvironmentKey,
  createMemoryPublicationGate,
  downloadMemoryPng,
  generateMemoryPng,
  renderMemoryPng,
  MEMORY_PNG_FILE_NAME,
  MEMORY_PNG_MIME_TYPE,
  shareMemoryPng,
} = browserModule;
const messages = MEMORY_MESSAGES.en;

const sensitive = {
  raw: "PRIVATE_RAW_TOKEN_87a1",
  memo: "PRIVATE_MEMO_TOKEN_41cc",
  unknown: "PRIVATE_UNKNOWN_TOKEN_25dd",
  journeyId: "private-journey-id",
  entryId: "private-entry-id",
  localId: "private-local-event-id",
  eventId: "equal-love:event:private-event-id",
  songId: "equal-love:song:private-song-id",
  sourceRevision: "private-source-revision",
};

const visible = {
  group: "Visible Group",
  event: "Visible Event",
  date: "2026-08-25",
  nickname: "VISIBLE_NICKNAME",
  selectedHighlight: "VISIBLE_SELECTED_HIGHLIGHT",
  unselectedHighlight: "PRIVATE_UNSELECTED_HIGHLIGHT",
  selectedSong: "VISIBLE_SELECTED_SONG",
  unselectedSong: "PRIVATE_UNSELECTED_SONG",
  summary: "VISIBLE_EXPLICIT_SUMMARY",
};

function reference(entityId, groupName, title) {
  return {
    entityId,
    sourceRevision: sensitive.sourceRevision,
    fallback: {
      groupName,
      title,
      date: visible.date,
      venueName: "PRIVATE_VENUE_TOKEN",
    },
  };
}

function journeyDocument() {
  const timestamp = "2026-08-25T10:00:00.000Z";
  return {
    schemaVersion: 1,
    revision: 77,
    updatedAt: timestamp,
    journeys: [
      {
        id: sensitive.journeyId,
        subject: {
          kind: "public-reference",
          reference: reference(sensitive.eventId, visible.group, visible.event),
        },
        intent: "planned",
        experienceEntries: [
          {
            id: sensitive.entryId,
            mode: "in-person",
            occurredAt: timestamp,
            memo: sensitive.memo,
            highlights: [
              visible.selectedHighlight,
              visible.unselectedHighlight,
            ],
            songRefs: [
              reference(sensitive.songId, visible.group, visible.selectedSong),
              reference(
                "equal-love:song:second-private-song-id",
                visible.group,
                visible.unselectedSong,
              ),
            ],
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
  };
}

function validJourneyReadWithUnknownFields() {
  const parsed = journeyContract.parseJourneyDocument(
    JSON.stringify(journeyDocument()),
  );
  assert.equal(parsed.status, "valid");
  return {
    ...parsed,
    raw: sensitive.raw,
    unknownDocumentField: sensitive.unknown,
    value: {
      ...parsed.value,
      unknownDocumentField: sensitive.unknown,
      journeys: parsed.value.journeys.map((journey) => ({
        ...journey,
        unknownJourneyField: sensitive.unknown,
        experienceEntries: journey.experienceEntries.map((entry) => ({
          ...entry,
          unknownEntryField: sensitive.unknown,
        })),
      })),
    },
  };
}

function oneCandidate() {
  const projected = createMemorySourceCandidates(
    validJourneyReadWithUnknownFields(),
  );
  assert.equal(projected.status, "ready");
  assert.equal(projected.candidates.length, 1);
  return projected.candidates[0];
}

test("Library derives UTC years, preserves entry addresses and filters without changing Journey", () => {
  const document = journeyDocument();
  const entry = document.journeys[0].experienceEntries[0];
  entry.occurredAt = "2025-12-31T23:59:59.000Z";
  document.journeys[0].experienceEntries.push({
    ...entry,
    id: "repeat",
    occurredAt: "2026-01-01T00:00:00.000Z",
  });
  document.journeys.push({
    ...document.journeys[0],
    id: "intent-only",
    experienceEntries: [],
  });
  const raw = JSON.stringify(document);
  const read = journeyContract.parseJourneyDocument(raw);
  assert.equal(read.status, "valid");
  const candidates = createMemorySourceCandidates(read).candidates;
  const entries = createMemoryLibraryEntries(read, candidates);
  assert.deepEqual(
    entries.map((e) => [e.year, e.candidateIndex]),
    [
      ["2026", 1],
      ["2025", 0],
    ],
  );
  assert.equal(entries[0].entryId, "repeat");
  assert.equal(
    filterMemoryLibrary(entries, "2025", visible.group, visible.event).length,
    1,
  );
  assert.equal(filterMemoryLibrary(entries, "2024", "", "").length, 0);
  assert.equal(filterMemoryLibrary(entries, "", "unknown", "").length, 0);
  assert.equal(JSON.stringify(read.value), raw);
  for (const status of [
    "absent",
    "corrupt",
    "future-version",
    "invalid",
    "read-failed",
  ]) {
    assert.deepEqual(createMemoryLibraryEntries({ status }, candidates), []);
  }
});

test("Library keeps real cross-group song fallback and unknown venue through Memory draw plan", () => {
  const document = journeyDocument();
  const record = document.journeys[0];
  record.subject.reference.fallback.groupName = "＝LOVE / ≠ME";
  record.subject.reference.fallback.venueName = null;
  record.experienceEntries[0].songRefs[0].fallback.groupName = "≠ME";
  const read = journeyContract.parseJourneyDocument(JSON.stringify(document));
  assert.equal(read.status, "valid");
  const candidates = createMemorySourceCandidates(read).candidates;
  const library = createMemoryLibraryEntries(read, candidates);
  assert.equal(library[0].candidate.venueName, null);
  const built = createMemorySnapshot(
    library[0].candidate,
    disclosure({ songIndexes: [0] }),
    messages.localGroupName,
  );
  assert.equal(built.ok, true);
  assert.equal(built.snapshot.selected.songs[0].value.groupName, "≠ME");
  const plan = createMemoryDrawPlan(built.snapshot, messages);
  assert.equal(plan.ok, true);
  assert.ok(
    JSON.stringify(plan.plan).includes(`≠ME · ${visible.selectedSong}`),
  );
  assert.equal(JSON.stringify(plan.plan).includes(sensitive.journeyId), false);
});

test("Memory names legacy song source keys using the existing route mapping, never the event owner", () => {
  const document = journeyDocument();
  document.journeys[0].subject.reference.fallback.groupName = "=LOVE / ≠ME";
  document.journeys[0].experienceEntries[0].songRefs[0].fallback.groupName =
    "not-equal-me";
  const read = journeyContract.parseJourneyDocument(JSON.stringify(document));
  const result = createMemorySourceCandidates(read, undefined, {
    "not-equal-me": "≠ME",
  });
  assert.equal(result.candidates[0].songs[0].groupName, "≠ME");
  assert.equal(result.candidates[0].songs[1].groupName, visible.group);
  assert.equal(
    read.value.journeys[0].experienceEntries[0].songRefs[0].fallback.groupName,
    "not-equal-me",
  );
});

test("Memory group lookup preserves prototype property names and unknown names as text", () => {
  for (const groupName of [
    "constructor",
    "toString",
    "__proto__",
    "Unknown group",
  ]) {
    const document = journeyDocument();
    document.journeys[0].experienceEntries[0].songRefs[0].fallback.groupName =
      groupName;
    const read = journeyContract.parseJourneyDocument(JSON.stringify(document));
    assert.equal(read.status, "valid");
    const result = createMemorySourceCandidates(read, undefined, {
      "equal-love": "=LOVE",
    });
    assert.equal(result.status, "ready");
    const candidate = result.candidates[0];
    assert.equal(candidate.songs[0].groupName, groupName);
    const built = createMemorySnapshot(
      candidate,
      disclosure({ songIndexes: [0] }),
      messages.localGroupName,
    );
    assert.equal(built.ok, true);
    assert.equal(built.snapshot.selected.songs[0].value.groupName, groupName);
    const [recap] = aggregateAnnualRecaps(read, {
      "equal-love": "=LOVE",
    });
    assert.equal(
      recap.songs.find((item) => item.label.startsWith(`${groupName} · `))
        ?.count,
      1,
    );
  }
});

test("real catalog references preserve a selected cross-group song independently of joint-event ownership", async () => {
  const projection = JSON.parse(
    await readFile(
      join(sourceRoot, "generated/public-atlas-projection.v1.json"),
      "utf8",
    ),
  );
  const owner = projection.groups.find((g) => g.siteId === "equal-love");
  const event = owner.events.find(
    (e) => e.id === "equal-love:event:history-equal-love-1826",
  );
  const performance = event.performances.find((p) =>
    p.participatingSiteIds?.includes("not-equal-me"),
  );
  const song = owner.events
    .flatMap((e) => e.performances)
    .flatMap((p) => p.setlist)[0].songRef;
  const document = journeyDocument();
  document.journeys[0].subject.reference = {
    entityId: performance.id,
    sourceRevision: projection.sourceRevision,
    fallback: {
      groupName: "≠ME",
      title: event.displayName,
      date: performance.date,
      venueName: performance.venue.displayName,
    },
  };
  document.journeys[0].experienceEntries[0].songRefs = [song];
  const read = journeyContract.parseJourneyDocument(JSON.stringify(document));
  assert.equal(read.status, "valid");
  const candidate = createMemorySourceCandidates(read, undefined, {
    "equal-love": "=LOVE",
  }).candidates[0];
  assert.equal(candidate.event.groupName, "≠ME");
  const built = createMemorySnapshot(
    candidate,
    disclosure({ songIndexes: [0] }),
    messages.localGroupName,
  );
  assert.equal(built.ok, true);
  assert.equal(built.snapshot.selected.songs[0].value.groupName, "=LOVE");
  const [recap] = aggregateAnnualRecaps(read, { "equal-love": "=LOVE" });
  assert.deepEqual(recap.groups, [{ label: "≠ME", count: 1 }]);
  assert.deepEqual(recap.songs, [
    { label: `=LOVE · ${song.fallback.title}`, count: 1 },
  ]);
  assert.equal(
    built.snapshot.selected.songs[0].value.title,
    song.fallback.title,
  );
});

function disclosure(overrides = {}) {
  return {
    includePerformanceName: false,
    includeMode: false,
    nickname: "",
    highlightIndexes: [],
    songIndexes: [],
    includeSummary: false,
    summary: "",
    ...overrides,
  };
}

function snapshotFor(selection = disclosure()) {
  const result = createMemorySnapshot(
    oneCandidate(),
    selection,
    messages.localGroupName,
  );
  assert.equal(result.ok, true);
  return result.snapshot;
}

function planFor(selection = disclosure()) {
  const result = createMemoryDrawPlan(snapshotFor(selection), messages);
  assert.equal(result.ok, true);
  return result.plan;
}

function whitelistedSnapshot({
  date = visible.date,
  eventName = visible.event,
  groupName = visible.group,
  highlights = [],
  mode = null,
  nickname = null,
} = {}) {
  return {
    schemaVersion: 1,
    event: {
      groupName,
      eventName,
      date,
      performanceName: null,
    },
    selected: {
      nickname: nickname === null ? null : { consent: true, value: nickname },
      mode: mode === null ? null : { consent: true, value: mode },
      highlights: highlights.map((value) => ({ consent: true, value })),
      songs: [],
      summary: null,
    },
  };
}

function assertExcludesSensitiveText(value) {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  for (const token of [
    sensitive.raw,
    sensitive.memo,
    sensitive.unknown,
    sensitive.journeyId,
    sensitive.entryId,
    sensitive.localId,
    sensitive.eventId,
    sensitive.songId,
    sensitive.sourceRevision,
    visible.unselectedHighlight,
    visible.unselectedSong,
    '"revision":77',
    '"intent":"planned"',
    '"memo":',
    '"raw":',
  ]) {
    assert.equal(serialized.includes(token), false, `leaked ${token}`);
  }
}

function fakeCanvasContext({ invalidMeasurement = false, measureWidth } = {}) {
  const drawnText = [];
  let measurementCount = 0;
  return {
    drawnText,
    fillStyle: "",
    font: "",
    textBaseline: "top",
    fillRect() {},
    fillText(text) {
      drawnText.push(text);
    },
    measureText(text) {
      measurementCount += 1;
      return {
        width: invalidMeasurement
          ? Number.NaN
          : (measureWidth?.(text, {
              count: measurementCount,
              font: this.font,
            }) ?? Array.from(text).length * 10),
      };
    },
  };
}

function throwingMetadata(values, propertyName) {
  return new Proxy(values, {
    get(target, property, receiver) {
      if (property === propertyName) {
        throw new Error(`metadata getter failed: ${String(property)}`);
      }
      return Reflect.get(target, property, receiver);
    },
  });
}

function deferred() {
  let resolvePromise;
  const promise = new Promise((resolve) => {
    resolvePromise = resolve;
  });
  return { promise, resolve: resolvePromise };
}

function sourceBlock(source, marker) {
  const markerIndex = source.indexOf(marker);
  assert.notEqual(markerIndex, -1, `missing source block: ${marker}`);
  const openIndex = source.indexOf("{", markerIndex);
  assert.notEqual(openIndex, -1, `missing opening brace: ${marker}`);
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(openIndex + 1, index);
  }
  assert.fail(`missing closing brace: ${marker}`);
}

function rendererFixture(options = {}) {
  const context = fakeCanvasContext({
    invalidMeasurement: options.invalidMeasurement,
    measureWidth: options.measureWidth,
  });
  const state = {
    canvasWidth: null,
    canvasHeight: null,
    mimeType: null,
    drawnText: context.drawnText,
    fileCalls: 0,
    fontWaits: 0,
    toBlobCalls: 0,
  };
  const canvas = {
    get width() {
      return state.canvasWidth;
    },
    set width(value) {
      state.canvasWidth = value;
    },
    get height() {
      return state.canvasHeight;
    },
    set height(value) {
      state.canvasHeight = value;
    },
    getContext() {
      return options.contextNull ? null : context;
    },
    toBlob(callback, mimeType) {
      state.toBlobCalls += 1;
      state.mimeType = mimeType;
      if (options.toBlob === "throw") {
        throw new Error("toBlob failed");
      }
      const nativeBlob = new Blob(["opaque-png-bytes"], { type: mimeType });
      const encoded =
        options.toBlob === "null"
          ? null
          : options.blobMetadataGetter
            ? throwingMetadata(
                { type: mimeType, size: nativeBlob.size },
                options.blobMetadataGetter,
              )
            : nativeBlob;
      if (options.toBlobDeferred) {
        void options.toBlobDeferred.promise.then(() => callback(encoded));
      } else {
        callback(encoded);
      }
    },
  };
  const ports = {
    async waitForFonts() {
      state.fontWaits += 1;
      if (options.fontFailure) throw new Error("font failure");
    },
    createCanvas() {
      if (options.canvasFailure) throw new Error("canvas failure");
      return canvas;
    },
    createFile(blob) {
      state.fileCalls += 1;
      if (options.fileFailure) throw new Error("file failure");
      const metadata = {
        name: MEMORY_PNG_FILE_NAME,
        type: blob.type,
        lastModified: options.invalidFile ? 123 : 0,
        size: blob.size,
      };
      return options.fileMetadataGetter
        ? throwingMetadata(metadata, options.fileMetadataGetter)
        : Object.freeze(metadata);
    },
  };
  return { ports, state };
}

function readyInput(snapshot) {
  return {
    async request() {
      return { status: "ready", snapshot };
    },
  };
}

test("C0 MemorySnapshot whitelist is exact and defaults to minimum disclosure", () => {
  const candidate = oneCandidate();
  assert.deepEqual(Object.keys(candidate).sort(), [
    "event",
    "exactMyPickHref",
    "highlights",
    "mode",
    "songs",
    "venueName",
  ]);
  assert.deepEqual(Object.keys(candidate.event).sort(), [
    "date",
    "eventName",
    "groupName",
    "performanceName",
  ]);

  const snapshot = snapshotFor();
  assert.deepEqual(snapshot, {
    schemaVersion: 1,
    event: {
      groupName: visible.group,
      eventName: visible.event,
      date: visible.date,
      performanceName: null,
    },
    selected: {
      nickname: null,
      mode: null,
      highlights: [],
      songs: [],
      summary: null,
    },
  });
  assert.deepEqual(Object.keys(snapshot).sort(), [
    "event",
    "schemaVersion",
    "selected",
  ]);
  assert.equal(snapshotContract.parseMemorySnapshot(snapshot).ok, true);
  assert.equal(
    snapshotContract.parseMemorySnapshot({
      ...snapshot,
      unknown: sensitive.unknown,
    }).ok,
    false,
  );
  assert.equal(
    snapshotContract.parseMemorySnapshot({
      ...snapshot,
      selected: {
        ...snapshot.selected,
        mode: { consent: false, value: "in-person" },
      },
    }).ok,
    false,
  );
  assert.deepEqual(Object.keys(snapshot.selected).sort(), [
    "highlights",
    "mode",
    "nickname",
    "songs",
    "summary",
  ]);
});

test("a typed nickname is normalized and enters only the consented Memory plan", () => {
  const hidden = snapshotFor(disclosure({ nickname: "   " }));
  assert.equal(hidden.selected.nickname, null);
  assert.equal(JSON.stringify(hidden).includes(visible.nickname), false);

  const snapshot = snapshotFor(
    disclosure({ nickname: `  ${visible.nickname}   FAN  ` }),
  );
  assert.deepEqual(snapshot.selected.nickname, {
    consent: true,
    value: `${visible.nickname} FAN`,
  });

  const planned = createMemoryDrawPlan(snapshot, messages);
  assert.equal(planned.ok, true);
  assert.equal(
    planned.plan.nicknameLine,
    `Selected by ${visible.nickname} FAN`,
  );
  const previewHtml = renderToStaticMarkup(
    react.createElement(MemoryPreview, { plan: planned.plan }),
  );
  assert.ok(previewHtml.includes(`Selected by ${visible.nickname} FAN`));

  const context = fakeCanvasContext();
  drawMemoryPlan(context, planned.plan);
  assert.ok(
    context.drawnText.join(" ").includes(`Selected by ${visible.nickname} FAN`),
  );
});

test("the maximum nickname stays within the two-line Memory card budget", () => {
  const nickname = "推".repeat(snapshotContract.MEMORY_NICKNAME_MAX_LENGTH);
  const planned = createMemoryDrawPlan(
    whitelistedSnapshot({ nickname }),
    messages,
  );
  assert.equal(planned.ok, true);

  const context = fakeCanvasContext({
    measureWidth: (text, { font }) =>
      Array.from(text).length * (font.startsWith("700 18px") ? 20 : 10),
  });
  assert.doesNotThrow(() => drawMemoryPlan(context, planned.plan));
  const nicknameLines = context.drawnText.filter((text) => text.includes("推"));
  assert.equal(nicknameLines.length, 2);
  assert.equal(nicknameLines.join(""), `Selected by ${nickname}`);
});

test("same-event candidates are distinguished by localized mode without changing disclosure defaults", async () => {
  const document = journeyDocument();
  document.journeys[0].experienceEntries.push({
    ...structuredClone(document.journeys[0].experienceEntries[0]),
    id: "private-second-entry-id",
    mode: "livestream",
  });
  const parsed = journeyContract.parseJourneyDocument(JSON.stringify(document));
  assert.equal(parsed.status, "valid");
  const projected = createMemorySourceCandidates(parsed);
  assert.equal(projected.status, "ready");
  assert.deepEqual(
    projected.candidates.map((candidate) => candidate.mode),
    ["in-person", "livestream"],
  );

  for (const candidate of projected.candidates) {
    const hidden = createMemorySnapshot(
      candidate,
      disclosure(),
      messages.localGroupName,
    );
    assert.equal(hidden.ok, true);
    assert.equal(hidden.snapshot.selected.mode, null);

    const disclosed = createMemorySnapshot(
      candidate,
      disclosure({ includeMode: true }),
      messages.localGroupName,
    );
    assert.equal(disclosed.ok, true);
    assert.deepEqual(disclosed.snapshot.selected.mode, {
      consent: true,
      value: candidate.mode,
    });
  }

  const pickerSource = await readFile(
    join(sourceRoot, "components", "memory", "MemoryCandidatePicker.tsx"),
    "utf8",
  );
  assert.match(pickerSource, /messages\.card\.modes\[candidate\.mode\]/);
  assert.doesNotMatch(pickerSource, /modeInPerson|modeLivestream|modeArchive/);
});

test("Memory preserves the song source group across joint performances, snapshot and PNG", async () => {
  const candidate = {
    event: {
      groupName: "=LOVE",
      eventName: visible.event,
      date: visible.date,
      performanceName: null,
    },
    venueName: null,
    mode: "in-person",
    highlights: [],
    songs: [{ groupName: "≠ME", title: visible.selectedSong }],
    exactMyPickHref: null,
  };
  const displayCandidate = candidate;
  const built = createMemorySnapshot(
    displayCandidate,
    disclosure({ songIndexes: [0] }),
    messages.localGroupName,
  );
  assert.equal(built.ok, true);
  assert.equal(built.snapshot.event.groupName, "=LOVE");
  assert.equal(built.snapshot.selected.songs[0].value.groupName, "≠ME");
  const planned = createMemoryDrawPlan(built.snapshot, messages);
  assert.equal(planned.ok, true);
  const previewHtml = renderToStaticMarkup(
    react.createElement(MemoryPreview, { plan: planned.plan }),
  );
  assert.ok(previewHtml.includes(`≠ME · ${visible.selectedSong}`));
  assert.equal(previewHtml.includes("equal-love"), false);
  assert.equal(JSON.stringify(planned.plan).includes("equal-love"), false);

  const pageSource = await readFile(
    join(sourceRoot, "components", "memory", "MemoryPage.tsx"),
    "utf8",
  );
  assert.doesNotMatch(
    pageSource,
    /groupName:\s*candidate\.event\.groupName\s*\?\?\s*song\.groupName/,
  );
  assert.match(pageSource, /createMemorySnapshot\([\s\S]*?displayCandidate/);
});

test("a real local custom event is projected without its local id or venue", () => {
  const document = journeyDocument();
  document.journeys[0].subject = {
    kind: "local-custom-event",
    localId: sensitive.localId,
    fallback: {
      title: "Visible Local Event",
      date: null,
      venueName: "PRIVATE_LOCAL_VENUE_TOKEN",
    },
  };
  const parsed = journeyContract.parseJourneyDocument(JSON.stringify(document));
  assert.equal(parsed.status, "valid");
  const projected = createMemorySourceCandidates(parsed);
  assert.equal(projected.status, "ready");
  assert.deepEqual(projected.candidates[0].event, {
    groupName: null,
    eventName: "Visible Local Event",
    date: visible.date,
    performanceName: null,
  });
  assert.equal(projected.candidates[0].venueName, null);
  assert.equal(projected.candidates[0].exactMyPickHref, null);

  const built = createMemorySnapshot(
    projected.candidates[0],
    disclosure(),
    messages.localGroupName,
  );
  assert.equal(built.ok, true);
  assert.equal(built.snapshot.event.groupName, messages.localGroupName);
  const planned = createMemoryDrawPlan(built.snapshot, messages);
  assert.equal(planned.ok, true);
  const previewHtml = renderToStaticMarkup(
    react.createElement(MemoryPreview, { plan: planned.plan }),
  );
  assert.ok(previewHtml.includes("Visible Local Event"));
  assert.equal(previewHtml.includes(sensitive.localId), false);
  assert.equal(previewHtml.includes("PRIVATE_LOCAL_VENUE_TOKEN"), false);
});

test("resolved public context enriches the editor without expanding MemorySnapshot v1", () => {
  const exactHref = "https://mypick.kozueginko.com/live/visible-event/";
  const projected = createMemorySourceCandidates(
    validJourneyReadWithUnknownFields(),
    (requestedReference) => ({
      status: "resolved",
      context: {
        reference: structuredClone(requestedReference),
        groupName: "Visible Canonical Group",
        eventName: "Visible Canonical Event",
        performanceName: "Visible Evening Performance",
        date: "2026-08-26",
        venueName: "Visible Canonical Venue",
        exactMyPickHref: exactHref,
      },
    }),
  );
  assert.equal(projected.status, "ready");
  const candidate = projected.candidates[0];
  assert.deepEqual(candidate.event, {
    groupName: "Visible Canonical Group",
    eventName: "Visible Canonical Event",
    performanceName: "Visible Evening Performance",
    date: "2026-08-26",
  });
  assert.equal(candidate.venueName, "Visible Canonical Venue");
  assert.equal(candidate.exactMyPickHref, exactHref);

  const built = createMemorySnapshot(
    candidate,
    disclosure({ includePerformanceName: true, songIndexes: [0] }),
    messages.localGroupName,
  );
  assert.equal(built.ok, true);
  const sharedText = JSON.stringify(built.snapshot);
  assert.equal(sharedText.includes(exactHref), false);
  assert.equal(sharedText.includes("Visible Canonical Venue"), false);
  assert.equal(sharedText.includes(sensitive.eventId), false);
  assert.equal(sharedText.includes(sensitive.sourceRevision), false);

  const planned = createMemoryDrawPlan(built.snapshot, messages);
  assert.equal(planned.ok, true);
  const previewHtml = renderToStaticMarkup(
    react.createElement(MemoryPreview, { plan: planned.plan }),
  );
  assert.equal(previewHtml.includes(exactHref), false);
  assert.equal(previewHtml.includes("Visible Canonical Venue"), false);
});

test("stale, missing, mismatched, and unsafe public context never fabricate a MyPick link", () => {
  const read = validJourneyReadWithUnknownFields();
  const fallback = {
    groupName: visible.group,
    eventName: visible.event,
    date: visible.date,
    performanceName: null,
  };
  const unsafeHrefs = [
    "http://mypick.kozueginko.com/live/visible-event/",
    "https://mypick.kozueginko.com/live/visible-event/?private=1",
    "https://mypick.kozueginko.com/live/visible-event/#private",
    "https://mypick.kozueginko.com/not-live/visible-event/",
  ];
  const resolvers = [
    () => ({ status: "stale" }),
    () => ({ status: "missing" }),
    (requestedReference) => ({
      status: "resolved",
      context: {
        reference: {
          ...structuredClone(requestedReference),
          sourceRevision: "different-revision",
        },
        groupName: "Must Not Appear",
        eventName: "Must Not Appear",
        performanceName: "Must Not Appear",
        date: "2026-08-26",
        venueName: "Must Not Appear",
        exactMyPickHref: "https://mypick.kozueginko.com/live/must-not-appear/",
      },
    }),
    ...unsafeHrefs.map((unsafeHref) => (requestedReference) => ({
      status: "resolved",
      context: {
        reference: structuredClone(requestedReference),
        groupName: "Visible Canonical Group",
        eventName: "Visible Canonical Event",
        performanceName: null,
        date: visible.date,
        venueName: "Visible Venue",
        exactMyPickHref: unsafeHref,
      },
    })),
  ];

  for (const resolvePublicContext of resolvers) {
    const projected = createMemorySourceCandidates(read, resolvePublicContext);
    assert.equal(projected.status, "ready");
    assert.equal(projected.candidates[0].exactMyPickHref, null);
    if (projected.candidates[0].event.eventName !== "Visible Canonical Event") {
      assert.deepEqual(projected.candidates[0].event, fallback);
      assert.equal(projected.candidates[0].venueName, null);
    }
  }
});

test("candidate projection preserves all five saved songs in source order", () => {
  const document = journeyDocument();
  document.journeys[0].experienceEntries[0].songRefs = Array.from(
    { length: 5 },
    (_, index) =>
      reference(
        `equal-love:song:visible-song-${index}`,
        visible.group,
        `Visible song ${index}`,
      ),
  );
  const parsed = journeyContract.parseJourneyDocument(JSON.stringify(document));
  assert.equal(parsed.status, "valid");
  const projected = createMemorySourceCandidates(parsed);
  assert.equal(projected.status, "ready");
  assert.equal(MEMORY_SONG_LIMIT, 6);
  assert.deepEqual(
    projected.candidates[0].songs.map((song) => song.title),
    document.journeys[0].experienceEntries[0].songRefs.map(
      (song) => song.fallback.title,
    ),
  );
});

test("only checked C0 fields reach the shared draw plan and DOM preview", () => {
  const selection = disclosure({
    includeMode: true,
    nickname: visible.nickname,
    highlightIndexes: [0],
    songIndexes: [0],
    includeSummary: true,
    summary: `  ${visible.summary}  `,
  });
  const snapshot = snapshotFor(selection);
  assert.deepEqual(snapshot.selected, {
    nickname: { consent: true, value: visible.nickname },
    mode: { consent: true, value: "in-person" },
    highlights: [{ consent: true, value: visible.selectedHighlight }],
    songs: [
      {
        consent: true,
        value: { groupName: visible.group, title: visible.selectedSong },
      },
    ],
    summary: { consent: true, value: visible.summary },
  });

  const planned = createMemoryDrawPlan(snapshot, messages);
  assert.equal(planned.ok, true);
  const planText = JSON.stringify(planned.plan);
  const previewHtml = renderToStaticMarkup(
    react.createElement(MemoryPreview, { plan: planned.plan }),
  );
  for (const selectedText of [
    visible.group,
    visible.event,
    visible.date,
    visible.nickname,
    visible.selectedHighlight,
    visible.selectedSong,
    visible.summary,
  ]) {
    assert.ok(planText.includes(selectedText));
    assert.ok(previewHtml.includes(selectedText));
  }
  assertExcludesSensitiveText(planned.plan);
  assertExcludesSensitiveText(previewHtml);

  const context = fakeCanvasContext();
  drawMemoryPlan(context, planned.plan);
  const canvasText = context.drawnText.join(" ");
  assert.ok(canvasText.includes(visible.selectedHighlight));
  assert.ok(canvasText.includes(visible.selectedSong));
  assert.ok(canvasText.includes(visible.summary));
  assert.ok(canvasText.includes(visible.nickname));
  assertExcludesSensitiveText(canvasText);
});

test("invalid selections fail closed before preview or rendering", () => {
  const candidate = oneCandidate();
  const fourSongCandidate = {
    ...candidate,
    songs: Array.from({ length: 7 }, (_, index) => ({
      groupName: visible.group,
      title: `Visible song ${index}`,
    })),
  };
  for (const selection of [
    disclosure({ highlightIndexes: [99] }),
    disclosure({ highlightIndexes: [0, 1] }),
    disclosure({ songIndexes: [0, 0] }),
    disclosure({
      nickname: "x".repeat(snapshotContract.MEMORY_NICKNAME_MAX_LENGTH + 1),
    }),
    disclosure({ includeSummary: true, summary: "   " }),
    disclosure({ includePerformanceName: true }),
  ]) {
    assert.equal(
      createMemorySnapshot(candidate, selection, messages.localGroupName).ok,
      false,
    );
  }
  assert.equal(
    createMemorySnapshot(
      fourSongCandidate,
      disclosure({ songIndexes: [0, 1, 2, 3, 4, 5, 6] }),
      messages.localGroupName,
    ).ok,
    false,
  );

  const oversizedSnapshot = whitelistedSnapshot({
    highlights: Array.from(
      { length: 14 },
      (_, index) => `${index}-${"x".repeat(38)}`,
    ),
  });
  assert.deepEqual(createMemoryDrawPlan(oversizedSnapshot, messages), {
    ok: false,
    reason: "content-too-long",
  });
});

test("the existing 13-line preview stays fully reviewable at 390px", async () => {
  const longUnbrokenGroup = "G".repeat(128);
  const highlights = Array.from({ length: 10 }, (_, index) => `item-${index}`);
  const planned = createMemoryDrawPlan(
    whitelistedSnapshot({
      groupName: longUnbrokenGroup,
      highlights,
      mode: "in-person",
    }),
    messages,
  );
  assert.equal(planned.ok, true);
  assert.equal(
    planned.plan.sections.reduce(
      (count, section) => count + 1 + section.values.length,
      0,
    ),
    13,
  );

  const previewHtml = renderToStaticMarkup(
    react.createElement(MemoryPreview, { plan: planned.plan }),
  );
  assert.ok(previewHtml.includes(longUnbrokenGroup));
  for (const highlight of highlights)
    assert.ok(previewHtml.includes(highlight));
  assert.ok(previewHtml.includes("ATLAS MEMORY"));

  const css = await readFile(
    join(sourceRoot, "components", "memory", "memory-page.module.css"),
    "utf8",
  );
  const previewBlock = sourceBlock(css, ".previewCard {");
  assert.match(previewBlock, /box-sizing:\s*border-box/);
  assert.match(previewBlock, /width:\s*100%/);
  assert.match(previewBlock, /min-width:\s*0/);
  assert.match(previewBlock, /max-width:\s*100%/);

  assert.match(css, /\.previewCard svg/);
  assert.ok(previewHtml.includes("data-memory-layout"));
  assert.ok(previewHtml.includes("1200 / 630"));
});

test("the renderer defaults to the existing landscape template", () => {
  assert.equal(MEMORY_CANVAS_WIDTH, 1200);
  assert.equal(MEMORY_CANVAS_HEIGHT, 630);
  assert.equal(MEMORY_TEMPLATE_ID, "atlas-memory-v1");
  assert.equal(createMemoryDrawPlan.length, 2);

  const plan = planFor();
  assert.deepEqual(
    {
      templateId: plan.templateId,
      width: plan.width,
      height: plan.height,
    },
    {
      templateId: "atlas-memory-v1",
      width: 1200,
      height: 630,
    },
  );
  assert.throws(() =>
    drawMemoryPlan(fakeCanvasContext(), {
      ...plan,
      templateId: "unapproved-template",
    }),
  );
});

test("Canvas and toBlob success produce one generic PNG file", async () => {
  const selection = disclosure({
    highlightIndexes: [0],
    songIndexes: [0],
  });
  const { ports, state } = rendererFixture();
  const result = await generateMemoryPng(
    readyInput(snapshotFor(selection)),
    messages,
    ports,
  );

  assert.equal(result.status, "ready");
  assert.equal(state.fontWaits, 1);
  assert.equal(state.canvasWidth, 1200);
  assert.equal(state.canvasHeight, 630);
  assert.equal(state.mimeType, MEMORY_PNG_MIME_TYPE);
  assert.equal(result.artifact.templateId, "atlas-memory-v1");
  assert.equal(result.artifact.blob.type, MEMORY_PNG_MIME_TYPE);
  assert.deepEqual(result.artifact.file, {
    name: "atlas-memory.png",
    type: MEMORY_PNG_MIME_TYPE,
    lastModified: 0,
    size: result.artifact.blob.size,
  });
  assertExcludesSensitiveText(state.drawnText.join(" "));
  assertExcludesSensitiveText(result.artifact.file);
});

test("Story and landscape use matching measured lines without splitting fitting English words", async () => {
  for (const templateId of [MEMORY_TEMPLATE_ID, MEMORY_STORY_TEMPLATE_ID]) {
    for (const locale of Object.keys(MEMORY_MESSAGES)) {
      const result = createMemoryDrawPlan(
        whitelistedSnapshot({
          eventName: "SPECIAL LIVE ANNIVERSARY CONCERT",
          nickname: "推しと過ごした忘れられない一日",
          mode: "archive",
        }),
        MEMORY_MESSAGES[locale],
        templateId,
      );
      assert.equal(result.ok, true);
      const plan = result.plan;
      const context = fakeCanvasContext();
      const layout = layoutMemoryPlan(context, plan);
      drawMemoryPlan(context, plan);
      const lines = layout.filter((c) => c.kind === "text");
      assert.deepEqual(
        context.drawnText,
        lines.map((c) => c.text),
      );
      assert.ok(lines.some((c) => c.text.includes("ANNIVERSARY")));
      assert.ok(
        lines.every(
          (c) =>
            c.x >= 0 &&
            c.x + c.measuredWidth <= plan.width &&
            c.y < plan.height,
        ),
      );
      assertExcludesSensitiveText(JSON.stringify(layout));
      const { ports, state } = rendererFixture();
      const png = await renderMemoryPng(plan, ports);
      assert.equal(png.status, "ready");
      assert.equal(
        png.artifact.width,
        templateId === MEMORY_TEMPLATE_ID ? 1200 : 1080,
      );
      assert.equal(
        png.artifact.height,
        templateId === MEMORY_TEMPLATE_ID ? 630 : 1920,
      );
      assert.equal(png.artifact.templateId, templateId);
      assert.equal(state.toBlobCalls, 1);
    }
  }
});

test("Story rejects incompatible sizes and overflow before encoding", async () => {
  const plan = createMemoryDrawPlan(
    whitelistedSnapshot(),
    messages,
    MEMORY_STORY_TEMPLATE_ID,
  ).plan;
  for (const invalid of [
    { ...plan, width: 1200 },
    { ...plan, height: 630 },
    {
      ...plan,
      sections: Array.from({ length: 40 }, () => ({
        label: "Label",
        values: ["Value"],
      })),
    },
  ]) {
    const { ports, state } = rendererFixture();
    assert.deepEqual(await renderMemoryPng(invalid, ports), {
      status: "failed",
      stage: "draw",
      journeyMutation: "none",
    });
    assert.equal(state.toBlobCalls, 0);
  }
});

test("the production snapshot input adapter forwards the explicit Story choice", async () => {
  const { ports } = rendererFixture();
  const result = await generateMemoryPng(
    readyInput(whitelistedSnapshot()),
    messages,
    ports,
    MEMORY_STORY_TEMPLATE_ID,
  );
  assert.equal(result.status, "ready");
  assert.equal(result.artifact.templateId, MEMORY_STORY_TEMPLATE_ID);
  assert.equal(result.artifact.width, 1080);
  assert.equal(result.artifact.height, 1920);
  const html = renderToStaticMarkup(
    react.createElement(MemoryPreview, { plan: planFor() }),
  );
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label=/);
  assert.doesNotMatch(html, /aria-hidden="true"| hidden=/);
});

test("template round trips retire old images and pending generation", () => {
  const gate = createMemoryPublicationGate();
  gate.activate();
  const landscape = gate.issue("en:light", "generate");
  gate.invalidate();
  const story = gate.issue("en:light", "generate");
  assert.equal(gate.settle(landscape, "en:light", "generate"), false);
  assert.equal(gate.settle(story, "en:light", "generate"), true);
  gate.invalidate();
  assert.equal(gate.ownsArtifact(story, "en:light"), false);
  assert.equal(gate.ownsArtifact(landscape, "en:light"), false);
});

test("Canvas, font, drawing, file, and toBlob failures are explicit", async () => {
  const snapshot = snapshotFor();
  const cases = [
    ["font", { fontFailure: true }],
    ["canvas", { canvasFailure: true }],
    ["canvas", { contextNull: true }],
    ["draw", { invalidMeasurement: true }],
    ["to-blob", { toBlob: "null" }],
    ["to-blob", { toBlob: "throw" }],
    ["file", { fileFailure: true }],
    ["file", { invalidFile: true }],
  ];
  for (const [stage, options] of cases) {
    const result = await generateMemoryPng(
      readyInput(snapshot),
      messages,
      rendererFixture(options).ports,
    );
    assert.deepEqual(result, {
      status: "failed",
      stage,
      journeyMutation: "none",
    });
  }

  const invalidSnapshot = { ...snapshot, privateUnknown: sensitive.unknown };
  assert.deepEqual(
    await generateMemoryPng(readyInput(invalidSnapshot), messages),
    { status: "failed", stage: "snapshot", journeyMutation: "none" },
  );
});

test("required group, event, and date bounds fail before PNG encoding", async () => {
  let journeyWrites = 0;
  const cases = [
    {
      name: "wide event title",
      snapshot: whitelistedSnapshot({ eventName: "界".repeat(72) }),
      measureWidth(text) {
        return Array.from(text).reduce(
          (width, character) => width + (character === "界" ? 50 : 10),
          0,
        );
      },
    },
    {
      name: "maximum unbroken group",
      snapshot: whitelistedSnapshot({ groupName: "群".repeat(128) }),
      measureWidth(text) {
        return Array.from(text).length * 10;
      },
    },
    {
      name: "wide localized date",
      snapshot: whitelistedSnapshot(),
      measureWidth(text) {
        return text.includes(visible.date) ? 600 : Array.from(text).length * 10;
      },
    },
  ];

  for (const item of cases) {
    assert.equal(
      snapshotContract.parseMemorySnapshot(item.snapshot).ok,
      true,
      item.name,
    );
    assert.equal(createMemoryDrawPlan(item.snapshot, messages).ok, true);
    const fixture = rendererFixture({ measureWidth: item.measureWidth });
    const result = await generateMemoryPng(
      readyInput(item.snapshot),
      messages,
      fixture.ports,
    );
    assert.deepEqual(
      result,
      { status: "failed", stage: "draw", journeyMutation: "none" },
      item.name,
    );
    assert.equal(fixture.state.toBlobCalls, 0, item.name);
    assert.equal(fixture.state.fileCalls, 0, item.name);
  }
  assert.equal(journeyWrites, 0);
});

test("changing Canvas metrics cannot validate a different replacement layout", async () => {
  let exactEventMeasurements = 0;
  const fixture = rendererFixture({
    measureWidth(text) {
      if (text === visible.event) {
        exactEventMeasurements += 1;
        if (exactEventMeasurements >= 4) return 600;
      }
      return Array.from(text).length * 10;
    },
  });
  const result = await generateMemoryPng(
    readyInput(whitelistedSnapshot()),
    messages,
    fixture.ports,
  );
  assert.deepEqual(result, {
    status: "failed",
    stage: "draw",
    journeyMutation: "none",
  });
  // A changed metric may now fail during the shared layout, before any paint.
  assert.equal(fixture.state.toBlobCalls, 0);
  assert.equal(fixture.state.fileCalls, 0);
});

test("throwing Blob and File metadata getters map to explicit stages", async () => {
  const snapshot = snapshotFor();
  for (const propertyName of ["type", "size"]) {
    const fixture = rendererFixture({ blobMetadataGetter: propertyName });
    assert.deepEqual(
      await generateMemoryPng(readyInput(snapshot), messages, fixture.ports),
      { status: "failed", stage: "to-blob", journeyMutation: "none" },
    );
    assert.equal(fixture.state.fileCalls, 0);
  }

  for (const propertyName of ["name", "type", "lastModified", "size"]) {
    const fixture = rendererFixture({ fileMetadataGetter: propertyName });
    assert.deepEqual(
      await generateMemoryPng(readyInput(snapshot), messages, fixture.ports),
      { status: "failed", stage: "file", journeyMutation: "none" },
    );
    assert.equal(fixture.state.fileCalls, 1);
  }
});

test("generation cancellation and input failure never reach Canvas or Journey writes", async () => {
  let rendererCalls = 0;
  let journeyWrites = 0;
  const unreachableRenderer = {
    async waitForFonts() {
      rendererCalls += 1;
    },
    createCanvas() {
      rendererCalls += 1;
      throw new Error("must not render");
    },
    createFile() {
      rendererCalls += 1;
      throw new Error("must not create a file");
    },
  };

  const results = [
    await generateMemoryPng(
      {
        async request() {
          return { status: "cancelled", journeyMutation: "none" };
        },
      },
      messages,
      unreachableRenderer,
    ),
    await generateMemoryPng(
      {
        async request() {
          return {
            status: "failed",
            error: "input failed",
            journeyMutation: "none",
          };
        },
      },
      messages,
      unreachableRenderer,
    ),
    await generateMemoryPng(
      {
        async request() {
          throw new Error("input threw");
        },
      },
      messages,
      unreachableRenderer,
    ),
  ];

  assert.deepEqual(results, [
    { status: "cancelled", journeyMutation: "none" },
    { status: "failed", stage: "input", journeyMutation: "none" },
    { status: "failed", stage: "input", journeyMutation: "none" },
  ]);
  assert.equal(rendererCalls, 0);
  assert.equal(journeyWrites, 0);
});

async function generatedArtifact() {
  const fixture = rendererFixture();
  const result = await generateMemoryPng(
    readyInput(snapshotFor(disclosure({ highlightIndexes: [0] }))),
    messages,
    fixture.ports,
  );
  assert.equal(result.status, "ready");
  return result.artifact;
}

function ownArtifact(gate, environmentKey, artifact) {
  const ticket = gate.issue(environmentKey, "generate");
  assert.notEqual(ticket, null);
  assert.equal(gate.settle(ticket, environmentKey, "generate"), true);
  assert.equal(gate.ownsArtifact(ticket, environmentKey), true);
  return { artifact, ticket };
}

async function guardedGeneration(
  gate,
  environmentKey,
  snapshot,
  ports,
  publish,
) {
  const ticket = gate.issue(environmentKey, "generate");
  if (ticket === null) return "busy";
  const result = await generateMemoryPng(readyInput(snapshot), messages, ports);
  if (!gate.settle(ticket, environmentKey, "generate")) return "stale";
  publish(result);
  return result.status;
}

async function guardedShare(gate, environmentKey, binding, ports, publish) {
  if (!gate.ownsArtifact(binding.ticket, environmentKey)) return "missing";
  const ticket = gate.issue(environmentKey, "share");
  if (ticket === null) return "busy";
  const result = await shareMemoryPng(binding.artifact, ports);
  if (!gate.settle(ticket, environmentKey, "share")) return "stale";
  publish(result);
  return result.status;
}

test("locale and theme round trips cannot revive an old artifact", async () => {
  const artifact = await generatedArtifact();
  const transitions = [
    {
      label: "locale",
      first: createMemoryPublicationEnvironmentKey("en", "light"),
      changed: createMemoryPublicationEnvironmentKey("ja", "light"),
    },
    {
      label: "theme",
      first: createMemoryPublicationEnvironmentKey("en", "light"),
      changed: createMemoryPublicationEnvironmentKey("en", "dark"),
    },
  ];

  for (const transition of transitions) {
    const gate = createMemoryPublicationGate();
    gate.activate();
    const original = ownArtifact(gate, transition.first, artifact);

    gate.invalidate();
    assert.equal(
      gate.ownsArtifact(original.ticket, transition.changed),
      false,
      transition.label,
    );
    const changed = ownArtifact(gate, transition.changed, artifact);
    assert.ok(
      changed.ticket.generationToken > original.ticket.generationToken,
      transition.label,
    );

    gate.invalidate();
    assert.equal(
      gate.ownsArtifact(original.ticket, transition.first),
      false,
      transition.label,
    );
    assert.equal(
      gate.ownsArtifact(changed.ticket, transition.first),
      false,
      transition.label,
    );
    const returned = ownArtifact(gate, transition.first, artifact);
    assert.ok(
      returned.ticket.generationToken > changed.ticket.generationToken,
      transition.label,
    );
  }
});

test("pending generation and share cannot publish across locale or theme", async () => {
  const artifact = await generatedArtifact();
  const transitions = [
    [
      createMemoryPublicationEnvironmentKey("en", "light"),
      createMemoryPublicationEnvironmentKey("ko", "light"),
    ],
    [
      createMemoryPublicationEnvironmentKey("en", "light"),
      createMemoryPublicationEnvironmentKey("en", "dark"),
    ],
  ];

  for (const [before, after] of transitions) {
    const generationGate = createMemoryPublicationGate();
    generationGate.activate();
    const toBlobDeferred = deferred();
    const fixture = rendererFixture({ toBlobDeferred });
    const generationPublications = [];
    const pendingGeneration = guardedGeneration(
      generationGate,
      before,
      whitelistedSnapshot(),
      fixture.ports,
      (result) => generationPublications.push(result),
    );
    generationGate.invalidate();
    assert.notEqual(before, after);
    toBlobDeferred.resolve();
    assert.equal(await pendingGeneration, "stale");
    assert.deepEqual(generationPublications, []);

    const shareGate = createMemoryPublicationGate();
    shareGate.activate();
    const binding = ownArtifact(shareGate, before, artifact);
    const shareDeferred = deferred();
    const sharePublications = [];
    const pendingShare = guardedShare(
      shareGate,
      before,
      binding,
      {
        canShare: () => true,
        async share() {
          await shareDeferred.promise;
        },
      },
      (result) => sharePublications.push(result),
    );
    shareGate.invalidate();
    shareDeferred.resolve();
    assert.equal(await pendingShare, "stale");
    assert.deepEqual(sharePublications, []);
  }
});

test("Strict remount, unmount, storage, data, and artifact changes invalidate tickets", async () => {
  const artifact = await generatedArtifact();
  const environmentKey = createMemoryPublicationEnvironmentKey("en", "light");
  const gate = createMemoryPublicationGate();
  gate.activate();
  const first = ownArtifact(gate, environmentKey, artifact);

  const unmountTicket = gate.issue(environmentKey, "share");
  assert.notEqual(unmountTicket, null);
  gate.deactivate();
  assert.equal(gate.settle(unmountTicket, environmentKey, "share"), false);
  assert.equal(gate.ownsArtifact(first.ticket, environmentKey), false);
  assert.equal(gate.issue(environmentKey, "share"), null);

  gate.activate();
  const strictRemount = ownArtifact(gate, environmentKey, artifact);
  gate.invalidate();
  assert.equal(gate.ownsArtifact(strictRemount.ticket, environmentKey), false);

  const afterStorage = ownArtifact(gate, environmentKey, artifact);
  gate.invalidate();
  assert.equal(gate.ownsArtifact(afterStorage.ticket, environmentKey), false);

  const afterData = ownArtifact(gate, environmentKey, artifact);
  const oldShare = gate.issue(environmentKey, "share");
  assert.notEqual(oldShare, null);
  const replacement = gate.issue(environmentKey, "generate");
  assert.notEqual(replacement, null);
  assert.equal(gate.ownsArtifact(afterData.ticket, environmentKey), false);
  assert.equal(gate.settle(oldShare, environmentKey, "share"), false);
  assert.equal(gate.settle(replacement, environmentKey, "generate"), true);
});

test("same-tick double share calls once and stale out-of-order results cannot publish", async () => {
  const artifact = await generatedArtifact();
  const firstEnvironment = createMemoryPublicationEnvironmentKey("en", "light");
  const secondEnvironment = createMemoryPublicationEnvironmentKey("ja", "dark");
  const gate = createMemoryPublicationGate();
  gate.activate();
  const firstBinding = ownArtifact(gate, firstEnvironment, artifact);

  const firstDeferred = deferred();
  let systemShareCalls = 0;
  const publications = [];
  const firstShare = guardedShare(
    gate,
    firstEnvironment,
    firstBinding,
    {
      canShare: () => true,
      async share() {
        systemShareCalls += 1;
        await firstDeferred.promise;
      },
    },
    (result) => publications.push(`first:${result.status}`),
  );
  const duplicateShare = guardedShare(
    gate,
    firstEnvironment,
    firstBinding,
    {
      canShare: () => true,
      async share() {
        systemShareCalls += 1;
      },
    },
    (result) => publications.push(`duplicate:${result.status}`),
  );
  assert.equal(await duplicateShare, "busy");
  assert.equal(systemShareCalls, 1);

  gate.invalidate();
  const secondBinding = ownArtifact(gate, secondEnvironment, artifact);
  const secondDeferred = deferred();
  const secondShare = guardedShare(
    gate,
    secondEnvironment,
    secondBinding,
    {
      canShare: () => true,
      async share() {
        systemShareCalls += 1;
        await secondDeferred.promise;
      },
    },
    (result) => publications.push(`second:${result.status}`),
  );
  assert.equal(systemShareCalls, 2);

  secondDeferred.resolve();
  assert.equal(await secondShare, "shared");
  assert.deepEqual(publications, ["second:shared"]);

  firstDeferred.resolve();
  assert.equal(await firstShare, "stale");
  assert.deepEqual(publications, ["second:shared"]);
});

test("Web Share sends files only and reports success, rejection, and cancellation", async () => {
  const artifact = await generatedArtifact();
  let sharedPayload = null;
  let journeyWrites = 0;
  const supported = {
    canShare(payload) {
      assert.deepEqual(Object.keys(payload), ["files"]);
      return true;
    },
    async share(payload) {
      sharedPayload = payload;
    },
  };

  assert.equal(canShareMemoryPng(artifact, supported), true);
  assert.deepEqual(await shareMemoryPng(artifact, supported), {
    status: "shared",
    journeyMutation: "none",
  });
  assert.deepEqual(Object.keys(sharedPayload), ["files"]);
  assert.deepEqual(sharedPayload.files, [artifact.file]);
  assert.equal("title" in sharedPayload, false);
  assert.equal("text" in sharedPayload, false);
  assert.equal("url" in sharedPayload, false);
  assertExcludesSensitiveText(sharedPayload);

  assert.deepEqual(
    await shareMemoryPng(artifact, {
      canShare: () => true,
      async share() {
        throw new Error("share rejected");
      },
    }),
    { status: "rejected", journeyMutation: "none" },
  );

  assert.deepEqual(
    await shareMemoryPng(artifact, {
      canShare: () => true,
      async share() {
        const error = new Error("user cancelled");
        error.name = "AbortError";
        throw error;
      },
    }),
    { status: "cancelled", journeyMutation: "none" },
  );
  assert.equal(journeyWrites, 0);
});

test("unsupported Web Share exposes local download only", async () => {
  const artifact = await generatedArtifact();
  let shareCalls = 0;
  const unsupported = {
    canShare() {
      return false;
    },
    async share() {
      shareCalls += 1;
    },
  };
  assert.equal(canShareMemoryPng(artifact, unsupported), false);
  assert.deepEqual(await shareMemoryPng(artifact, unsupported), {
    status: "unsupported",
    journeyMutation: "none",
  });
  assert.equal(shareCalls, 0);

  const anchor = {
    href: "",
    download: "",
    rel: "",
    clicked: 0,
    removed: 0,
    click() {
      this.clicked += 1;
    },
    remove() {
      this.removed += 1;
    },
  };
  let appended = 0;
  let revoked = null;
  const downloadResult = downloadMemoryPng(artifact, {
    createObjectUrl(blob) {
      assert.equal(blob, artifact.blob);
      return "blob:atlas-memory-local";
    },
    revokeObjectUrl(url) {
      revoked = url;
    },
    createAnchor() {
      return anchor;
    },
    appendAnchor(value) {
      assert.equal(value, anchor);
      appended += 1;
    },
  });
  assert.deepEqual(downloadResult, {
    status: "started",
    journeyMutation: "none",
  });
  assert.equal(anchor.href, "blob:atlas-memory-local");
  assert.equal(anchor.download, "atlas-memory.png");
  assert.equal(anchor.rel, "noopener");
  assert.equal(anchor.clicked, 1);
  assert.equal(anchor.removed, 1);
  assert.equal(appended, 1);
  assert.equal(revoked, "blob:atlas-memory-local");
  assertExcludesSensitiveText(anchor.href);
});

test("download failures are explicit and still clean up transient URLs", async () => {
  const artifact = await generatedArtifact();
  let removed = 0;
  let revoked = 0;
  assert.deepEqual(
    downloadMemoryPng(artifact, {
      createObjectUrl() {
        return "blob:atlas-memory-local";
      },
      revokeObjectUrl() {
        revoked += 1;
      },
      createAnchor() {
        return {
          href: "",
          download: "",
          rel: "",
          click() {
            throw new Error("download blocked");
          },
          remove() {
            removed += 1;
          },
        };
      },
      appendAnchor() {},
    }),
    { status: "failed", journeyMutation: "none" },
  );
  assert.equal(removed, 1);
  assert.equal(revoked, 1);

  assert.deepEqual(
    downloadMemoryPng(artifact, {
      createObjectUrl() {
        throw new Error("object URL failed");
      },
      revokeObjectUrl() {},
      createAnchor() {
        throw new Error("must not create anchor");
      },
      appendAnchor() {},
    }),
    { status: "failed", journeyMutation: "none" },
  );

  assert.deepEqual(
    downloadMemoryPng(artifact, {
      createObjectUrl() {
        return "blob:atlas-memory-local";
      },
      revokeObjectUrl() {
        throw new Error("cleanup failed");
      },
      createAnchor() {
        return {
          href: "",
          download: "",
          rel: "",
          click() {},
          remove() {
            throw new Error("cleanup failed");
          },
        };
      },
      appendAnchor() {},
    }),
    { status: "started", journeyMutation: "none" },
  );
});

test("the production implementation uses native PNG and has no Journey write path", async () => {
  const productionRelativePaths = [
    "components/memory/MemoryPage.tsx",
    "components/memory/MemoryPreview.tsx",
    "i18n/memory/messages.ts",
    "share/memory-browser.ts",
    "share/memory-draw-plan.ts",
    "share/memory-selection.ts",
  ];
  const sources = await Promise.all(
    productionRelativePaths.map((path) =>
      readFile(join(sourceRoot, path), "utf8"),
    ),
  );
  const productionSource = sources.join("\n");
  const browserSource = sources[3];
  const pageSource = sources[0];

  assert.match(browserSource, /document\.createElement\("canvas"\)/);
  assert.match(browserSource, /canvas\.toBlob/);
  assert.match(browserSource, /"image\/png"/);
  assert.match(browserSource, /new File/);
  assert.match(browserSource, /navigator\.canShare/);
  assert.match(browserSource, /navigator\.share/);
  assert.match(browserSource, /URL\.createObjectURL/);
  assert.match(pageSource, /\.read\(\)/);
  assert.match(pageSource, /const \{ locale, theme \} = useShell\(\)/);
  assert.match(
    pageSource,
    /createMemoryPublicationEnvironmentKey\(locale, theme\)/,
  );
  assert.match(
    pageSource,
    /key=\{`\$\{environmentKey\}:\$\{publicationRevision\}`\}/,
  );
  assert.match(pageSource, /publicationGate\.issue\(environmentKey, "share"\)/);
  assert.match(
    pageSource,
    /publicationGate\.invalidate\(\);\s*\}, \[environmentKey, publicationGate\]\)/,
  );
  assert.doesNotMatch(
    pageSource,
    /LocalizedArtifact|localizedArtifact|generatingLocale|sharingLocale/,
  );
  assert.deepEqual(
    [...pageSource.matchAll(/repository\.([A-Za-z]+)/g)].map(
      (match) => match[1],
    ),
    ["read"],
  );
  assert.doesNotMatch(browserSource, /journey-storage|JourneyRepository/);
  assert.doesNotMatch(
    productionSource,
    /compareAndWrite|\.replace\(|deleteAll|setItem\(|removeItem\(/,
  );
  assert.doesNotMatch(
    productionSource,
    /localStorage|sessionStorage|"atlas:[^"]+"|location\.search|location\.hash|URLSearchParams|console\./,
  );
  assert.doesNotMatch(productionSource, /html2canvas|\bQR\b|\bcover\b/i);
  assert.doesNotMatch(productionSource, /\b(?:mock|stub|demo)\b/i);
});

test("the Memory candidate picker preserves values across the full keyboard contract", () => {
  const candidate = oneCandidate();
  const alternate = {
    ...candidate,
    event: {
      ...candidate.event,
      eventName:
        '＝LOVE STADIUM LIVE「Beyond "KYUN"♡」with a deliberately long event title',
    },
    mode: "archive",
  };
  const options = buildMemoryCandidatePickerOptions(
    [candidate, alternate],
    messages,
  );
  assert.deepEqual(options, [
    {
      value: "",
      primary: messages.candidatePlaceholder,
      secondary: null,
    },
    {
      value: "0",
      primary: candidate.event.eventName,
      secondary: `${candidate.event.groupName} · ${candidate.event.date} · ${messages.card.modes[candidate.mode]}`,
    },
    {
      value: "1",
      primary: alternate.event.eventName,
      secondary: `${alternate.event.groupName} · ${alternate.event.date} · ${messages.card.modes[alternate.mode]}`,
    },
  ]);

  const keyCases = [
    [false, "Enter", 1, 1, { type: "open", activeIndex: 1 }],
    [false, " ", 1, 1, { type: "open", activeIndex: 1 }],
    [false, "ArrowDown", 1, 1, { type: "open", activeIndex: 1 }],
    [false, "ArrowUp", 1, 1, { type: "open", activeIndex: 0 }],
    [false, "Home", 1, 1, { type: "open", activeIndex: 0 }],
    [false, "End", 1, 1, { type: "open", activeIndex: 2 }],
    [true, "ArrowDown", 1, 1, { type: "move", activeIndex: 2 }],
    [true, "ArrowDown", 2, 1, { type: "move", activeIndex: 2 }],
    [true, "ArrowUp", 1, 1, { type: "move", activeIndex: 0 }],
    [true, "ArrowUp", 0, 1, { type: "move", activeIndex: 0 }],
    [true, "Home", 2, 1, { type: "move", activeIndex: 0 }],
    [true, "End", 0, 1, { type: "move", activeIndex: 2 }],
    [true, "Enter", 2, 1, { type: "commit", activeIndex: 2 }],
    [true, " ", 0, 1, { type: "commit", activeIndex: 0 }],
    [true, "Tab", 2, 1, { type: "commit-and-tab", activeIndex: 2 }],
    [true, "Escape", 2, 1, { type: "close" }],
    [true, "x", 1, 1, { type: "none" }],
  ];
  for (const [isOpen, key, activeIndex, selectedIndex, expected] of keyCases) {
    assert.deepEqual(
      resolveMemoryCandidatePickerKey({
        activeIndex,
        isOpen,
        key,
        optionCount: options.length,
        selectedIndex,
      }),
      expected,
      `${isOpen ? "open" : "closed"} ${key}`,
    );
  }

  const committedValues = [];
  assert.equal(
    commitMemoryCandidatePickerOption(options, 0, (value) =>
      committedValues.push(value),
    ),
    true,
  );
  assert.equal(
    commitMemoryCandidatePickerOption(options, 1, (value) =>
      committedValues.push(value),
    ),
    true,
  );
  assert.equal(
    commitMemoryCandidatePickerOption(options, 2, (value) =>
      committedValues.push(value),
    ),
    true,
  );
  assert.equal(
    commitMemoryCandidatePickerOption(options, 99, (value) =>
      committedValues.push(value),
    ),
    false,
  );
  assert.deepEqual(committedValues, ["", "0", "1"]);

  const closedHtml = renderToStaticMarkup(
    react.createElement(MemoryCandidatePicker, {
      candidates: [candidate],
      messages,
      onValueChange() {},
      value: "",
    }),
  );
  assert.match(closedHtml, /role="combobox"/);
  assert.match(closedHtml, /aria-expanded="false"/);
  assert.match(closedHtml, /aria-haspopup="listbox"/);
  const controlledListboxId = closedHtml.match(/aria-controls="([^"]+)"/)?.[1];
  assert.ok(controlledListboxId);
  assert.match(
    closedHtml,
    new RegExp(`id="${controlledListboxId}" role="listbox"`),
  );
  assert.match(closedHtml, /role="option"/);
  assert.match(closedHtml, /aria-selected="true"/);
  assert.doesNotMatch(closedHtml, /aria-activedescendant/);
  assert.doesNotMatch(closedHtml, /<(?:select|option)\b/);

  const selectedHtml = renderToStaticMarkup(
    react.createElement(MemoryCandidatePicker, {
      candidates: [candidate],
      messages,
      onValueChange() {},
      value: "0",
    }),
  );
  assert.match(selectedHtml, new RegExp(candidate.event.eventName));
  assert.match(selectedHtml, new RegExp(candidate.event.date));
});

test("the Memory editor uses the concise two-column design and safe defaults", async () => {
  const pageSource = await readFile(
    join(sourceRoot, "components", "memory", "MemoryPage.tsx"),
    "utf8",
  );
  const pickerSource = await readFile(
    join(sourceRoot, "components", "memory", "MemoryCandidatePicker.tsx"),
    "utf8",
  );
  const previewSource = await readFile(
    join(sourceRoot, "components", "memory", "MemoryPreview.tsx"),
    "utf8",
  );
  const messageSource = await readFile(
    join(sourceRoot, "i18n", "memory", "messages.ts"),
    "utf8",
  );
  const drawSource = await readFile(
    join(sourceRoot, "share", "memory-draw-plan.ts"),
    "utf8",
  );
  const css = await readFile(
    join(sourceRoot, "components", "memory", "memory-page.module.css"),
    "utf8",
  );

  assert.match(messageSource, /title: "制作一张 Memory"/);
  assert.equal(messageSource.match(/只有你勾选的内容会进入图片。/g)?.length, 1);
  assert.doesNotMatch(
    `${pageSource}\n${previewSource}\n${messageSource}`,
    /隐私白名单|privacy whitelist|allowlist|minimum disclosure/i,
  );

  const defaults = sourceBlock(
    pageSource,
    "function defaultDisclosureForCandidate(",
  );
  assert.match(defaults, /includeMode:\s*false/);
  assert.match(defaults, /nickname/);
  assert.match(defaults, /highlightIndexes:[\s\S]*\? \[0\] : \[\]/);
  assert.match(defaults, /songIndexes:[\s\S]*\.map\(\(_, index\) => index\)/);
  assert.match(pageSource, /displayCandidate\.exactMyPickHref \?/);
  assert.match(pageSource, /href=\{displayCandidate\.exactMyPickHref\}/);
  assert.match(pageSource, /className=\{styles\.workspace\}/);
  assert.match(pageSource, /MEMORY_NICKNAME_MAX_LENGTH/);
  assert.match(pageSource, /messages\.nicknameLabel/);
  assert.match(pageSource, /nickname:\s*event\.target\.value\.slice/);
  assert.match(pageSource, /updateSelection\(\{/);
  assert.match(css, /\.nicknameInput[\s\S]*?min-height:\s*2\.75rem/);
  assert.match(
    css,
    /\.nicknameInput[\s\S]*?border-radius:\s*var\(--atlas-radius-sm\)/,
  );

  const nativePickerTags = [];
  for (const [fileName, source] of [
    ["MemoryPage.tsx", pageSource],
    ["MemoryCandidatePicker.tsx", pickerSource],
  ]) {
    const sourceAst = typescript.createSourceFile(
      fileName,
      source,
      typescript.ScriptTarget.Latest,
      true,
      typescript.ScriptKind.TSX,
    );
    const visit = (node) => {
      if (
        (typescript.isJsxOpeningElement(node) ||
          typescript.isJsxSelfClosingElement(node)) &&
        ["select", "option"].includes(node.tagName.getText(sourceAst))
      ) {
        nativePickerTags.push(node.tagName.getText(sourceAst));
      }
      typescript.forEachChild(node, visit);
    };
    visit(sourceAst);
  }
  assert.deepEqual(nativePickerTags, []);
  assert.match(pageSource, /<MemoryCandidatePicker/);
  assert.match(pageSource, /onValueChange=\{selectCandidate\}/);
  assert.match(pickerSource, /role="combobox"/);
  assert.match(pickerSource, /aria-controls=\{listboxId\}/);
  assert.match(pickerSource, /aria-haspopup="listbox"/);
  assert.match(pickerSource, /aria-activedescendant=/);
  assert.match(pickerSource, /role="listbox"/);
  assert.match(pickerSource, /role="option"/);
  assert.match(pickerSource, /aria-selected=\{committed\}/);
  assert.match(pickerSource, /hidden=\{!isOpen\}/);
  assert.match(pickerSource, /listbox\.scrollTop/);
  assert.doesNotMatch(pickerSource, /scrollIntoView/);
  assert.match(pickerSource, /document\.addEventListener\("pointerdown"/);
  assert.match(pickerSource, /event\.key/);
  assert.match(pickerSource, /findAdjacentTabStop/);
  assert.match(
    pickerSource,
    /action\.type === "commit-and-tab"[\s\S]*?event\.preventDefault\(\)[\s\S]*?requestAnimationFrame/,
  );

  assert.doesNotMatch(`${drawSource}\n${css}`, /\bInter\b/);
  assert.match(drawSource, /system-ui/);
  assert.match(css, /\.previewCard svg/);
  assert.match(css, /width:\s*min\(calc\(100% - 2rem\),\s*76rem\)/);
  assert.match(css, /\.backLink[\s\S]*?min-height:\s*2\.75rem/);
  const directRuleBodies = (selector) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((match) =>
        match[1].split(",").some((candidate) => candidate.trim() === selector),
      )
      .map((match) => match[2])
      .join("\n");
  for (const selector of [
    ".candidateTrigger",
    ".candidateListbox",
    ".candidateOption",
    ".myPickLink",
    ".primaryButton",
  ]) {
    assert.match(
      directRuleBodies(selector),
      /border-radius:\s*var\(--atlas-radius-sm\)/,
      selector,
    );
  }
  const candidateTriggerRules = directRuleBodies(".candidateTrigger");
  for (const geometry of [
    /width:\s*100%/,
    /min-width:\s*0/,
    /min-height:\s*2\.75rem/,
    /padding:\s*0\.625rem 0\.75rem 0\.625rem 0\.875rem/,
    /border:\s*1px solid var\(--atlas-border-strong\)/,
    /background:\s*var\(--atlas-surface\)/,
  ]) {
    assert.match(candidateTriggerRules, geometry);
  }
  const candidateFocusRules = directRuleBodies(
    ".candidateTrigger:focus-visible",
  );
  assert.match(candidateFocusRules, /border-color:\s*var\(--atlas-focus\)/);
  assert.match(
    candidateFocusRules,
    /outline:\s*3px solid var\(--atlas-focus\)/,
  );
  assert.match(candidateFocusRules, /outline-offset:\s*2px/);
  const candidateListboxRules = directRuleBodies(".candidateListbox");
  for (const containment of [
    /inset-inline:\s*0/,
    /width:\s*100%/,
    /max-width:\s*100%/,
    /max-height:\s*min\(22rem,\s*calc\(100dvh - 2rem\)\)/,
    /overflow-x:\s*hidden/,
    /overflow-y:\s*auto/,
    /overscroll-behavior:\s*contain/,
    /background:\s*var\(--atlas-menu-surface\)/,
    /box-shadow:\s*var\(--atlas-shadow-menu\)/,
  ]) {
    assert.match(candidateListboxRules, containment);
  }
  const candidateOptionRules = directRuleBodies(".candidateOption");
  assert.match(candidateOptionRules, /width:\s*100%/);
  assert.match(candidateOptionRules, /min-width:\s*0/);
  assert.match(candidateOptionRules, /min-height:\s*2\.75rem/);
  for (const textSelector of [
    ".candidateOptionPrimary",
    ".candidateOptionSecondary",
  ]) {
    const textRules = directRuleBodies(textSelector);
    assert.match(textRules, /overflow-wrap:\s*anywhere/);
    assert.match(textRules, /white-space:\s*normal/);
  }
  assert.doesNotMatch(css, /\.candidateSelect/);
  assert.doesNotMatch(
    css,
    /(?:\.candidateTrigger|\.candidateListbox|\.candidateOption|\.myPickLink|\.primaryButton)[\s\S]{0,220}?border-radius:\s*999px/,
  );
  assert.match(
    css,
    /\.previewCard[\s\S]*?aspect-ratio:\s*1200 \/ 630[\s\S]*?border-radius:\s*0/,
  );
  assert.doesNotMatch(drawSource, /privacyLine/);
  assert.doesNotMatch(previewSource, /data-memory-preview-privacy/);
});

test("the route is fixed, noindex, localized by the one existing U1 shell", async () => {
  const routeSource = await readFile(
    join(sourceRoot, "app", "memory", "page.tsx"),
    "utf8",
  );
  const rootLayoutSource = await readFile(
    join(sourceRoot, "app", "layout.tsx"),
    "utf8",
  );
  const pageSource = await readFile(
    join(sourceRoot, "components", "memory", "MemoryPage.tsx"),
    "utf8",
  );
  const messageSource = await readFile(
    join(sourceRoot, "i18n", "memory", "messages.ts"),
    "utf8",
  );
  const clientRouteSource = await readFile(
    join(sourceRoot, "components", "memory", "MemoryRouteClient.tsx"),
    "utf8",
  );
  const routeEntries = await readdir(join(sourceRoot, "app", "memory"), {
    withFileTypes: true,
  });

  assert.deepEqual(
    routeEntries.map((entry) => entry.name),
    ["page.tsx"],
  );
  assert.equal(
    routeEntries.some((entry) => entry.name.includes("[")),
    false,
  );
  assert.match(routeSource, /robots:\s*{/);
  assert.match(routeSource, /index:\s*false/);
  assert.match(routeSource, /follow:\s*false/);
  assert.match(
    routeSource,
    /description:\s*"Turn one saved Atlas experience into a Memory PNG\."/,
  );
  assert.doesNotMatch(routeSource, /private, local-first/i);
  assert.match(routeSource, /GENERATED_PUBLIC_ATLAS_PROJECTION/);
  assert.match(routeSource, /resolveStaticPublicReference/);
  assert.match(routeSource, /eventPresentationOptions/);
  assert.match(routeSource, /<MemoryRouteClient/);
  assert.match(routeSource, /contextRecords=/);
  assert.match(routeSource, /sourceRevision=/);
  assert.doesNotMatch(routeSource, /<MemoryPage\b/);
  assert.doesNotMatch(
    routeSource,
    /params|generateStaticParams|AtlasShell|ShellProvider/,
  );
  assert.match(clientRouteSource, /^"use client";/);
  assert.match(clientRouteSource, /useMemo/);
  assert.match(clientRouteSource, /createMemoryContextResolver/);
  assert.match(
    clientRouteSource,
    /reference\.sourceRevision !== sourceRevision/,
  );
  assert.match(clientRouteSource, /status: "stale"/);
  assert.match(clientRouteSource, /status: "missing"/);
  assert.match(
    clientRouteSource,
    /resolvePublicContext=\{resolvePublicContext\}/,
  );
  assert.doesNotMatch(
    clientRouteSource,
    /localStorage|sessionStorage|server-only/,
  );
  assert.equal((rootLayoutSource.match(/<AtlasShell\b/g) ?? []).length, 1);
  assert.match(pageSource, /useShell\(\)/);
  assert.doesNotMatch(
    pageSource,
    /navigator\.language|resolveShellLocale|SHELL_MESSAGES|AtlasShell|ShellProvider/,
  );
  assert.match(messageSource, /import type { ShellLocale }/);
  assert.deepEqual(Object.keys(MEMORY_MESSAGES).sort(), [
    "en",
    "ja",
    "ko",
    "zh-CN",
  ]);
  assert.equal((pageSource.match(/<(?:select|option)\b/g) ?? []).length, 0);
});

test("the Memory route resolver only enriches exact revision records", () => {
  const currentRevision = "projection-revision";
  const currentReference = {
    entityId: sensitive.eventId,
    sourceRevision: currentRevision,
    fallback: {
      groupName: visible.group,
      title: visible.event,
      date: visible.date,
      venueName: null,
    },
  };
  const resolver = createMemoryContextResolver(currentRevision, [
    {
      entityId: sensitive.eventId,
      sourceRevision: currentRevision,
      groupName: "Canonical Group",
      eventName: "Canonical Event",
      performanceName: "Canonical Performance",
      date: "2026-08-26",
      venueName: "Canonical Venue",
      exactMyPickHref: "https://mypick.kozueginko.com/live/canonical-event/",
    },
    {
      entityId: "equal-love:event:stale-record",
      sourceRevision: "older-revision",
      groupName: "Stale Group",
      eventName: "Stale Event",
      performanceName: null,
      date: visible.date,
      venueName: null,
      exactMyPickHref: "https://mypick.kozueginko.com/live/stale-event/",
    },
  ]);

  assert.deepEqual(resolver(currentReference), {
    status: "resolved",
    context: {
      reference: currentReference,
      groupName: "Canonical Group",
      eventName: "Canonical Event",
      performanceName: "Canonical Performance",
      date: "2026-08-26",
      venueName: "Canonical Venue",
      exactMyPickHref: "https://mypick.kozueginko.com/live/canonical-event/",
    },
  });
  assert.deepEqual(
    resolver({ ...currentReference, sourceRevision: "older-revision" }),
    { status: "stale" },
  );
  assert.deepEqual(
    resolver({
      ...currentReference,
      entityId: "equal-love:event:not-in-projection",
    }),
    { status: "missing" },
  );
  assert.deepEqual(
    resolver({
      ...currentReference,
      entityId: "equal-love:event:stale-record",
    }),
    { status: "missing" },
  );
});

test("empty and unsafe local reads fail closed without synthetic data", () => {
  assert.deepEqual(createMemorySourceCandidates({ status: "absent" }), {
    status: "empty",
  });
  for (const read of [
    { status: "corrupt", raw: sensitive.raw },
    { status: "future-version", raw: sensitive.raw, version: 2 },
    {
      status: "invalid",
      raw: sensitive.raw,
      issue: { path: "$", message: "invalid" },
    },
    { status: "read-failed", raw: sensitive.raw, error: "read failed" },
  ]) {
    assert.deepEqual(createMemorySourceCandidates(read), {
      status: "unavailable",
    });
  }
});

registerRecapTests();
