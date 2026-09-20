import {
  parsePublicReferenceValue,
  type PublicEntityReference,
} from "./public-reference.js";
import {
  ContractValidationError,
  expectArray,
  expectExactKeys,
  expectInteger,
  expectIsoDate,
  expectIsoTimestamp,
  expectLiteral,
  expectPattern,
  expectRecord,
  expectString,
  expectUniqueStrings,
  issueFrom,
  type ContractIssue,
} from "./strict.js";

export const JOURNEY_DOCUMENT_SCHEMA_VERSION = 2 as const;

export type JourneyIntent = "interested" | "planned" | null;
export type ExperienceMode = "in-person" | "livestream" | "archive";

export interface LocalCustomEventFallback {
  readonly title: string;
  readonly date: string | null;
  readonly venueName: string | null;
}

export interface LocalCustomEventSubject {
  readonly kind: "local-custom-event";
  readonly localId: string;
  readonly fallback: LocalCustomEventFallback;
}

export interface PublicJourneySubject {
  readonly kind: "public-reference";
  readonly reference: PublicEntityReference<"event" | "performance">;
}

export type JourneySubject = LocalCustomEventSubject | PublicJourneySubject;

export interface JourneyExperienceEntry {
  readonly id: string;
  readonly mode: ExperienceMode;
  readonly occurredAt: string;
  readonly memo: string;
  readonly highlights: readonly string[];
  readonly songRefs: readonly PublicEntityReference<"song">[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface JourneyRecord {
  readonly id: string;
  readonly subject: JourneySubject;
  readonly intent: JourneyIntent;
  readonly experienceEntries: readonly JourneyExperienceEntry[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface JourneyDocumentV1 {
  readonly schemaVersion: 1;
  readonly revision: number;
  readonly updatedAt: string;
  readonly journeys: readonly JourneyRecord[];
}

export interface EventExpectation {
  readonly id: string;
  readonly snapshot: {
    readonly capturedAt: string;
    readonly eventRef: PublicEntityReference<"event">;
    readonly performanceRef: PublicEntityReference<"performance"> | null;
    readonly songRefs: readonly PublicEntityReference<"song">[];
    readonly privateText: string;
  };
  readonly comparisonTarget: {
    readonly journeyId: string;
    readonly experienceEntryId: string;
  } | null;
}

export interface SetlistChapter {
  readonly id: string;
  readonly title: string;
  readonly startOrder: number;
  readonly endOrder: number;
  readonly privateText: string;
}
export interface ChapterPerformance {
  readonly performanceRef: PublicEntityReference<"performance">;
  readonly setlistSnapshot: readonly {
    readonly order: number;
    readonly songRef: PublicEntityReference<"song">;
  }[];
  readonly chapters: readonly SetlistChapter[];
}
export interface SetlistChapterWork {
  readonly id: string;
  readonly title: string;
  readonly performances: readonly ChapterPerformance[];
  readonly createdAt: string;
  readonly updatedAt: string;
}
export interface JourneyDocumentV2 {
  readonly schemaVersion: 2;
  readonly revision: number;
  readonly updatedAt: string;
  readonly journeys: readonly JourneyRecord[];
  readonly expectations: readonly EventExpectation[];
  readonly setlistChapters: readonly SetlistChapterWork[];
}
export type JourneyDocument = JourneyDocumentV1 | JourneyDocumentV2;

/** Pure compatibility view; reading a legacy document never changes storage. */
export function currentJourneyDocument(
  value: JourneyDocument,
): JourneyDocumentV2 {
  return value.schemaVersion === 2
    ? value
    : { ...value, schemaVersion: 2, expectations: [], setlistChapters: [] };
}

export type JourneyDocumentReadResult =
  | { readonly status: "absent" }
  | {
      readonly status: "valid";
      readonly value: JourneyDocument;
      readonly raw: string;
    }
  | {
      readonly status: "future-version";
      readonly raw: string;
      readonly version: number;
    }
  | { readonly status: "corrupt"; readonly raw: string }
  | {
      readonly status: "invalid";
      readonly raw: string;
      readonly issue: ContractIssue;
    }
  | {
      readonly status: "read-failed";
      readonly raw: string | null;
      readonly error: string;
    };

const INTENTS = ["interested", "planned", null] as const;
const EXPERIENCE_MODES = ["in-person", "livestream", "archive"] as const;
const LOCAL_ID_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

function nullableText(value: unknown, path: string) {
  return value === null
    ? null
    : expectString(value, path, { min: 1, max: 256 });
}

function parseLocalCustomFallback(
  value: unknown,
  path: string,
): LocalCustomEventFallback {
  const record = expectRecord(value, path);
  expectExactKeys(record, path, ["title", "date", "venueName"]);
  return {
    title: expectString(record.title, `${path}.title`, { max: 256 }),
    date:
      record.date === null ? null : expectIsoDate(record.date, `${path}.date`),
    venueName: nullableText(record.venueName, `${path}.venueName`),
  };
}

function parseSubject(value: unknown, path: string): JourneySubject {
  const record = expectRecord(value, path);
  const kind = expectLiteral(record.kind, `${path}.kind`, [
    "local-custom-event",
    "public-reference",
  ] as const);
  if (kind === "local-custom-event") {
    expectExactKeys(record, path, ["kind", "localId", "fallback"]);
    return {
      kind,
      localId: expectPattern(
        record.localId,
        `${path}.localId`,
        LOCAL_ID_PATTERN,
        "expected a stable lowercase local id",
      ),
      fallback: parseLocalCustomFallback(record.fallback, `${path}.fallback`),
    };
  }
  expectExactKeys(record, path, ["kind", "reference"]);
  return {
    kind,
    reference: parsePublicReferenceValue(
      record.reference,
      `${path}.reference`,
      ["event", "performance"],
    ),
  };
}

function parseEntry(value: unknown, path: string): JourneyExperienceEntry {
  const record = expectRecord(value, path);
  expectExactKeys(record, path, [
    "id",
    "mode",
    "occurredAt",
    "memo",
    "highlights",
    "songRefs",
    "createdAt",
    "updatedAt",
  ]);
  const createdAt = expectIsoTimestamp(record.createdAt, `${path}.createdAt`);
  const updatedAt = expectIsoTimestamp(record.updatedAt, `${path}.updatedAt`);
  if (updatedAt < createdAt) {
    throw new ContractValidationError(
      `${path}.updatedAt`,
      "updatedAt cannot precede createdAt",
    );
  }
  return {
    id: expectPattern(
      record.id,
      `${path}.id`,
      LOCAL_ID_PATTERN,
      "expected a stable lowercase entry id",
    ),
    mode: expectLiteral(record.mode, `${path}.mode`, EXPERIENCE_MODES),
    occurredAt: expectIsoTimestamp(record.occurredAt, `${path}.occurredAt`),
    memo: expectString(record.memo, `${path}.memo`, { min: 0, max: 10_000 }),
    highlights: expectUniqueStrings(record.highlights, `${path}.highlights`, {
      maxItems: 100,
      maxLength: 256,
    }),
    songRefs: expectArray(record.songRefs, `${path}.songRefs`).map(
      (songRef, index) =>
        parsePublicReferenceValue(songRef, `${path}.songRefs[${index}]`, [
          "song",
        ]),
    ),
    createdAt,
    updatedAt,
  };
}

function parseJourney(value: unknown, path: string): JourneyRecord {
  const record = expectRecord(value, path);
  expectExactKeys(record, path, [
    "id",
    "subject",
    "intent",
    "experienceEntries",
    "createdAt",
    "updatedAt",
  ]);
  const createdAt = expectIsoTimestamp(record.createdAt, `${path}.createdAt`);
  const updatedAt = expectIsoTimestamp(record.updatedAt, `${path}.updatedAt`);
  if (updatedAt < createdAt) {
    throw new ContractValidationError(
      `${path}.updatedAt`,
      "updatedAt cannot precede createdAt",
    );
  }
  const experienceEntries = expectArray(
    record.experienceEntries,
    `${path}.experienceEntries`,
  ).map((entry, index) =>
    parseEntry(entry, `${path}.experienceEntries[${index}]`),
  );
  const entryIds = experienceEntries.map((entry) => entry.id);
  if (new Set(entryIds).size !== entryIds.length) {
    throw new ContractValidationError(
      `${path}.experienceEntries`,
      "entry ids must be unique within a Journey",
    );
  }
  if (experienceEntries.some((entry) => entry.updatedAt > updatedAt)) {
    throw new ContractValidationError(
      `${path}.updatedAt`,
      "Journey updatedAt must include entry updates",
    );
  }
  return {
    id: expectPattern(
      record.id,
      `${path}.id`,
      LOCAL_ID_PATTERN,
      "expected a stable lowercase Journey id",
    ),
    subject: parseSubject(record.subject, `${path}.subject`),
    intent: expectLiteral(record.intent, `${path}.intent`, INTENTS),
    experienceEntries,
    createdAt,
    updatedAt,
  };
}

export function parseJourneyDocumentValue(value: unknown): JourneyDocument {
  const record = expectRecord(value, "$");
  const schemaVersion = expectLiteral(record.schemaVersion, "$.schemaVersion", [
    1, 2,
  ] as const);
  expectExactKeys(record, "$", [
    "schemaVersion",
    "revision",
    "updatedAt",
    "journeys",
    ...(schemaVersion === 2 ? ["expectations", "setlistChapters"] : []),
  ]);
  const updatedAt = expectIsoTimestamp(record.updatedAt, "$.updatedAt");
  const journeys = expectArray(record.journeys, "$.journeys").map(
    (journey, index) => parseJourney(journey, `$.journeys[${index}]`),
  );
  const journeyIds = journeys.map((journey) => journey.id);
  if (new Set(journeyIds).size !== journeyIds.length) {
    throw new ContractValidationError(
      "$.journeys",
      "Journey ids must be unique",
    );
  }
  if (journeys.some((journey) => journey.updatedAt > updatedAt)) {
    throw new ContractValidationError(
      "$.updatedAt",
      "document updatedAt must include Journey updates",
    );
  }
  const common = {
    revision: expectInteger(record.revision, "$.revision", { min: 0 }),
    updatedAt,
    journeys,
  };
  if (schemaVersion === 1) return { schemaVersion, ...common };
  const expectations = parseUniqueCollection(
    record.expectations,
    "$.expectations",
    parseExpectation,
  );
  const setlistChapters = parseUniqueCollection(
    record.setlistChapters,
    "$.setlistChapters",
    parseChapterWork,
  );
  if (
    expectations.some((item) => item.snapshot.capturedAt > updatedAt) ||
    setlistChapters.some((item) => item.updatedAt > updatedAt)
  ) {
    throw new ContractValidationError(
      "$.updatedAt",
      "document timestamp must include all saved work",
    );
  }
  return { schemaVersion, ...common, expectations, setlistChapters };
}

function parseUniqueCollection<T extends { readonly id: string }>(
  value: unknown,
  path: string,
  parse: (value: unknown, path: string) => T,
): T[] {
  const items = expectArray(value, path);
  if (items.length > 200)
    throw new ContractValidationError(path, "at most 200 saved works");
  const result = items.map((item, index) => parse(item, `${path}[${index}]`));
  if (new Set(result.map((item) => item.id)).size !== result.length)
    throw new ContractValidationError(path, "duplicate work id");
  return result;
}
function workId(value: unknown, path: string) {
  return expectPattern(
    value,
    path,
    LOCAL_ID_PATTERN,
    "expected stable lowercase id",
  );
}
function parseExpectation(value: unknown, path: string): EventExpectation {
  const record = expectRecord(value, path);
  expectExactKeys(record, path, ["id", "snapshot", "comparisonTarget"]);
  const snapshot = expectRecord(record.snapshot, `${path}.snapshot`);
  expectExactKeys(snapshot, `${path}.snapshot`, [
    "capturedAt",
    "eventRef",
    "performanceRef",
    "songRefs",
    "privateText",
  ]);
  const eventRef = parsePublicReferenceValue(
    snapshot.eventRef,
    `${path}.snapshot.eventRef`,
    ["event"],
  );
  const performanceRef =
    snapshot.performanceRef === null
      ? null
      : parsePublicReferenceValue(
          snapshot.performanceRef,
          `${path}.snapshot.performanceRef`,
          ["performance"],
        );
  if (
    performanceRef &&
    eventIdForPerformance(performanceRef.entityId) !== eventRef.entityId
  )
    throw new ContractValidationError(
      path,
      "performance must belong to expected event",
    );
  const songs = expectArray(snapshot.songRefs, `${path}.snapshot.songRefs`).map(
    (item, index) =>
      parsePublicReferenceValue(item, `${path}.snapshot.songRefs[${index}]`, [
        "song",
      ]),
  );
  if (
    songs.length > 12 ||
    new Set(songs.map((song) => song.entityId)).size !== songs.length
  )
    throw new ContractValidationError(
      path,
      "choose at most twelve unique expected songs",
    );
  let comparisonTarget: EventExpectation["comparisonTarget"] = null;
  if (record.comparisonTarget !== null) {
    const target = expectRecord(
      record.comparisonTarget,
      `${path}.comparisonTarget`,
    );
    expectExactKeys(target, `${path}.comparisonTarget`, [
      "journeyId",
      "experienceEntryId",
    ]);
    comparisonTarget = {
      journeyId: workId(target.journeyId, path),
      experienceEntryId: workId(target.experienceEntryId, path),
    };
  }
  return {
    id: workId(record.id, `${path}.id`),
    snapshot: {
      capturedAt: expectIsoTimestamp(snapshot.capturedAt, path),
      eventRef,
      performanceRef,
      songRefs: songs,
      privateText: expectString(snapshot.privateText, path, {
        min: 0,
        max: 2000,
      }),
    },
    comparisonTarget,
  };
}
export function eventIdForPerformance(id: string) {
  const [site, , event] = id.split(":");
  return `${site}:event:${event}`;
}
function parseChapterWork(value: unknown, path: string): SetlistChapterWork {
  const record = expectRecord(value, path);
  expectExactKeys(record, path, [
    "id",
    "title",
    "performances",
    "createdAt",
    "updatedAt",
  ]);
  const performances = expectArray(
    record.performances,
    `${path}.performances`,
  ).map((item, index): ChapterPerformance => {
    const p = `${path}.performances[${index}]`;
    const performance = expectRecord(item, p);
    expectExactKeys(performance, p, [
      "performanceRef",
      "setlistSnapshot",
      "chapters",
    ]);
    const performanceRef = parsePublicReferenceValue(
      performance.performanceRef,
      p,
      ["performance"],
    );
    const setlistSnapshot = expectArray(performance.setlistSnapshot, p).map(
      (entry) => {
        const row = expectRecord(entry, p);
        expectExactKeys(row, p, ["order", "songRef"]);
        return {
          order: expectInteger(row.order, p, { min: 1 }),
          songRef: parsePublicReferenceValue(row.songRef, p, ["song"]),
        };
      },
    );
    if (
      !setlistSnapshot.length ||
      setlistSnapshot.length > 200 ||
      setlistSnapshot.some(
        (row, i) => i > 0 && row.order <= setlistSnapshot[i - 1].order,
      )
    )
      throw new ContractValidationError(
        p,
        "saved setlist must preserve strictly increasing occurrence order",
      );
    const chapters = parseUniqueCollection(
      performance.chapters,
      `${p}.chapters`,
      (entry, at): SetlistChapter => {
        const chapter = expectRecord(entry, at);
        expectExactKeys(chapter, at, [
          "id",
          "title",
          "startOrder",
          "endOrder",
          "privateText",
        ]);
        return {
          id: workId(chapter.id, at),
          title: expectString(chapter.title, at, { max: 100 }),
          startOrder: expectInteger(chapter.startOrder, at, { min: 1 }),
          endOrder: expectInteger(chapter.endOrder, at, { min: 1 }),
          privateText: expectString(chapter.privateText, at, {
            min: 0,
            max: 2000,
          }),
        };
      },
    );
    if (chapters.length < 3 || chapters.length > 6)
      throw new ContractValidationError(
        p,
        "each performance requires three to six personal chapters",
      );
    let cursor = 0;
    for (const chapter of chapters) {
      const end = setlistSnapshot.findIndex(
        (row) => row.order === chapter.endOrder,
      );
      if (setlistSnapshot[cursor]?.order !== chapter.startOrder || end < cursor)
        throw new ContractValidationError(
          p,
          "chapters must partition the saved setlist without gaps or overlap",
        );
      cursor = end + 1;
    }
    if (cursor !== setlistSnapshot.length)
      throw new ContractValidationError(
        p,
        "chapters must cover the saved setlist",
      );
    return { performanceRef, setlistSnapshot, chapters };
  });
  if (
    performances.length < 1 ||
    performances.length > 2 ||
    new Set(performances.map((p) => p.performanceRef.entityId)).size !==
      performances.length
  )
    throw new ContractValidationError(
      path,
      "select one or two distinct performances",
    );
  const createdAt = expectIsoTimestamp(record.createdAt, path);
  const updatedAt = expectIsoTimestamp(record.updatedAt, path);
  if (updatedAt < createdAt)
    throw new ContractValidationError(path, "updatedAt precedes creation");
  return {
    id: workId(record.id, path),
    title: expectString(record.title, path, { max: 100 }),
    performances,
    createdAt,
    updatedAt,
  };
}

export function parseJourneyDocument(
  raw: string | null,
): JourneyDocumentReadResult {
  if (raw === null) {
    return { status: "absent" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "corrupt", raw };
  }
  try {
    const versionRecord = expectRecord(parsed, "$");
    if (
      typeof versionRecord.schemaVersion === "number" &&
      Number.isInteger(versionRecord.schemaVersion) &&
      versionRecord.schemaVersion > JOURNEY_DOCUMENT_SCHEMA_VERSION
    ) {
      return {
        status: "future-version",
        raw,
        version: versionRecord.schemaVersion,
      };
    }
    return { status: "valid", raw, value: parseJourneyDocumentValue(parsed) };
  } catch (error) {
    return { status: "invalid", raw, issue: issueFrom(error) };
  }
}

export async function readJourneyDocument(
  readRaw: () => Promise<string | null>,
  rawOnFailure: string | null = null,
): Promise<JourneyDocumentReadResult> {
  try {
    return parseJourneyDocument(await readRaw());
  } catch (error) {
    return {
      status: "read-failed",
      raw: rawOnFailure,
      error: error instanceof Error ? error.message : "Journey read failed",
    };
  }
}
