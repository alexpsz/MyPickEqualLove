import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const SITES = {
  "equal-love": { startYear: 2017, newsPath: "/news/list/6" },
  "not-equal-me": { startYear: 2019, newsPath: "/news/list/1/6" },
  "nearly-equal-joy": { startYear: 2022, newsPath: "/news/list/1/6" },
};
const hash = (text) => createHash("sha256").update(text).digest("hex");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const inside = (root, target) => {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  );
};
const failure = (code, message, extra = {}) =>
  Object.assign(new Error(message), { code, ...extra });
const readJson = async (file) =>
  JSON.parse((await fs.readFile(file, "utf8")).replace(/^\uFEFF/, ""));

function officialUrl(value, detail = false) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !Object.hasOwn(SITES, url.hostname.replace(/\.jp$/, "")) ||
    !url.hostname.endsWith(".jp") ||
    (detail && !/^\/(?:news|schedule)\/detail\/\d+$/.test(url.pathname)) ||
    (detail && (url.search || url.hash))
  ) {
    throw failure(
      "invalid-source-url",
      `Not an official ${detail ? "detail " : ""}URL: ${value}`,
    );
  }
  return url;
}

export function parseArgs(argv, now = new Date()) {
  const [mode, ...rest] = argv;
  if (!["schedule", "news", "details"].includes(mode))
    throw new Error(
      "Usage: official-live-crawler.mjs schedule|news|details [options]",
    );
  const flags = new Set(["refresh", "schedule-only", "pending-linked-news"]);
  const values = new Set([
    "site",
    "output-dir",
    "input-dir",
    "from-year",
    "to-year",
    "month",
    "max-pages",
    "timeout-ms",
    "attempts",
    "delay-ms",
    "max-age-hours",
    "url",
  ]);
  const parsed = {};
  for (let i = 0; i < rest.length; i++) {
    const key = rest[i].replace(/^--/, "");
    if (
      !rest[i].startsWith("--") ||
      (!flags.has(key) && !values.has(key)) ||
      Object.hasOwn(parsed, key)
    )
      throw new Error(`Unknown or duplicate option: ${rest[i]}`);
    if (flags.has(key)) parsed[key] = true;
    else {
      if (!rest[i + 1] || rest[i + 1].startsWith("--"))
        throw new Error(`Missing --${key} value`);
      parsed[key] = rest[++i];
    }
  }
  const integer = (key, fallback, minimum, maximum) => {
    const n = Number(parsed[key] ?? fallback);
    if (!Number.isInteger(n) || n < minimum || n > maximum)
      throw new Error(`Invalid --${key}`);
    return n;
  };
  const site = parsed.site ?? "all";
  if (site !== "all" && !Object.hasOwn(SITES, site))
    throw new Error("Invalid --site");
  const fromYear =
    parsed["from-year"] === undefined
      ? null
      : integer("from-year", 0, 2017, 9999);
  const toYear = integer("to-year", now.getUTCFullYear(), 2017, 9999);
  if (fromYear !== null && fromYear > toYear)
    throw new Error("--from-year must not exceed --to-year");
  const inputDirectory = path.resolve(
    parsed["input-dir"] ?? path.join(ROOT, "memory/live-census"),
  );
  const options = {
    mode,
    site,
    fromYear,
    toYear,
    month: parsed.month === undefined ? null : integer("month", 1, 1, 12),
    maxPages: integer("max-pages", 300, 1, 10000),
    timeoutMs: integer("timeout-ms", 30000, 1, 120000),
    attempts: integer("attempts", 3, 1, 5),
    delayMs: integer("delay-ms", 150, 0, 10000),
    maxAgeHours: integer("max-age-hours", 168, 0, 8760),
    refresh: Boolean(parsed.refresh),
    scheduleOnly: Boolean(parsed["schedule-only"]),
    pendingLinkedNews: Boolean(parsed["pending-linked-news"]),
    url: parsed.url ? officialUrl(parsed.url, true).href : null,
    inputDirectory,
    outputDirectory: path.resolve(
      parsed["output-dir"] ??
        (mode === "details"
          ? inputDirectory
          : path.join(ROOT, "memory/live-census")),
    ),
  };
  const scoped = {
    schedule: ["from-year", "to-year", "month"],
    news: ["max-pages"],
    details: [
      "input-dir",
      "refresh",
      "schedule-only",
      "pending-linked-news",
      "max-age-hours",
      "url",
    ],
  };
  for (const [owner, keys] of Object.entries(scoped)) {
    if (owner !== mode && keys.some((key) => Object.hasOwn(parsed, key)))
      throw new Error(`Options for ${owner} cannot be used in ${mode} mode`);
  }
  if (options.scheduleOnly && options.pendingLinkedNews)
    throw new Error("Choose --schedule-only or --pending-linked-news");
  if (
    options.url &&
    site !== "all" &&
    new URL(options.url).hostname !== `${site}.jp`
  )
    throw new Error("--url does not match --site");
  return options;
}

async function noLinks(target) {
  const absolute = path.resolve(target);
  let current = path.parse(absolute).root;
  for (const part of absolute
    .slice(current.length)
    .split(path.sep)
    .filter(Boolean)) {
    current = path.join(current, part);
    try {
      if ((await fs.lstat(current)).isSymbolicLink())
        throw failure("linked-path", `Link refused: ${current}`);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

async function prepareOutput(directory) {
  if (
    inside(ROOT, directory) &&
    !inside(path.join(ROOT, "memory/live-census"), directory)
  )
    throw failure(
      "unsafe-output",
      "Repository output must stay under ignored memory/live-census; use an explicit temporary directory outside the repository otherwise",
    );
  await noLinks(directory);
  await fs.mkdir(directory, { recursive: true });
  await noLinks(directory);
}

async function atomicJson(file, data) {
  await noLinks(file);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await noLinks(file);
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify(data, null, 2) + "\n", {
      flag: "wx",
    });
    await noLinks(file);
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export async function requestHtml(value, options, requests, fetchImpl = fetch) {
  officialUrl(value);
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);
    const receipt = { url: value, attempt };
    requests.push(receipt);
    try {
      let url = value;
      let response;
      for (let redirects = 0; redirects <= 5; redirects++) {
        response = await fetchImpl(url, {
          redirect: "manual",
          signal: controller.signal,
          headers: { Accept: "text/html" },
        });
        receipt.status = response.status;
        receipt.finalUrl = url;
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        await response.body?.cancel();
        if (redirects === 5 || !response.headers.get("location"))
          throw failure("redirect-error", "Invalid or excessive redirect");
        const next = officialUrl(
          new URL(response.headers.get("location"), url).href,
        );
        const original = new URL(value);
        if (
          next.origin !== original.origin ||
          next.pathname.replace(/\/$/, "") !==
            original.pathname.replace(/\/$/, "") ||
          next.search !== original.search
        )
          throw failure(
            "redirect-error",
            "Redirect changes the requested source",
          );
        url = next.href;
      }
      if (response.status !== 200) {
        await response.body?.cancel();
        throw failure(
          response.status === 403 ? "forbidden" : "http-error",
          `HTTP ${response.status}: ${url}`,
          { status: response.status },
        );
      }
      const type = response.headers.get("content-type") ?? "";
      if (type && !type.includes("text/html")) {
        await response.body?.cancel();
        throw failure("unexpected-content", `Expected HTML, received ${type}`);
      }
      const chunks = [];
      let bytes = 0;
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 4 * 1024 * 1024) {
          controller.abort();
          throw failure("response-too-large", "HTML exceeds 4 MiB");
        }
        chunks.push(chunk);
      }
      receipt.outcome = "ok";
      return Buffer.concat(chunks).toString("utf8");
    } catch (error) {
      const retryable = error.status
        ? [429, 500, 502, 503, 504].includes(error.status)
        : !error.code || error.name === "AbortError";
      receipt.outcome =
        typeof error.code === "string"
          ? error.code
          : controller.signal.aborted
            ? "timeout"
            : "network-error";
      receipt.message = error.message;
      if (!retryable || attempt === options.attempts)
        throw failure(receipt.outcome, error.message, {
          status: error.status,
          url: value,
        });
    } finally {
      clearTimeout(timer);
    }
    await pause(Math.min(1000 * attempt, 5000));
  }
}

const entities = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  yen: "¥",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  middot: "·",
  copy: "©",
  reg: "®",
};
function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (original, key) => {
    if (!key.startsWith("#")) return entities[key.toLowerCase()] ?? original;
    const n =
      key[1].toLowerCase() === "x"
        ? parseInt(key.slice(2), 16)
        : Number(key.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
      ? String.fromCodePoint(n)
      : original;
  });
}
function plain(html, multiline = false) {
  const clean = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(?:p|div|h[1-6]|li)>/gi, multiline ? "\n" : " ")
    .replace(/<[^>]*>/g, "");
  return decode(clean)
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(multiline ? "\n" : " ")
    .trim();
}
function attribute(tag, name) {
  return tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
}
function elements(html, tag, className) {
  const tokens = new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi");
  const found = [];
  let opening;
  while ((opening = tokens.exec(html))) {
    if (
      opening[0].startsWith("</") ||
      !(attribute(opening[0], "class") ?? "")
        .split(/\s+/)
        .some((c) =>
          typeof className === "string" ? c === className : className.test(c),
        )
    )
      continue;
    const start = tokens.lastIndex;
    let depth = 1,
      token;
    while ((token = tokens.exec(html))) {
      depth += token[0].startsWith("</") ? -1 : 1;
      if (depth === 0) break;
    }
    if (depth !== 0)
      throw failure("structure-error", `Unclosed ${tag} element`);
    found.push(html.slice(start, token.index));
  }
  return found;
}
function anchors(html) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => ({
    href: decode(attribute(m[1], "href") ?? ""),
    body: m[2],
    tag: m[1],
  }));
}

export function parseSchedule(html, siteId, year, month) {
  if (!/<\/html\s*>\s*$/i.test(html))
    throw failure("structure-error", "Schedule HTML is incomplete");
  let header = elements(html, "ul", "calendarHeader")[0] ?? "";
  // JOY's current layout retains the year/month spans but has no calendarHeader.
  // Require one unambiguous numeric pair; weekday spans named "year" do not count.
  if (
    !header &&
    siteId === "nearly-equal-joy" &&
    elements(html, "div", "schedule").length
  ) {
    const years = elements(html, "span", "year").filter((value) =>
      /^\d{4}$/.test(plain(value)),
    );
    const months = elements(html, "span", "month").filter((value) =>
      /^\d{1,2}$/.test(plain(value)),
    );
    if (years.length === 1 && months.length === 1)
      header = `<span class="year">${years[0]}</span><span class="month">${months[0]}</span>`;
  }
  if (
    Number(plain(elements(header, "span", "year")[0] ?? "")) !== year ||
    Number(plain(elements(header, "span", "month")[0] ?? "")) !== month
  )
    throw failure(
      "structure-error",
      "Schedule page year/month does not match the request",
    );
  const days = elements(html, "li", "schedule_entry_box");
  if (!days.length) {
    const emptyMonth =
      Number(plain(elements(header, "span", "year")[0] ?? "")) === year &&
      Number(plain(elements(header, "span", "month")[0] ?? "")) === month &&
      /現在のスケジュールはありません/.test(plain(html)) &&
      /<\/html\s*>\s*$/i.test(html) &&
      (elements(html, "section", "scheduleList").length ||
        elements(html, "div", "schedule").length) &&
      !anchors(html).some((a) => /^\/schedule\/detail\//.test(a.href));
    if (emptyMonth) return [];
  }
  if (!days.length)
    throw failure(
      "structure-error",
      "Schedule day structure missing; empty HTML is not an empty month",
    );
  const rows = [],
    observedDays = new Set();
  let parsedLinks = 0;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const indexUrl = `https://${siteId}.jp/schedule/list/${year}/${month}/`;
  for (const day of days) {
    const number = Number(
      plain(
        elements(day, "span", "md")[0] ?? elements(day, "p", "md")[0] ?? "",
      ),
    );
    if (
      !Number.isInteger(number) ||
      number < 1 ||
      number > maxDay ||
      observedDays.has(number)
    )
      throw failure("structure-error", "Invalid or duplicate schedule day");
    observedDays.add(number);
    for (const entry of anchors(day)) {
      if (!/^\/schedule\/detail\/\d+$/.test(entry.href)) continue;
      parsedLinks++;
      const title = plain(elements(entry.body, "p", "tit")[0] ?? "");
      if (!title)
        throw failure("structure-error", "Schedule entry title missing");
      if (
        !/ライブ\/イベント|握手会|ミニライブ|ミニライヴ|コンサート|フェス|FESTIVAL/i.test(
          plain(entry.body),
        )
      )
        continue;
      rows.push({
        siteId,
        date: `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`,
        title,
        sourceUrl: `https://${siteId}.jp${entry.href}`,
        indexUrl,
      });
    }
  }
  if (
    parsedLinks !==
    anchors(html).filter((entry) =>
      /^\/schedule\/detail\/\d+$/.test(entry.href),
    ).length
  )
    throw failure(
      "structure-error",
      "Schedule links exist outside recognized day rows",
    );
  return rows;
}

export function parseNews(html, siteId, page) {
  if (!/<\/html\s*>\s*$/i.test(html))
    throw failure("structure-error", "NEWS HTML is incomplete");
  const indexUrl = `https://${siteId}.jp${SITES[siteId].newsPath}?page=${page}`;
  const lists = elements(html, "ul", /^(infoList|list--information)$/);
  if (!lists.length)
    throw failure("structure-error", "NEWS list container missing");
  const links = anchors(lists.join("\n")).filter((a) =>
    /^\/news\/detail\/\d+$/.test(a.href),
  );
  const rows = links.map((a) => {
    const title = plain(
      elements(a.body, "p", /^(tit|title)$/)[0] ??
        elements(a.body, "span", /^(tit|title)$/)[0] ??
        "",
    );
    if (!title) throw failure("structure-error", "NEWS entry title missing");
    return {
      sourceUrl: `https://${siteId}.jp${a.href}`,
      title,
      text: plain(a.body),
      indexUrl,
    };
  });
  const explicitEmpty =
    /該当する(?:記事|ニュース|情報)は(?:ありません|ございません)|記事がありません|現在[^<]{0,30}情報はありません/.test(
      plain(html),
    );
  const emptyAfterList =
    page > 1 &&
    lists.every((list) => !list.replace(/<!--[\s\S]*?-->/g, "").trim());
  if (!rows.length && !explicitEmpty && !emptyAfterList)
    throw failure(
      "structure-error",
      "NEWS entries missing without a recognized empty-list state",
    );
  let hasNext = false;
  for (const a of anchors(html)) {
    if (!a.href) continue;
    const url = new URL(a.href, indexUrl);
    if (
      url.origin === `https://${siteId}.jp` &&
      url.pathname.replace(/\/$/, "") === SITES[siteId].newsPath &&
      Number(url.searchParams.get("page")) > page
    )
      hasNext = true;
  }
  if (!rows.length && hasNext)
    throw failure(
      "structure-error",
      "Empty NEWS page still links to a next page",
    );
  return {
    rows,
    hasNext,
    termination: hasNext
      ? null
      : !rows.length
        ? explicitEmpty
          ? "explicit-empty"
          : "empty-page-after-list"
        : "last-page",
  };
}

export function parseDetail(html) {
  const block =
    elements(html, "div", "infoDetail")[0] ??
    elements(html, "div", /^block--detail/)[0];
  if (!block)
    throw failure("structure-error", "Official detail content block missing");
  const text = plain(block, true);
  if (!text)
    throw failure("structure-error", "Official detail content is empty");
  return text;
}

async function detailUrls(options) {
  if (options.url) return [options.url];
  const rows = [];
  const sites = options.site === "all" ? Object.keys(SITES) : [options.site];
  if (options.pendingLinkedNews) {
    const directory = path.join(options.inputDirectory, "pending-links");
    for (const file of (await fs.readdir(directory))
      .filter((name) => name.endsWith(".json"))
      .sort()) {
      const input = await readJson(path.join(directory, file));
      if (!Array.isArray(input.links))
        throw failure("input-error", `Missing links array: ${file}`);
      for (const link of input.links) {
        if (
          typeof link.url === "string" &&
          /^https?:\/\/(equal-love|not-equal-me|nearly-equal-joy)\.jp\/news\/detail\/\d+$/.test(
            link.url,
          )
        )
          rows.push({ sourceUrl: link.url.replace(/^http:/, "https:") });
      }
    }
  } else {
    for (const site of sites) {
      for (const kind of options.scheduleOnly
        ? ["schedule"]
        : ["schedule", "news"]) {
        const file = path.join(options.inputDirectory, `${site}-${kind}.json`);
        const input = await readJson(file);
        // Legacy PowerShell ConvertTo-Json emitted a single object for one row.
        rows.push(
          ...(Array.isArray(input)
            ? input
            : input && typeof input === "object"
              ? [input]
              : []),
        );
      }
    }
  }
  return [...new Set(rows.map((row) => officialUrl(row.sourceUrl, true).href))]
    .filter((url) => sites.includes(new URL(url).hostname.replace(/\.jp$/, "")))
    .sort();
}

export async function runCrawler(
  options,
  { fetchImpl = fetch, now = () => new Date() } = {},
) {
  await prepareOutput(options.outputDirectory);
  const lock = path.join(
    options.outputDirectory,
    ".official-live-crawler.lock",
  );
  const lockHandle = await fs.open(lock, "wx");
  const manifest = {
    schemaVersion: 1,
    mode: options.mode,
    startedAt: now().toISOString(),
    scope: options,
    complete: false,
    publishedFiles: [],
    results: [],
    requests: [],
    failures: [],
  };
  const staged = new Map();
  const recordFailure = (scope, error) =>
    manifest.failures.push({
      scope,
      code: error.code ?? "error",
      message: error.message,
      ...(error.url ? { url: error.url } : {}),
      ...(error.status ? { status: error.status } : {}),
    });
  const get = async (url) => {
    const html = await requestHtml(url, options, manifest.requests, fetchImpl);
    await pause(options.delayMs);
    return html;
  };
  try {
    if (options.mode === "details") {
      const urls = await detailUrls(options);
      if (!urls.length)
        throw failure("empty-input", "No official detail URLs selected");
      for (const url of urls) {
        try {
          const relative = `details/${url.replace("https://", "").replaceAll("/", "_")}.json`;
          const file = path.join(options.outputDirectory, relative);
          await noLinks(file);
          let cached;
          try {
            cached = await readJson(file);
          } catch (error) {
            if (error.code !== "ENOENT" && !(error instanceof SyntaxError))
              throw error;
          }
          const age = now().getTime() - Date.parse(cached?.fetchedAt);
          if (
            !options.refresh &&
            cached?.sourceUrl === url &&
            typeof cached?.text === "string" &&
            cached.text &&
            cached.contentSha256 === hash(cached.text) &&
            age >= 0 &&
            age < options.maxAgeHours * 3600000
          ) {
            manifest.results.push({
              url,
              status: "fresh-cache",
              fetchedAt: cached.fetchedAt,
            });
            continue;
          }
          const text = parseDetail(await get(url));
          const fetchedAt = now().toISOString();
          staged.set(relative, {
            sourceUrl: url,
            text,
            fetchedAt,
            contentSha256: hash(text),
          });
          manifest.results.push({ url, status: "fetched", fetchedAt });
        } catch (error) {
          recordFailure(url, error);
        }
      }
    } else {
      for (const site of options.site === "all"
        ? Object.keys(SITES)
        : [options.site]) {
        try {
          const rows = [];
          let termination;
          if (options.mode === "schedule") {
            if ((options.fromYear ?? SITES[site].startYear) > options.toYear)
              throw failure(
                "invalid-date-range",
                `No requested years for ${site}`,
              );
            for (
              let year = options.fromYear ?? SITES[site].startYear;
              year <= options.toYear;
              year++
            ) {
              for (const month of options.month
                ? [options.month]
                : Array.from({ length: 12 }, (_, n) => n + 1)) {
                const url = `https://${site}.jp/schedule/list/${year}/${month}/`;
                rows.push(...parseSchedule(await get(url), site, year, month));
              }
            }
            termination = "requested-date-range";
          } else {
            const seen = new Set();
            for (let page = 1; page <= options.maxPages; page++) {
              const url = `https://${site}.jp${SITES[site].newsPath}?page=${page}`;
              const parsed = parseNews(await get(url), site, page);
              const fresh = parsed.rows.filter(
                (row) => !seen.has(row.sourceUrl),
              );
              if (parsed.rows.length && !fresh.length)
                throw failure(
                  "repeated-page",
                  `NEWS page ${page} repeats already seen entries`,
                  { url },
                );
              for (const row of fresh) {
                seen.add(row.sourceUrl);
                rows.push(row);
              }
              if (!parsed.hasNext) {
                termination = parsed.termination;
                break;
              }
              if (page === options.maxPages)
                throw failure(
                  "page-limit",
                  `NEWS still has another page at limit ${options.maxPages}; ${rows.length} rows remain unpublished`,
                  { url },
                );
            }
          }
          staged.set(`${site}-${options.mode}.json`, rows);
          manifest.results.push({ site, rows: rows.length, termination });
        } catch (error) {
          recordFailure(site, error);
        }
      }
    }
    if (!manifest.failures.length) {
      for (const [relative, data] of staged) {
        await atomicJson(path.join(options.outputDirectory, relative), data);
        manifest.publishedFiles.push(relative);
      }
      manifest.complete = true;
    }
  } catch (error) {
    recordFailure(options.mode, error);
  } finally {
    try {
      manifest.completedAt = now().toISOString();
      manifest.outcome = manifest.complete ? "complete" : "incomplete";
      await atomicJson(
        path.join(
          options.outputDirectory,
          `official-live-crawler-${options.mode}.manifest.json`,
        ),
        manifest,
      );
    } finally {
      await lockHandle.close();
      await fs.unlink(lock);
    }
  }
  return manifest;
}

export async function main(argv = process.argv.slice(2)) {
  const result = await runCrawler(parseArgs(argv));
  console.log(
    JSON.stringify(
      {
        complete: result.complete,
        mode: result.mode,
        outputDirectory: result.scope.outputDirectory,
        results: result.results,
        failures: result.failures,
      },
      null,
      2,
    ),
  );
  return result.complete ? 0 : 1;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(JSON.stringify({ complete: false, error: error.message }));
      process.exitCode = 1;
    });
}
