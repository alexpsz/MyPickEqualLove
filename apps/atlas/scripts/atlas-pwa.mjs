import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const PWA_FILES = [
  "atlas.webmanifest",
  "atlas-sw.js",
  "atlas-icon.svg",
  "atlas-offline.html",
];
export const CORE_ROUTES = [
  "",
  "events",
  "journey",
  "local-event",
  "memory",
  "recap",
  "import-live",
  "expectations",
  "chapters",
  "stage-archive",
];
export const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#182e35"/><path d="M112 392 224 120h64l112 272h-72l-22-60H206l-22 60zm114-120h60l-30-88z" fill="#b8e5da"/></svg>';
export const MANIFEST = {
  id: "/",
  name: "Atlas — My Journey",
  short_name: "Atlas",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#182e35",
  theme_color: "#182e35",
  icons: [
    {
      src: "/atlas-icon.svg",
      sizes: "any",
      type: "image/svg+xml",
      purpose: "any",
    },
  ],
};
export const OFFLINE =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex,nofollow"><title>Atlas · Offline</title><body><main><h1>Atlas · Offline</h1><p>This page has not been saved offline. Reconnect to open it. Only visited event details are available offline.</p><p>此页面尚未离线保存，请联网后打开。只有已访问的活动详情可离线使用。</p><p>このページは未保存です。オンラインで開いてください。</p><p>저장되지 않은 페이지입니다. 인터넷에 연결해 주세요.</p><a href="/journey/">Journey</a> · <a href="/memory/">Memory</a> · <a href="/">Home</a></main></body></html>';

function files(root, prefix = "") {
  return readdirSync(path.join(root, prefix), { withFileTypes: true }).flatMap(
    (entry) => {
      const name = path.posix.join(prefix, entry.name);
      return entry.isDirectory() ? files(root, name) : [name];
    },
  );
}

export function renderWorker(out) {
  const allFiles = files(out);
  const details = allFiles
    .filter((file) =>
      /^events\/[^/]+\/[^/]+(?:\/[^/]+)?\/index\.html$/.test(file),
    )
    .map((file) => `/${file.slice(0, -10)}`)
    .sort();
  const entries = allFiles
    .filter(
      (file) =>
        file.startsWith("_next/static/") ||
        CORE_ROUTES.some(
          (route) =>
            file === (route ? `${route}/index.html` : "index.html") ||
            (file.startsWith(route ? `${route}/` : "") &&
              !file.slice(route ? route.length + 1 : 0).includes("/") &&
              file.endsWith(".txt")),
        ) ||
        ["atlas.webmanifest", "atlas-icon.svg", "atlas-offline.html"].includes(
          file,
        ),
    )
    .sort();
  const version = createHash("sha256");
  // Bump the namespace when cache-key semantics change, even for identical assets.
  version.update("atlas-url-keys-v2").update(JSON.stringify(details));
  for (const file of entries)
    version.update(file).update(readFileSync(path.join(out, file)));
  const urls = entries.map((file) =>
    (file.endsWith("index.html") ? `/${file.slice(0, -10)}` : `/${file}`)
      .split("/")
      .map(encodeURIComponent)
      .join("/"),
  );
  return `// Generated Atlas static offline worker.
const PREFIX = "atlas-offline-";
const VERSION = ${JSON.stringify(version.digest("hex").slice(0, 20))};
const CORE = PREFIX + VERSION + "-core";
const VISITED = PREFIX + VERSION + "-visited";
const URLS = ${JSON.stringify(urls)};
const DETAILS = new Set(${JSON.stringify(details)});
self.addEventListener("install", event => event.waitUntil(caches.open(CORE).then(cache => cache.addAll(URLS))));
self.addEventListener("message", event => { if (event.data === "ATLAS_UPDATE") self.skipWaiting(); });
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CORE && name !== VISITED) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  // Revision checks must reach the real network, including when offline.
  if (request.method !== "GET" || request.cache === "no-store" || request.cache === "reload" || url.origin !== self.location.origin) return;
  // Canonicalize each segment without turning an encoded slash into a separator.
  // Chrome requests dynamic chunk brackets as %5B/%5D, unlike filesystem names.
  let key;
  try { key = url.pathname.split("/").map(segment => encodeURIComponent(decodeURIComponent(segment))).join("/"); }
  catch { return; }
  const core = URLS.includes(key);
  const detail = DETAILS.has(key);
  if (!core && !detail && request.mode !== "navigate") return;
  event.respondWith((async () => {
    if (core) { const hit = await (await caches.open(CORE)).match(key); if (hit) return hit; }
    try {
      const response = await fetch(request);
      if (detail && response.ok && !response.redirected && response.type === "basic" && response.headers.get("content-type")?.includes("text/html")) {
        const cache = await caches.open(VISITED);
        await cache.put(key, response.clone());
        const keys = await cache.keys();
        for (const old of keys.slice(0, Math.max(0, keys.length - 60))) await cache.delete(old);
      }
      return response;
    } catch (error) {
      if (detail) { const hit = await (await caches.open(VISITED)).match(key); if (hit) return hit; }
      if (request.mode === "navigate") return (await caches.open(CORE)).match("/atlas-offline.html");
      throw error;
    }
  })());
});
`;
}

export function generatePwa(out) {
  writeFileSync(path.join(out, "atlas.webmanifest"), JSON.stringify(MANIFEST));
  writeFileSync(path.join(out, "atlas-icon.svg"), ICON);
  writeFileSync(path.join(out, "atlas-offline.html"), OFFLINE);
  writeFileSync(path.join(out, "atlas-sw.js"), renderWorker(out));
}
