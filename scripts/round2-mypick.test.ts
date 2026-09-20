import test from "node:test";
import assert from "node:assert/strict";
import {
  createEmptyBoardLibrary,
  loadBoardLibrary,
  mutateStoredExpressions,
  mutateStoredBoardLibrary,
  addBoardSnapshot,
  renameBoardSnapshot,
  deleteBoardSnapshot,
} from "../src/utils/boardStorage";
import {
  currentVideoCueUrl,
  decodeGuideFragment,
  encodeGuideFragment,
  parseGuideDocument,
  parseGuidePublic,
  parseSongBookmark,
  type GuideDocument,
  type GuidePublic,
} from "../src/utils/guideDocument";
import {
  deriveLocalInsertion,
  insertionPicks,
} from "../src/utils/localRankInsertion";
import {
  creatorNextSteps,
  creatorGuideExamples,
} from "../src/utils/creatorNextSteps";
import { CURRENT_PROJECT_RUNTIME as joy } from "../src/projects/nearly-equal-joy/runtime";
import { CURRENT_PROJECT_RUNTIME as notMe } from "../src/projects/not-equal-me/runtime";
import { SONGS } from "../src/data/songs";
import {
  commitBoardTransaction,
  applyBoardHistoryTransaction,
} from "../src/utils/boardTransaction";
import { createBoardHistoryState } from "../src/utils/boardHistory";

const now = "2026-09-09T00:00:00.000Z";
const guide: GuideDocument = {
  version: 1,
  id: "local-guide",
  projectId: "equal-love",
  title: "Three songs",
  songs: [
    { songId: "song-a", note: "Public reason" },
    { songId: "song-b", videoCue: { videoId: "abcdefghijk", seconds: 61 } },
    { songId: "song-c" },
  ],
  featuredSongId: "song-b",
  createdAt: now,
  updatedAt: now,
};
function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  let writes = 0;
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes++;
      values.set(key, value);
    },
    removeItem: (key: string) => {
      writes++;
      values.delete(key);
    },
    get writes() {
      return writes;
    },
  };
}
test("share whitelist excludes local identity, dates and private bookmark note", () => {
  const fragment = encodeGuideFragment({
    ...guide,
    privateNote: "NEVER_PUBLIC",
  } as GuidePublic)!;
  const decodedText = decodeURIComponent(fragment);
  for (const secret of [
    "privateNote",
    "NEVER_PUBLIC",
    "createdAt",
    "local-guide",
    "updatedAt",
    "revision",
  ])
    assert.equal(decodedText.includes(secret), false);
  const read = decodeGuideFragment(fragment, "equal-love")!;
  assert.equal(read.featuredSongId, "song-b");
  assert.equal(read.songs[1].videoCue?.seconds, 61);
});
test("public protocol rejects unknown nested fields, wrong group, oversized and malformed input", () => {
  const fragment = encodeGuideFragment(guide)!;
  assert.equal(decodeGuideFragment(fragment, "not-equal-me"), null);
  assert.equal(decodeGuideFragment("#guide=%", "equal-love"), null);
  assert.equal(
    decodeGuideFragment(`#guide=${"a".repeat(8000)}`, "equal-love"),
    null,
  );
  const value = decodeGuideFragment(fragment, "equal-love")!;
  assert.equal(parseGuidePublic({ ...value, privateNote: "secret" }), null);
  assert.equal(
    parseGuidePublic({
      ...value,
      songs: [
        { ...value.songs[0], privateNote: "secret" },
        ...value.songs.slice(1),
      ],
    }),
    null,
  );
  assert.equal(
    parseGuidePublic({
      ...value,
      songs: [
        {
          ...value.songs[0],
          videoCue: {
            videoId: "abcdefghijk",
            seconds: 0,
            url: "https://evil.example",
          },
        },
        ...value.songs.slice(1),
      ],
    }),
    null,
  );
});
test("guide cardinality, uniqueness, featured membership, notes and times are bounded", () => {
  assert.ok(parseGuideDocument(guide));
  assert.equal(
    parseGuideDocument({ ...guide, updatedAt: "2020-01-01T00:00:00.000Z" }),
    null,
  );
  assert.equal(
    parseGuideDocument({ ...guide, songs: guide.songs.slice(0, 2) }),
    null,
  );
  assert.equal(
    parseGuideDocument({
      ...guide,
      songs: [guide.songs[0], guide.songs[0], guide.songs[2]],
    }),
    null,
  );
  assert.equal(parseGuideDocument({ ...guide, featuredSongId: "other" }), null);
  assert.equal(
    parseGuideDocument({
      ...guide,
      songs: [...guide.songs, { songId: "d" }].map((song) => ({
        ...song,
        note: "note",
      })),
    }),
    null,
  );
  assert.equal(parseGuideDocument({ ...guide, title: "x".repeat(81) }), null);
});
test("bookmarks preserve an old video identity but cannot jump into its replacement", () => {
  const bookmark = parseSongBookmark({
    id: "moment",
    projectId: "equal-love",
    songId: "song-b",
    videoId: "abcdefghijk",
    seconds: 61,
    privateNote: "private",
    createdAt: now,
    updatedAt: now,
  })!;
  assert.ok(bookmark);
  assert.equal(
    currentVideoCueUrl(
      bookmark.songId,
      bookmark,
      "https://www.youtube.com/watch?v=zzzzzzzzzzz",
    ),
    null,
  );
  assert.equal(
    currentVideoCueUrl(
      bookmark.songId,
      bookmark,
      "https://evil.example/watch?v=abcdefghijk",
    ),
    null,
  );
  assert.equal(
    currentVideoCueUrl(
      bookmark.songId,
      bookmark,
      "https://www.youtube.com/watch?v=abcdefghijk",
    ),
    "https://www.youtube.com/watch?v=abcdefghijk&t=61s",
  );
  for (const seconds of [-1, 1.5, Infinity, 86401])
    assert.equal(parseSongBookmark({ ...bookmark, seconds }), null);
});
test("v1 library passive reads do not migrate; explicit expression save upgrades once", () => {
  const raw = JSON.stringify({ schemaVersion: 1, snapshots: [] });
  const store = storage({ library: raw });
  const loaded = loadBoardLibrary(store, "library", "equal-love");
  assert.equal(loaded.raw, raw);
  assert.equal(store.writes, 0);
  assert.deepEqual(loaded.document.guides, []);
  const result = mutateStoredExpressions(
    store,
    "library",
    "equal-love",
    loaded.raw,
    (document) => ({ ...document, guides: [guide] }),
  );
  assert.equal(result.ok, true);
  assert.equal(store.writes, 1);
  assert.equal(JSON.parse(store.getItem("library")!).schemaVersion, 2);
});
test("snapshot add, rename and delete preserve expressions", () => {
  const doc = { ...createEmptyBoardLibrary(), guides: [guide] };
  const store = storage({ library: JSON.stringify(doc) });
  assert.equal(
    mutateStoredBoardLibrary(store, "library", "equal-love", (value) =>
      addBoardSnapshot(value, {
        id: "board",
        name: "Original",
        now,
        scope: {
          projectId: "equal-love",
          experienceId: "standard",
          contextId: null,
        },
        picks: { "1": "song-a" },
      }),
    ).ok,
    true,
  );
  assert.equal(
    mutateStoredBoardLibrary(store, "library", "equal-love", (value) =>
      renameBoardSnapshot(value, { snapshotId: "board", name: "Changed", now }),
    ).ok,
    true,
  );
  assert.equal(
    mutateStoredBoardLibrary(store, "library", "equal-love", (value) =>
      deleteBoardSnapshot(value, "board"),
    ).ok,
    true,
  );
  assert.deepEqual(loadBoardLibrary(store, "library").document.guides, [guide]);
});
test("stale editor cannot overwrite a newer library", () => {
  const store = storage();
  const first = loadBoardLibrary(store, "library");
  assert.equal(
    mutateStoredExpressions(
      store,
      "library",
      "equal-love",
      first.raw,
      (doc) => ({ ...doc, guides: [guide] }),
    ).ok,
    true,
  );
  const current = store.getItem("library");
  assert.deepEqual(
    mutateStoredExpressions(
      store,
      "library",
      "equal-love",
      first.raw,
      (doc) => ({ ...doc, guides: [] }),
    ),
    { ok: false, error: "conflict" },
  );
  assert.equal(store.getItem("library"), current);
});
test("future or corrupt library remains untouched by expression writes", () => {
  for (const raw of [
    "broken",
    JSON.stringify({ schemaVersion: 99, secret: "keep" }),
  ]) {
    const store = storage({ library: raw });
    assert.equal(
      mutateStoredExpressions(store, "library", "equal-love", raw, (doc) => ({
        ...doc,
        guides: [guide],
      })).ok,
      false,
    );
    assert.equal(store.getItem("library"), raw);
    assert.equal(store.writes, 0);
  }
});
test("insertion tie preserves incumbent priority and lower original relative order", () => {
  const original = Array.from({ length: 10 }, (_, i) => `song-${i}`);
  assert.equal(deriveLocalInsertion(original, "new", ["tie"])?.changed, false);
  const plan = deriveLocalInsertion(original, "new", [
    "candidate",
    "candidate",
    "tie",
  ])!;
  assert.deepEqual(plan.next, [...original.slice(0, 8), "new", original[8]]);
  assert.deepEqual(
    deriveLocalInsertion(original, "new", Array(10).fill("candidate"))?.next,
    ["new", ...original.slice(0, 9)],
  );
  assert.equal(deriveLocalInsertion(original, original[0], []), null);
  assert.equal(
    deriveLocalInsertion(original, "new", ["tie", "candidate"]),
    null,
  );
});
test("insertion application is one existing transaction with undo and stale-board protection", () => {
  const slotIds = Array.from({ length: 10 }, (_, i) => `slot-${i}`);
  const ids = slotIds.map((_, i) => `song-${i}`);
  const before = insertionPicks(slotIds, ids);
  const next = insertionPicks(
    slotIds,
    deriveLocalInsertion(ids, "new", ["candidate", "existing"])!.next!,
  );
  const store = storage({
    board: JSON.stringify({ schemaVersion: 2, picks: before }),
  });
  const target = {
    storage: store,
    versionedKey: "board",
    legacyKey: "legacy",
    sanitize: (picks: Record<string, string>) => picks,
  };
  const result = commitBoardTransaction({
    target,
    expectedPicks: before,
    history: createBoardHistoryState(before),
    mutation: { kind: "assistant", nextPicks: next },
  });
  assert.equal(result.status, "committed");
  if (result.status !== "committed") throw new Error("Not committed");
  assert.equal(result.history.past.length, 1);
  assert.deepEqual(result.history.past[0], before);
  const undo = applyBoardHistoryTransaction({
    target,
    expectedPicks: next,
    history: result.history,
    action: { type: "undo" },
  });
  assert.equal(undo.status, "committed");
  assert.deepEqual(JSON.parse(store.getItem("board")!).picks, before);
  store.setItem(
    "board",
    JSON.stringify({
      schemaVersion: 2,
      picks: { ...before, "slot-0": "elsewhere" },
    }),
  );
  assert.equal(
    commitBoardTransaction({
      target,
      expectedPicks: before,
      history: createBoardHistoryState(before),
      mutation: { kind: "assistant", nextPicks: next },
    }).status,
    "conflict",
  );
});
test("creator next steps use confirmed same-role identities, remain in-group and never fill beyond three", () => {
  let found = 0;
  for (const song of SONGS) {
    const steps = creatorNextSteps(song, SONGS);
    assert.ok(steps.length <= 3);
    assert.equal(new Set(steps.map((step) => step.song.id)).size, steps.length);
    for (const step of steps) {
      found++;
      assert.notEqual(step.song.id, song.id);
      assert.ok(SONGS.some((item) => item.id === step.song.id));
      assert.ok(step.frequency <= SONGS.length * 0.4);
    }
  }
  assert.ok(found > 0);
});

test("each project has two or three deterministic examples derived from confirmed credits", () => {
  for (const songs of [SONGS, joy.songs, notMe.songs]) {
    const examples = creatorGuideExamples(songs);
    assert.ok(examples.length >= 2 && examples.length <= 3);
    for (const example of examples) {
      const ids = example.songs.slice(0, 5);
      assert.ok(ids.length >= 3 && ids.length <= 5);
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(ids.every((id) => songs.some((song) => song.id === id)));
    }
  }
});
