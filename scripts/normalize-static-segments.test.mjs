import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { normalizeStaticSegments } from "./normalize-static-segments.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "mypick-static-segments-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("standard static requests find identical fixed and dynamic route payloads", async (t) => {
  const root = await fixture(t);
  const inputs = [
    ["events/__next.events/__PAGE__.txt", "events/__next.events.__PAGE__.txt"],
    [
      "events/equal-love/event/__next.events/$d$siteId/$d$eventLocalId/__PAGE__.txt",
      "events/equal-love/event/__next.events.$d$siteId.$d$eventLocalId.__PAGE__.txt",
    ],
  ];
  for (const [source] of inputs) {
    const parts = source.split("/");
    await mkdir(join(root, ...parts.slice(0, -1)), { recursive: true });
    await writeFile(join(root, ...parts), `RSC payload for ${source}`);
  }
  await writeFile(join(root, "__next._tree.txt"), "existing flat payload");
  assert.equal(await normalizeStaticSegments(root), 2);
  for (const [source, destination] of inputs) {
    assert.deepEqual(
      await readFile(join(root, ...destination.split("/"))),
      await readFile(join(root, ...source.split("/"))),
    );
  }
  assert.equal(await normalizeStaticSegments(root), 0);
  assert.equal(
    await readFile(join(root, "__next._tree.txt"), "utf8"),
    "existing flat payload",
  );
});

test("a conflicting flat payload fails without overwriting either version", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, "__next.events"));
  await writeFile(join(root, "__next.events", "__PAGE__.txt"), "nested");
  await writeFile(join(root, "__next.events.__PAGE__.txt"), "flat");
  await assert.rejects(
    normalizeStaticSegments(root),
    /Conflicting static segment/,
  );
  assert.equal(
    await readFile(join(root, "__next.events.__PAGE__.txt"), "utf8"),
    "flat",
  );
});
