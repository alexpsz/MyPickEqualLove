import type { StoredPicks } from "../schema/music";
import type { ExportOptions } from "../schema/export";
import { DEFAULT_EXPORT_OPTIONS } from "../config/exportPresets";
import {
  parseCurrentExportOptions,
  parseLegacyExportOptions,
  serializeExportOptions,
} from "./exportOptions";
import {
  EXPRESSION_LIMIT,
  parseGuideDocument,
  parseSongBookmark,
  type GuideDocument,
  type SongBookmark,
} from "./guideDocument";

export const CURRENT_BOARD_SCHEMA_VERSION = 2;
// The existing key is retained. Its suffix is not the document version.
export const BOARD_LIBRARY_SCHEMA_VERSION = 2;
export const BOARD_NAME_MAX_LENGTH = 40;
export const BOARD_SNAPSHOT_LIMIT_PER_SCOPE = 20;

const MAX_LIBRARY_ENTRIES = 200;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface MutableStorageLike extends StorageLike {
  removeItem(key: string): void;
}

export interface BoardScope {
  projectId: string;
  experienceId: string;
  contextId: string | null;
}

export interface BoardSnapshot extends BoardScope {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  picks: StoredPicks;
}

export interface BoardLibraryDocument {
  schemaVersion: typeof BOARD_LIBRARY_SCHEMA_VERSION;
  revision: number;
  snapshots: BoardSnapshot[];
  guides: GuideDocument[];
  bookmarks: SongBookmark[];
}

export type StorageLoadStatus =
  | "empty"
  | "loaded"
  | "migrated"
  | "invalid"
  | "unsupported"
  | "unavailable";

export interface StoredBoardLoadResult {
  picks: StoredPicks;
  status: StorageLoadStatus;
}

export type StoredBoardImportResult =
  | { ok: true }
  | { ok: false; error: "storage"; rollbackComplete: boolean };

export interface StoredOptionsLoadResult {
  options: ExportOptions | null;
  status: StorageLoadStatus;
}

export type StoredOptionsMutationResult =
  | { ok: true; options: ExportOptions }
  | { ok: false; status: StorageLoadStatus };

export interface BoardLibraryLoadResult {
  document: BoardLibraryDocument;
  status: StorageLoadStatus;
  raw: string | null;
}

export type BoardLibraryError =
  | "empty-name"
  | "name-too-long"
  | "duplicate-name"
  | "duplicate-id"
  | "capacity"
  | "empty-board"
  | "not-found";

export type BoardLibraryMutationResult =
  | { ok: true; document: BoardLibraryDocument; snapshot: BoardSnapshot }
  | { ok: false; error: BoardLibraryError };

export type StoredBoardLibraryMutationResult =
  | BoardLibraryMutationResult
  | { ok: false; error: "storage" };

export function createEmptyBoardLibrary(): BoardLibraryDocument {
  return {
    schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION,
    revision: 0,
    snapshots: [],
    guides: [],
    bookmarks: [],
  };
}

export function loadStoredBoard({
  storage,
  versionedKey,
  legacyKey,
  sanitize,
}: {
  storage: StorageLike;
  versionedKey: string;
  legacyKey: string;
  sanitize: (picks: StoredPicks) => StoredPicks;
}): StoredBoardLoadResult {
  let serialized: string | null;
  try {
    serialized = storage.getItem(versionedKey);
  } catch {
    return { picks: {}, status: "unavailable" };
  }

  if (serialized !== null) {
    return parseVersionedBoard(serialized, sanitize);
  }

  let legacySerialized: string | null;
  try {
    legacySerialized = storage.getItem(legacyKey);
  } catch {
    return { picks: {}, status: "unavailable" };
  }
  if (legacySerialized === null) {
    return { picks: {}, status: "empty" };
  }

  const legacyPicks = parseStoredPicksRecord(legacySerialized);
  if (!legacyPicks) {
    return { picks: {}, status: "invalid" };
  }

  const picks = sanitize(legacyPicks);
  const migrated = saveStoredBoard(storage, versionedKey, picks);
  return { picks, status: migrated ? "migrated" : "unavailable" };
}

export function saveStoredBoard(
  storage: StorageLike,
  versionedKey: string,
  picks: StoredPicks,
) {
  try {
    storage.setItem(versionedKey, serializeStoredBoard(picks));
    return true;
  } catch {
    return false;
  }
}

function serializeStoredBoard(picks: StoredPicks) {
  return JSON.stringify({
    schemaVersion: CURRENT_BOARD_SCHEMA_VERSION,
    picks,
  });
}

export function importStoredBoard({
  storage,
  versionedKey,
  picks,
  context,
}: {
  storage: MutableStorageLike;
  versionedKey: string;
  picks: StoredPicks;
  context?: { key: string; value: string };
}): StoredBoardImportResult {
  const boardValue = serializeStoredBoard(picks);
  let previousBoardValue: string | null;
  let previousContextValue: string | null = null;

  try {
    previousBoardValue = storage.getItem(versionedKey);
    if (previousBoardValue !== null) {
      const existing = parseVersionedBoard(
        previousBoardValue,
        (storedPicks) => storedPicks,
      );
      if (existing.status !== "loaded") {
        return { ok: false, error: "storage", rollbackComplete: true };
      }
    }
    if (context) {
      previousContextValue = storage.getItem(context.key);
    }
  } catch {
    return { ok: false, error: "storage", rollbackComplete: true };
  }

  const writes = [
    { key: versionedKey, value: boardValue, previous: previousBoardValue },
    ...(context
      ? [
          {
            key: context.key,
            value: context.value,
            previous: previousContextValue,
          },
        ]
      : []),
  ];
  const appliedWrites: typeof writes = [];

  try {
    for (const write of writes) {
      storage.setItem(write.key, write.value);
      appliedWrites.push(write);
    }
    for (const write of writes) {
      if (storage.getItem(write.key) !== write.value) {
        throw new Error("Stored board import verification failed");
      }
    }
    return { ok: true };
  } catch {
    const rollbackComplete = rollbackStorageWrites(storage, appliedWrites);
    return { ok: false, error: "storage", rollbackComplete };
  }
}

function rollbackStorageWrites(
  storage: MutableStorageLike,
  writes: Array<{ key: string; previous: string | null }>,
) {
  let rollbackComplete = true;
  for (const write of writes.slice().reverse()) {
    try {
      if (write.previous === null) {
        storage.removeItem(write.key);
      } else {
        storage.setItem(write.key, write.previous);
      }
    } catch {
      rollbackComplete = false;
    }
  }

  for (const write of writes) {
    try {
      if (storage.getItem(write.key) !== write.previous) {
        rollbackComplete = false;
      }
    } catch {
      rollbackComplete = false;
    }
  }
  return rollbackComplete;
}

export function loadStoredOptions({
  storage,
  versionedKey,
  legacyKey,
}: {
  storage: StorageLike;
  versionedKey: string;
  legacyKey: string;
}): StoredOptionsLoadResult {
  let serialized: string | null;
  try {
    serialized = storage.getItem(versionedKey);
  } catch {
    return { options: null, status: "unavailable" };
  }

  if (serialized !== null) {
    const parsed = parseCurrentExportOptions(serialized);
    if (parsed.status === "canonical") {
      return { options: parsed.options, status: "loaded" };
    }
    if (parsed.status === "intermediate") {
      const migrated = saveStoredOptions(storage, versionedKey, parsed.options);
      return {
        options: parsed.options,
        status: migrated ? "migrated" : "unavailable",
      };
    }
    return { options: null, status: parsed.status };
  }

  let legacySerialized: string | null;
  try {
    legacySerialized = storage.getItem(legacyKey);
  } catch {
    return { options: null, status: "unavailable" };
  }
  if (legacySerialized === null) {
    return { options: null, status: "empty" };
  }

  const options = parseLegacyExportOptions(legacySerialized);
  if (!options) {
    return { options: null, status: "invalid" };
  }

  const migrated = saveStoredOptions(storage, versionedKey, options);
  return { options, status: migrated ? "migrated" : "unavailable" };
}

export function saveStoredOptions(
  storage: StorageLike,
  versionedKey: string,
  options: ExportOptions,
) {
  try {
    const serialized = serializeExportOptions(options);
    storage.setItem(versionedKey, serialized);
    return storage.getItem(versionedKey) === serialized;
  } catch {
    return false;
  }
}

export function mutateStoredOptions({
  storage,
  versionedKey,
  legacyKey,
  update,
}: {
  storage: StorageLike;
  versionedKey: string;
  legacyKey: string;
  update: (current: ExportOptions) => ExportOptions;
}): StoredOptionsMutationResult {
  const current = loadStoredOptions({ storage, versionedKey, legacyKey });
  if (!isWritableStorageStatus(current.status)) {
    return { ok: false, status: current.status };
  }

  const options = update(current.options ?? DEFAULT_EXPORT_OPTIONS);
  if (!saveStoredOptions(storage, versionedKey, options)) {
    return { ok: false, status: "unavailable" };
  }
  return { ok: true, options };
}

function isWritableStorageStatus(status: StorageLoadStatus) {
  return status === "empty" || status === "loaded" || status === "migrated";
}

export function loadBoardLibrary(
  storage: StorageLike,
  storageKey: string,
  expectedProjectId?: string,
): BoardLibraryLoadResult {
  let serialized: string | null;
  try {
    serialized = storage.getItem(storageKey);
  } catch {
    return {
      document: createEmptyBoardLibrary(),
      status: "unavailable",
      raw: null,
    };
  }

  if (serialized === null) {
    return { document: createEmptyBoardLibrary(), status: "empty", raw: null };
  }
  return parseBoardLibrary(serialized, expectedProjectId);
}

export function parseBoardLibrary(
  serialized: string,
  expectedProjectId?: string,
): BoardLibraryLoadResult {
  const invalid = (
    status: StorageLoadStatus = "invalid",
  ): BoardLibraryLoadResult => ({
    document: createEmptyBoardLibrary(),
    status,
    raw: serialized,
  });
  if (serialized.length > 2 * 1024 * 1024) return invalid();
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized) as unknown;
  } catch {
    return invalid();
  }

  if (!isRecord(parsed)) {
    return invalid();
  }
  if (
    parsed.schemaVersion !== 1 &&
    parsed.schemaVersion !== BOARD_LIBRARY_SCHEMA_VERSION
  ) {
    return invalid("unsupported");
  }
  const legacy = parsed.schemaVersion === 1;
  const expectedKeys = legacy
    ? ["schemaVersion", "snapshots"]
    : ["schemaVersion", "revision", "snapshots", "guides", "bookmarks"];
  if (
    Object.keys(parsed).length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.hasOwn(parsed, key))
  )
    return invalid();
  if (!Array.isArray(parsed.snapshots)) {
    return invalid();
  }

  if (parsed.snapshots.length > MAX_LIBRARY_ENTRIES) {
    return invalid();
  }

  const guides: GuideDocument[] = [];
  const bookmarks: SongBookmark[] = [];
  if (!legacy) {
    if (
      !Number.isSafeInteger(parsed.revision) ||
      (parsed.revision as number) < 0 ||
      !Array.isArray(parsed.guides) ||
      !Array.isArray(parsed.bookmarks) ||
      parsed.guides.length > EXPRESSION_LIMIT ||
      parsed.bookmarks.length > EXPRESSION_LIMIT
    )
      return invalid();
    for (const value of parsed.guides) {
      const guide = parseGuideDocument(value, expectedProjectId);
      if (!guide || guides.some((item) => item.id === guide.id))
        return invalid();
      guides.push(guide);
    }
    for (const value of parsed.bookmarks) {
      const bookmark = parseSongBookmark(value, expectedProjectId);
      if (!bookmark || bookmarks.some((item) => item.id === bookmark.id))
        return invalid();
      bookmarks.push(bookmark);
    }
  }

  const seenIds = new Set<string>();
  const scopeNameKeys = new Set<string>();
  const scopeCounts = new Map<string, number>();
  const snapshots: BoardSnapshot[] = [];
  for (const value of parsed.snapshots) {
    const snapshot = parseBoardSnapshot(value);
    if (
      !snapshot ||
      seenIds.has(snapshot.id) ||
      (expectedProjectId !== undefined &&
        snapshot.projectId !== expectedProjectId)
    ) {
      return invalid();
    }
    const scopeKey = getBoardScopeKey(snapshot);
    const scopeNameKey = `${scopeKey}\u0000${snapshot.name.toLocaleLowerCase("en-US")}`;
    const nextScopeCount = (scopeCounts.get(scopeKey) ?? 0) + 1;
    if (
      scopeNameKeys.has(scopeNameKey) ||
      nextScopeCount > BOARD_SNAPSHOT_LIMIT_PER_SCOPE
    ) {
      return invalid();
    }
    seenIds.add(snapshot.id);
    scopeNameKeys.add(scopeNameKey);
    scopeCounts.set(scopeKey, nextScopeCount);
    snapshots.push(snapshot);
  }

  return {
    document: {
      schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION,
      revision: legacy ? 0 : (parsed.revision as number),
      snapshots,
      guides,
      bookmarks,
    },
    status: "loaded",
    raw: serialized,
  };
}

type LibraryWriteResult =
  | { ok: true; document: BoardLibraryDocument; raw: string }
  | { ok: false; error: "storage" | "conflict" | "invalid" };

/** One write path for snapshots and expressions. Reads and parsing never migrate storage. */
function commitBoardLibrary(
  storage: StorageLike,
  key: string,
  expectedRaw: string | null,
  next: BoardLibraryDocument,
  projectId?: string,
): LibraryWriteResult {
  const raw = JSON.stringify(next);
  const validated = parseBoardLibrary(raw, projectId);
  if (validated.status !== "loaded") return { ok: false, error: "invalid" };
  try {
    if (storage.getItem(key) !== expectedRaw)
      return { ok: false, error: "conflict" };
    storage.setItem(key, raw);
    if (storage.getItem(key) === raw)
      return { ok: true, document: validated.document, raw };
  } catch {
    // Restore only our own attempted value, never a concurrent writer's value.
  }
  try {
    if (storage.getItem(key) === raw) {
      if (expectedRaw === null) storage.removeItem?.(key);
      else storage.setItem(key, expectedRaw);
    }
  } catch {
    // The caller receives failure and must reload before another attempt.
  }
  return { ok: false, error: "storage" };
}

export function saveBoardLibrary(
  storage: StorageLike,
  storageKey: string,
  document: BoardLibraryDocument,
) {
  const latest = loadBoardLibrary(storage, storageKey);
  if (latest.status !== "empty" && latest.status !== "loaded") return false;
  return commitBoardLibrary(storage, storageKey, latest.raw, {
    ...document,
    revision: latest.document.revision + 1,
  }).ok;
}

export function mutateStoredBoardLibrary(
  storage: StorageLike,
  storageKey: string,
  expectedProjectId: string,
  mutate: (document: BoardLibraryDocument) => BoardLibraryMutationResult,
): StoredBoardLibraryMutationResult {
  const latest = loadBoardLibrary(storage, storageKey, expectedProjectId);
  if (latest.status !== "empty" && latest.status !== "loaded") {
    return { ok: false, error: "storage" };
  }

  const result = mutate(latest.document);
  if (!result.ok) return result;
  const committed = commitBoardLibrary(
    storage,
    storageKey,
    latest.raw,
    {
      ...result.document,
      revision: latest.document.revision + 1,
      guides: latest.document.guides,
      bookmarks: latest.document.bookmarks,
    },
    expectedProjectId,
  );
  if (!committed.ok) {
    return { ok: false, error: "storage" };
  }

  return { ...result, document: committed.document };
}

/** A stale expression editor must reload; it cannot overwrite another tab's work. */
export function mutateStoredExpressions(
  storage: StorageLike,
  storageKey: string,
  projectId: string,
  expectedRaw: string | null,
  mutate: (document: BoardLibraryDocument) => BoardLibraryDocument,
): LibraryWriteResult {
  const latest = loadBoardLibrary(storage, storageKey, projectId);
  if (latest.status !== "empty" && latest.status !== "loaded")
    return { ok: false, error: "storage" };
  if (latest.raw !== expectedRaw) return { ok: false, error: "conflict" };
  let edited: BoardLibraryDocument;
  try {
    edited = mutate(structuredClone(latest.document));
  } catch {
    return { ok: false, error: "invalid" };
  }
  return commitBoardLibrary(
    storage,
    storageKey,
    expectedRaw,
    {
      ...latest.document,
      revision: latest.document.revision + 1,
      guides: edited.guides,
      bookmarks: edited.bookmarks,
    },
    projectId,
  );
}

export function getSnapshotsForScope(
  document: BoardLibraryDocument,
  scope: BoardScope,
  sanitize: (picks: StoredPicks) => StoredPicks,
) {
  return document.snapshots
    .filter((snapshot) => sameBoardScope(snapshot, scope))
    .map((snapshot) => ({ ...snapshot, picks: sanitize(snapshot.picks) }))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function addBoardSnapshot(
  document: BoardLibraryDocument,
  input: {
    id: string;
    name: string;
    now: string;
    scope: BoardScope;
    picks: StoredPicks;
  },
  limit = BOARD_SNAPSHOT_LIMIT_PER_SCOPE,
): BoardLibraryMutationResult {
  const normalizedName = normalizeBoardName(input.name);
  const nameError = validateBoardName(normalizedName);
  if (nameError) return { ok: false, error: nameError };
  if (Object.keys(input.picks).length === 0) {
    return { ok: false, error: "empty-board" };
  }
  if (document.snapshots.some((snapshot) => snapshot.id === input.id)) {
    return { ok: false, error: "duplicate-id" };
  }
  if (document.snapshots.length >= MAX_LIBRARY_ENTRIES) {
    return { ok: false, error: "capacity" };
  }

  const scopedSnapshots = document.snapshots.filter((snapshot) =>
    sameBoardScope(snapshot, input.scope),
  );
  if (scopedSnapshots.length >= Math.max(1, Math.floor(limit))) {
    return { ok: false, error: "capacity" };
  }
  if (
    scopedSnapshots.some((snapshot) =>
      sameBoardName(snapshot.name, normalizedName),
    )
  ) {
    return { ok: false, error: "duplicate-name" };
  }

  const snapshot: BoardSnapshot = {
    id: input.id,
    name: normalizedName,
    createdAt: input.now,
    updatedAt: input.now,
    ...input.scope,
    picks: { ...input.picks },
  };

  return {
    ok: true,
    snapshot,
    document: {
      ...document,
      schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION,
      snapshots: [...document.snapshots, snapshot],
    },
  };
}

export function renameBoardSnapshot(
  document: BoardLibraryDocument,
  input: {
    snapshotId: string;
    name: string;
    now: string;
  },
): BoardLibraryMutationResult {
  const target = document.snapshots.find(
    (snapshot) => snapshot.id === input.snapshotId,
  );
  if (!target) return { ok: false, error: "not-found" };

  const normalizedName = normalizeBoardName(input.name);
  const nameError = validateBoardName(normalizedName);
  if (nameError) return { ok: false, error: nameError };
  if (
    document.snapshots.some(
      (snapshot) =>
        snapshot.id !== target.id &&
        sameBoardScope(snapshot, target) &&
        sameBoardName(snapshot.name, normalizedName),
    )
  ) {
    return { ok: false, error: "duplicate-name" };
  }

  const snapshot = {
    ...target,
    name: normalizedName,
    updatedAt: input.now,
  };
  return {
    ok: true,
    snapshot,
    document: {
      ...document,
      schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION,
      snapshots: document.snapshots.map((candidate) =>
        candidate.id === target.id ? snapshot : candidate,
      ),
    },
  };
}

export function deleteBoardSnapshot(
  document: BoardLibraryDocument,
  snapshotId: string,
): BoardLibraryMutationResult {
  const snapshot = document.snapshots.find(
    (candidate) => candidate.id === snapshotId,
  );
  if (!snapshot) return { ok: false, error: "not-found" };

  return {
    ok: true,
    snapshot,
    document: {
      ...document,
      schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION,
      snapshots: document.snapshots.filter(
        (candidate) => candidate.id !== snapshotId,
      ),
    },
  };
}

export function normalizeBoardName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ");
}

export function sameBoardScope(left: BoardScope, right: BoardScope) {
  return (
    left.projectId === right.projectId &&
    left.experienceId === right.experienceId &&
    left.contextId === right.contextId
  );
}

export function getBoardScopeKey(scope: BoardScope) {
  return `${scope.projectId}\u0000${scope.experienceId}\u0000${scope.contextId ?? ""}`;
}

function parseVersionedBoard(
  serialized: string,
  sanitize: (picks: StoredPicks) => StoredPicks,
): StoredBoardLoadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized) as unknown;
  } catch {
    return { picks: {}, status: "invalid" };
  }
  if (!isRecord(parsed)) return { picks: {}, status: "invalid" };
  if (parsed.schemaVersion !== CURRENT_BOARD_SCHEMA_VERSION) {
    return { picks: {}, status: "unsupported" };
  }

  const picks = parseStoredPicksValue(parsed.picks);
  if (!picks) return { picks: {}, status: "invalid" };
  return { picks: sanitize(picks), status: "loaded" };
}

function parseStoredPicksRecord(serialized: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized) as unknown;
  } catch {
    return null;
  }
  return parseStoredPicksValue(parsed);
}

function parseStoredPicksValue(value: unknown): StoredPicks | null {
  if (!isRecord(value)) return null;
  const picks: StoredPicks = {};
  for (const [slotId, songId] of Object.entries(value)) {
    if (slotId.length > 0 && typeof songId === "string" && songId.length > 0) {
      picks[slotId] = songId;
    }
  }
  return picks;
}

function parseBoardSnapshot(value: unknown): BoardSnapshot | null {
  if (!isRecord(value)) return null;
  const keys = [
    "id",
    "name",
    "createdAt",
    "updatedAt",
    "projectId",
    "experienceId",
    "contextId",
    "picks",
  ];
  if (
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  )
    return null;
  const { id, name, createdAt, updatedAt, projectId, experienceId, contextId } =
    value;
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    typeof name !== "string" ||
    validateBoardName(normalizeBoardName(name)) ||
    name !== normalizeBoardName(name) ||
    typeof createdAt !== "string" ||
    !isIsoTimestamp(createdAt) ||
    typeof updatedAt !== "string" ||
    !isIsoTimestamp(updatedAt) ||
    typeof projectId !== "string" ||
    projectId.length === 0 ||
    typeof experienceId !== "string" ||
    experienceId.length === 0 ||
    (contextId !== null && typeof contextId !== "string")
  ) {
    return null;
  }

  const picks = parseStoredPicksValue(value.picks);
  if (
    !picks ||
    Object.keys(picks).length === 0 ||
    !isRecord(value.picks) ||
    Object.keys(value.picks).length !== Object.keys(picks).length
  )
    return null;
  return {
    id,
    name,
    createdAt,
    updatedAt,
    projectId,
    experienceId,
    contextId,
    picks,
  };
}

function validateBoardName(name: string): BoardLibraryError | null {
  if (name.length === 0) return "empty-name";
  if (name.length > BOARD_NAME_MAX_LENGTH) return "name-too-long";
  return null;
}

function sameBoardName(left: string, right: string) {
  return left.toLocaleLowerCase("en-US") === right.toLocaleLowerCase("en-US");
}

function isIsoTimestamp(value: string) {
  const timestamp = Date.parse(value);
  return (
    Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
