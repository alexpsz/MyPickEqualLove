import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import {
  parseArgs,
  parseDetail,
  parseNews,
  parseSchedule,
  requestHtml,
  runCrawler,
} from "./official-live-crawler.mjs";

const SCRIPT = fileURLToPath(
  new URL("./official-live-crawler.mjs", import.meta.url),
);
const FIXED_TIME = new Date("2026-10-03T00:00:00.000Z");
const detailUrl = "https://equal-love.jp/schedule/detail/123";
const detailName = "details/equal-love.jp_schedule_detail_123.json";
const detailHtml =
  '<html><div class="infoDetail"><div><p>会場：東京 &amp; &#x97F3;楽</p><p>開催日：10月3日</p></div></div></html>';
const response = (html, status = 200, headers = {}) =>
  new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
const opts = (mode, output, args = []) =>
  parseArgs(
    [
      mode,
      "--output-dir",
      output,
      "--delay-ms",
      "0",
      "--attempts",
      "1",
      ...args,
    ],
    FIXED_TIME,
  );

async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "atlas-crawler-"));
  t.after(async () => {
    const checked = path.resolve(root);
    assert.equal(path.dirname(checked), path.resolve(os.tmpdir()));
    assert.match(path.basename(checked), /^atlas-crawler-/);
    await fs.rm(checked, { recursive: true, force: true });
  });
  return root;
}
function schedule(days = 31) {
  return (
    '<html><ul class="calendarHeader"><li><span class="year">2026</span><span class="month">10</span></li></ul><ul class="infoList">' +
    Array.from(
      { length: days },
      (_, n) =>
        `<li class="schedule_entry_box clearfix"><p class="date"><span class="md">${n + 1}</span><span class="year">Thu</span></p><div class="entry_box text">${n === 2 ? '<a href="/schedule/detail/123"><span>ライブ/イベント</span><p class="tit">ライブ &amp; &#x97F3;楽</p></a><a href="/schedule/detail/124"><span>メディア</span><p class="tit">テレビ</p></a>' : ""}</div></li>`,
    ).join("") +
    "</ul></html>"
  );
}
function news(id, next = null, joy = false) {
  return `<html><ul class="${joy ? "list--information" : "infoList"}">${id ? `<li><a class="clearfix" href="/news/detail/${id}"><div><p class="date">2026.10.01</p><p class="tit">公演 ${id}</p></div></a></li>` : ""}</ul>${next ? `<div id="next"><a href="${joy ? "/news/list/1/6/" : "/news/list/6"}?page=${next}"></a></div>` : ""}</html>`;
}

test("CLI defaults follow the requested current year and reject wrong-mode or unsafe options", () => {
  assert.equal(
    parseArgs(["schedule"], new Date("2027-01-01T00:00:00Z")).toYear,
    2027,
  );
  assert.throws(() =>
    parseArgs(["schedule", "--to-year", "2026", "--from-year", "2027"]),
  );
  assert.throws(() => parseArgs(["news", "--month", "10"]));
  assert.throws(() =>
    parseArgs([
      "details",
      "--url",
      "https://equal-love.jp.evil.test/news/detail/1",
    ]),
  );
  assert.throws(() =>
    parseArgs(["details", "--url", detailUrl, "--site", "not-equal-me"]),
  );
  assert.throws(() => parseArgs(["news", "--max-pages", "0"]));
});

test("schedule preserves legacy rows, sparse dates and music filtering without losing unparsed links", () => {
  const parsed = parseSchedule(schedule(), "equal-love", 2026, 10);
  assert.deepEqual(parsed, [
    {
      siteId: "equal-love",
      date: "2026-10-03",
      title: "ライブ & 音楽",
      sourceUrl: detailUrl,
      indexUrl: "https://equal-love.jp/schedule/list/2026/10/",
    },
  ]);
  assert.equal(parseSchedule(schedule(18), "equal-love", 2026, 10).length, 1);
  const joy = schedule(18)
    .replace(
      '<ul class="calendarHeader">',
      '<div class="schedule inview"><ul class="calendar">',
    )
    .replace("</html>", "</div></html>");
  assert.equal(parseSchedule(joy, "nearly-equal-joy", 2026, 10).length, 1);
  assert.throws(
    () =>
      parseSchedule(
        joy.replace(
          '<span class="year">2026</span>',
          '<span class="year">2025</span>',
        ),
        "nearly-equal-joy",
        2026,
        10,
      ),
    /year\/month/,
  );
  assert.throws(
    () =>
      parseSchedule(
        schedule().replace(
          "</html>",
          '<a href="/schedule/detail/999">lost row</a></html>',
        ),
        "equal-love",
        2026,
        10,
      ),
    /outside recognized/,
  );
  assert.throws(
    () =>
      parseSchedule(
        schedule().replace(
          '<span class="md">2</span>',
          '<span class="md">1</span>',
        ),
        "equal-love",
        2026,
        10,
      ),
    /duplicate/,
  );
  assert.throws(
    () =>
      parseSchedule(
        schedule().replace('class="tit"', 'class="changed"'),
        "equal-love",
        2026,
        10,
      ),
    /title missing/,
  );
  assert.throws(
    () => parseSchedule("<html>maintenance</html>", "equal-love", 2026, 10),
    /year\/month/,
  );
  const empty =
    '<html><section class="scheduleList"><ul class="calendarHeader"><li><span class="year">2017</span><span class="month">1</span></li></ul><p>現在のスケジュールはありません</p></section></html>';
  assert.deepEqual(parseSchedule(empty, "equal-love", 2017, 1), []);
  assert.throws(
    () => parseSchedule(empty, "equal-love", 2017, 2),
    /year\/month/,
  );
  assert.throws(
    () =>
      parseSchedule(
        schedule().replace(
          '<span class="year">2026</span>',
          '<span class="year">2025</span>',
        ),
        "equal-love",
        2026,
        10,
      ),
    /year\/month/,
  );
  assert.throws(
    () =>
      parseSchedule(schedule().replace("</html>", ""), "equal-love", 2026, 10),
    /incomplete/,
  );
});

test("NEWS recognizes three-site list structures, empty next anchors and bounded terminal states", () => {
  assert.equal(parseNews(news(1, 2), "equal-love", 1).hasNext, true);
  assert.equal(
    parseNews(news(1, 2, true), "nearly-equal-joy", 1).hasNext,
    true,
  );
  assert.equal(parseNews(news(2), "equal-love", 2).termination, "last-page");
  assert.equal(
    parseNews(news(null), "equal-love", 3).termination,
    "empty-page-after-list",
  );
  assert.throws(
    () => parseNews(news(null), "equal-love", 1),
    /empty-list state/,
  );
  assert.throws(() => parseNews(news(null, 4), "equal-love", 3), /still links/);
  assert.throws(
    () =>
      parseNews(
        news(1).replace('class="tit"', 'class="changed"'),
        "equal-love",
        1,
      ),
    /title missing/,
  );
  assert.throws(() =>
    parseNews(
      '<html><ul class="infoList"><li>unrecognized layout</li></ul></html>',
      "equal-love",
      2,
    ),
  );
  assert.throws(
    () => parseNews("<html>login</html>", "equal-love", 2),
    /container missing/,
  );
  assert.throws(
    () => parseNews(news(1).replace("</html>", ""), "equal-love", 1),
    /incomplete/,
  );
});

test("detail extraction retains nested content and refuses whole-page fallback", () => {
  assert.equal(parseDetail(detailHtml), "会場：東京 & 音楽\n開催日：10月3日");
  assert.equal(
    parseDetail(
      '<div class="block--detail"><p>公式本文</p><script>ignore()</script></div>',
    ),
    "公式本文",
  );
  assert.throws(
    () => parseDetail("<html><div id='container'>access denied</div></html>"),
    /block missing/,
  );
});

test("403 never retries; retryable HTTP errors and timeouts carry explicit failed receipts", async () => {
  const options = { attempts: 3, timeoutMs: 20 };
  const requests = [];
  let calls = 0;
  await assert.rejects(
    requestHtml(detailUrl, options, requests, async () => {
      calls++;
      return response("forbidden", 403);
    }),
    (e) => e.code === "forbidden" && e.status === 403,
  );
  assert.equal(calls, 1);
  assert.equal(requests[0].outcome, "forbidden");
  const retried = [];
  calls = 0;
  assert.equal(
    await requestHtml(detailUrl, options, retried, async () =>
      response(++calls === 1 ? "temporary" : "ok", calls === 1 ? 503 : 200),
    ),
    "ok",
  );
  assert.equal(calls, 2);
  const timed = [];
  await assert.rejects(
    requestHtml(
      detailUrl,
      { ...options, attempts: 1 },
      timed,
      async (_url, { signal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("timed out", "AbortError")),
            { once: true },
          ),
        ),
    ),
    (e) => e.code === "timeout",
  );
  assert.equal(timed[0].outcome, "timeout");
});

test("canonical slash redirects work but redirects cannot change source identity", async () => {
  let calls = 0;
  const url = "https://not-equal-me.jp/news/list/1/6?page=1";
  assert.equal(
    await requestHtml(url, { attempts: 1, timeoutMs: 100 }, [], async () =>
      ++calls === 1
        ? response("", 301, {
            location: "https://not-equal-me.jp/news/list/1/6/?page=1",
          })
        : response("ok"),
    ),
    "ok",
  );
  await assert.rejects(
    requestHtml(detailUrl, { attempts: 1, timeoutMs: 100 }, [], async () =>
      response("", 302, { location: "https://equal-love.jp/login" }),
    ),
    (e) => e.code === "redirect-error",
  );
});

test("a failed site leaves all previous schedule collections unchanged and writes an incomplete manifest", async (t) => {
  const output = await temporary(t);
  const old = '[{"previous":"verified collection"}]\n';
  await fs.writeFile(path.join(output, "equal-love-schedule.json"), old);
  const result = await runCrawler(
    opts("schedule", output, [
      "--from-year",
      "2026",
      "--to-year",
      "2026",
      "--month",
      "10",
    ]),
    {
      fetchImpl: async (url) =>
        new URL(url).hostname === "not-equal-me.jp"
          ? response("forbidden", 403)
          : response(schedule()),
    },
  );
  assert.equal(result.complete, false);
  assert.equal(result.failures[0].code, "forbidden");
  assert.deepEqual(result.publishedFiles, []);
  assert.equal(
    await fs.readFile(path.join(output, "equal-love-schedule.json"), "utf8"),
    old,
  );
  const manifest = JSON.parse(
    await fs.readFile(
      path.join(output, "official-live-crawler-schedule.manifest.json"),
      "utf8",
    ),
  );
  assert.equal(manifest.outcome, "incomplete");
  assert.equal(manifest.requests.length, 3);
  assert.equal(
    (await fs.readdir(output)).some(
      (name) => name.endsWith(".tmp") || name.endsWith(".lock"),
    ),
    false,
  );
});

test("a successful bounded schedule produces an array, including one-row collections", async (t) => {
  const output = await temporary(t);
  const result = await runCrawler(
    opts("schedule", output, [
      "--site",
      "equal-love",
      "--from-year",
      "2026",
      "--to-year",
      "2026",
      "--month",
      "10",
    ]),
    { fetchImpl: async () => response(schedule()) },
  );
  assert.equal(result.complete, true);
  const saved = JSON.parse(
    await fs.readFile(path.join(output, "equal-love-schedule.json"), "utf8"),
  );
  assert.equal(Array.isArray(saved), true);
  assert.equal(saved.length, 1);
  assert.equal(result.results[0].termination, "requested-date-range");
});

test("NEWS page caps and repeated pages fail without publishing partial rows; recognized termination succeeds", async (t) => {
  const output = await temporary(t);
  let result = await runCrawler(
    opts("news", output, ["--site", "equal-love", "--max-pages", "1"]),
    { fetchImpl: async () => response(news(1, 2)) },
  );
  assert.equal(result.failures[0].code, "page-limit");
  await assert.rejects(fs.access(path.join(output, "equal-love-news.json")));
  result = await runCrawler(
    opts("news", output, ["--site", "equal-love", "--max-pages", "3"]),
    { fetchImpl: async () => response(news(1, 3)) },
  );
  assert.equal(result.failures[0].code, "repeated-page");
  result = await runCrawler(opts("news", output, ["--site", "equal-love"]), {
    fetchImpl: async (url) => {
      const page = Number(new URL(url).searchParams.get("page"));
      return response(page < 3 ? news(page, page + 1) : news(null));
    },
  });
  assert.equal(result.complete, true);
  assert.equal(result.results[0].rows, 2);
  assert.equal(result.results[0].termination, "empty-page-after-list");
});

test("detail freshness uses timestamp and hash; expiry, legacy files and refresh require network", async (t) => {
  const output = await temporary(t);
  const options = opts("details", output, ["--url", detailUrl]);
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return response(detailHtml);
  };
  const now = () => FIXED_TIME;
  let result = await runCrawler(options, { fetchImpl, now });
  assert.equal(result.complete, true);
  assert.equal(calls, 1);
  result = await runCrawler(options, { fetchImpl, now });
  assert.equal(result.results[0].status, "fresh-cache");
  assert.equal(calls, 1);
  result = await runCrawler(options, {
    fetchImpl,
    now: () => new Date(FIXED_TIME.getTime() + 169 * 3600000),
  });
  assert.equal(calls, 2);
  assert.equal(result.results[0].status, "fetched");
  await fs.writeFile(
    path.join(output, detailName),
    JSON.stringify({ sourceUrl: detailUrl, text: "legacy" }),
  );
  await runCrawler(options, { fetchImpl, now });
  assert.equal(calls, 3);
  const before = await fs.readFile(path.join(output, detailName), "utf8");
  result = await runCrawler(
    { ...options, refresh: true },
    { fetchImpl: async () => response("forbidden", 403), now },
  );
  assert.equal(result.complete, false);
  assert.equal(
    await fs.readFile(path.join(output, detailName), "utf8"),
    before,
  );
});

test("a failed detail batch does not replace successful old detail files", async (t) => {
  const output = await temporary(t);
  await fs.mkdir(path.join(output, "details"));
  await fs.writeFile(path.join(output, detailName), '{"text":"old detail"}');
  await fs.writeFile(
    path.join(output, "equal-love-schedule.json"),
    JSON.stringify([
      { sourceUrl: detailUrl },
      { sourceUrl: "https://equal-love.jp/schedule/detail/999" },
    ]),
  );
  const result = await runCrawler(
    opts("details", output, [
      "--input-dir",
      output,
      "--site",
      "equal-love",
      "--schedule-only",
    ]),
    {
      fetchImpl: async (url) =>
        response(detailHtml, url.endsWith("999") ? 403 : 200),
    },
  );
  assert.equal(result.complete, false);
  assert.equal(
    await fs.readFile(path.join(output, detailName), "utf8"),
    '{"text":"old detail"}',
  );
  assert.deepEqual(result.publishedFiles, []);
});

test("invalid inputs and linked output directories fail without fetching or modifying source data", async (t) => {
  const output = await temporary(t);
  await fs.writeFile(
    path.join(output, "equal-love-schedule.json"),
    JSON.stringify([{ sourceUrl: "http://localhost/private" }]),
  );
  const result = await runCrawler(
    opts("details", output, [
      "--input-dir",
      output,
      "--site",
      "equal-love",
      "--schedule-only",
    ]),
    {
      fetchImpl: () => {
        throw new Error("should not fetch");
      },
    },
  );
  assert.equal(result.complete, false);
  assert.equal(result.failures[0].code, "invalid-source-url");
  assert.deepEqual(result.requests, []);
  const link = path.join(output, "link");
  await fs.symlink(
    output,
    link,
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(runCrawler(opts("news", link)), /Link refused/);
  await assert.rejects(
    runCrawler(opts("news", path.resolve(path.dirname(SCRIPT), "../../src"))),
    /Repository output/,
  );
});

test("CLI exits nonzero on HTTP403 and leaves a machine-readable failure manifest", async (t) => {
  const output = await temporary(t);
  const preload = path.join(output, "fixture-fetch.mjs");
  await fs.writeFile(
    preload,
    'globalThis.fetch = async () => new Response("forbidden", {status:403, headers:{"content-type":"text/html"}});\n',
  );
  const child = spawn(
    process.execPath,
    [
      "--import",
      pathToFileURL(preload).href,
      SCRIPT,
      "news",
      "--site",
      "equal-love",
      "--output-dir",
      output,
      "--delay-ms",
      "0",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stdout = "",
    stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const code = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  assert.equal(code, 1, stderr);
  assert.ok(stdout, stderr);
  assert.equal(JSON.parse(stdout).complete, false);
  const manifest = JSON.parse(
    await fs.readFile(
      path.join(output, "official-live-crawler-news.manifest.json"),
      "utf8",
    ),
  );
  assert.equal(manifest.failures[0].code, "forbidden");
  assert.equal(manifest.requests.length, 1);
});
