import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import { CORE_ROUTES, generatePwa, renderWorker } from "./atlas-pwa.mjs";

function harness() {
  const root = mkdtempSync(path.join(tmpdir(), "atlas-pwa-"));
  for (const route of CORE_ROUTES) {
    mkdirSync(path.join(root, route), { recursive: true });
    writeFileSync(path.join(root, route, "index.html"), `<h1>${route}</h1>`);
  }
  mkdirSync(path.join(root, "events/g/show"), { recursive: true });
  writeFileSync(path.join(root, "events/g/show/index.html"), "detail");
  mkdirSync(
    path.join(root, "_next/static/chunks/app/events/[siteId]/[eventLocalId]"),
    { recursive: true },
  );
  writeFileSync(
    path.join(
      root,
      "_next/static/chunks/app/events/[siteId]/[eventLocalId]/page.js",
    ),
    "dynamic route chunk",
  );
  generatePwa(root);
  const source = renderWorker(root);
  const handlers = {};
  const stores = new Map();
  const caches = {
    async keys() {
      return [...stores.keys()];
    },
    async delete(key) {
      return stores.delete(key);
    },
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async addAll(urls) {
          for (const url of urls) store.set(url, new Response(url));
        },
        async match(key) {
          return store.get(key)?.clone();
        },
        async put(key, value) {
          store.set(key, value);
        },
        async keys() {
          return [...store.keys()];
        },
        async delete(key) {
          return store.delete(key);
        },
      };
    },
  };
  let offline = false;
  vm.runInNewContext(source, {
    self: {
      location: { origin: "https://atlas.test" },
      clients: { claim() {} },
      addEventListener(name, callback) {
        handlers[name] = callback;
      },
      skipWaiting() {},
    },
    caches,
    URL,
    async fetch() {
      if (offline) throw new Error("offline");
      return {
        ok: true,
        redirected: false,
        type: "basic",
        headers: new Headers({ "content-type": "text/html" }),
        clone() {
          return new Response("visited");
        },
      };
    },
  });
  return {
    root,
    source,
    caches,
    stores,
    offline() {
      offline = true;
    },
    async event(name) {
      let promise;
      handlers[name]({
        waitUntil(p) {
          promise = p;
        },
      });
      await promise;
    },
    request(pathname, overrides = {}) {
      let promise;
      handlers.fetch({
        request: {
          url: `https://atlas.test${pathname}`,
          method: "GET",
          cache: "default",
          mode: "navigate",
          ...overrides,
        },
        respondWith(p) {
          promise = p;
        },
      });
      return promise;
    },
    close() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test("precache contains core pages, never the event history", async () => {
  const h = harness();
  try {
    await h.event("install");
    const keys = [...h.stores.values()][0];
    for (const route of CORE_ROUTES)
      assert.ok(keys.has(route ? `/${route}/` : "/"));
    assert.ok(!keys.has("/events/g/show/"));
  } finally {
    h.close();
  }
});
test("raw and percent-encoded dynamic chunks resolve to the same offline cache entry", async () => {
  const h = harness();
  try {
    await h.event("install");
    h.offline();
    const raw =
      "/_next/static/chunks/app/events/[siteId]/[eventLocalId]/page.js";
    const encoded = raw.replaceAll("[", "%5B").replaceAll("]", "%5D");
    for (const url of [
      raw,
      encoded,
      encoded.replaceAll("%5B", "%5b").replaceAll("%5D", "%5d"),
      encoded + "?v=test",
    ]) {
      assert.equal(
        await (await h.request(url, { mode: "cors" })).text(),
        encoded,
      );
    }
    assert.equal(
      h.request(encoded, { cache: "no-store", mode: "cors" }),
      undefined,
    );
    assert.equal(
      h.request(encoded.replace("/app/events/", "/app%2Fevents/"), {
        mode: "cors",
      }),
      undefined,
    );
    assert.equal(
      h.request(encoded.replace("%5B", "%broken"), { mode: "cors" }),
      undefined,
    );
  } finally {
    h.close();
  }
});

test("no-store revision checks and cross-origin requests are not intercepted", async () => {
  const h = harness();
  try {
    await h.event("install");
    h.offline();
    assert.equal(h.request("/import-live/", { cache: "no-store" }), undefined);
    assert.equal(
      h.request("/", { url: "https://private.test/media" }),
      undefined,
    );
    assert.equal(h.request("/", { method: "POST" }), undefined);
  } finally {
    h.close();
  }
});
test("visited detail survives offline; unvisited receives explicit fallback", async () => {
  const h = harness();
  try {
    await h.event("install");
    await h.request("/events/g/show/");
    h.offline();
    assert.equal(await (await h.request("/events/g/show/")).text(), "visited");
    assert.equal(
      await (await h.request("/events/g/unvisited/")).text(),
      "/atlas-offline.html",
    );
  } finally {
    h.close();
  }
});
test("activation removes only old Atlas caches; changed content changes revision", async () => {
  const h = harness();
  try {
    await h.caches.open("atlas-offline-old-core");
    await h.caches.open("mypick-existing");
    await h.event("install");
    await h.event("activate");
    assert.ok(!h.stores.has("atlas-offline-old-core"));
    assert.ok(h.stores.has("mypick-existing"));
    writeFileSync(path.join(h.root, "index.html"), "new build");
    assert.notEqual(renderWorker(h.root), h.source);
  } finally {
    h.close();
  }
});
