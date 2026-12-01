import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const extractor = fileURLToPath(
  new URL("./extract-schedule-candidates.mjs", import.meta.url),
);
const sourceName = (url) =>
  `${url.replace("https://", "").replaceAll("/", "_")}.json`;

function extract(rows) {
  const root = mkdtempSync(join(tmpdir(), "mypick-venue-extraction-"));
  const writeJson = (path, value) =>
    writeFileSync(path, JSON.stringify(value), "utf8");
  try {
    mkdirSync(join(root, "details"));
    mkdirSync(join(root, "pending-links"));
    writeJson(
      join(root, "equal-love-schedule.json"),
      rows.map(({ sourceUrl, title, date }) => ({ sourceUrl, title, date })),
    );
    for (const site of ["not-equal-me", "nearly-equal-joy"])
      writeJson(join(root, `${site}-schedule.json`), []);
    for (const { sourceUrl, text, related } of rows) {
      writeJson(join(root, "details", sourceName(sourceUrl)), { text });
      if (related) {
        writeJson(join(root, "pending-links", sourceName(sourceUrl)), {
          links: [{ url: related.url }],
        });
        writeJson(join(root, "details", sourceName(related.url)), {
          text: related.text,
        });
      }
    }
    execFileSync(process.execPath, [extractor, root], { encoding: "utf8" });
    return {
      candidates: JSON.parse(
        readFileSync(join(root, "schedule-candidates.json"), "utf8"),
      ),
      gaps: JSON.parse(readFileSync(join(root, "schedule-gaps.json"), "utf8")),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("official date/venue blocks take precedence over later visitor notices", () => {
  // Minimal source excerpts from the three official release-event notices.
  const facts = [
    [
      "898",
      "1091",
      "2018-10-28",
      "エアポートウォーク名古屋 3F イベントステージ",
    ],
    ["902", "1143", "2018-11-24", "松下IMP HALL"],
    ["904", "1193", "2018-12-09", "幕張メッセ 8ホール"],
  ];
  const rows = facts.map(([schedule, news, date, venue]) => {
    const [year, month, day] = date.split("-").map(Number);
    return {
      sourceUrl: `https://equal-love.jp/schedule/detail/${schedule}`,
      title: "【全国握手会】発売記念イベント",
      date,
      text: "全国握手会\n詳しくは関連ニュースをご覧ください。",
      related: {
        url: `https://equal-love.jp/news/detail/${news}`,
        text: `日程/会場\n${year}年${month}月${day}日\n\n${venue}\nミニライブ/握手会\n会場でのファンレターはお受けしておりません。\n●会場の都合上、会場内にはお客様にご使用頂けるお手洗いが御座いません。ご入場前にお手洗いをお済ませください。`,
      },
    };
  });
  const result = extract(rows);
  assert.deepEqual(result.gaps, []);
  assert.deepEqual(
    result.candidates.map(({ venue }) => venue),
    facts.map(([, , , venue]) => venue),
  );
  assert.ok(
    result.candidates.every(({ lifecycle }) => lifecycle === "unknown"),
  );
});

test("visitor notices without a venue remain review gaps", () => {
  const notices = [
    "会場でのファンレターはお受けしておりません。",
    "●会場の都合上、会場内にはお客様にご使用頂けるお手洗いが御座いません。",
    "会場 でのファンレターはお受けしておりません。",
    "【会場】ホール内では係員の指示に従ってください。",
  ];
  const result = extract(
    notices.map((notice, index) => ({
      sourceUrl: `https://equal-love.jp/schedule/detail/${9000 + index}`,
      title: "ミニライブ",
      date: "2018-12-09",
      text: `2018年12月9日\n${notice}\nミニライブ`,
    })),
  );
  assert.deepEqual(result.candidates, []);
  assert.deepEqual(
    result.gaps.map(({ reason }) => reason),
    notices.map(() => "venue-review"),
  );
});

test("explicit venue labels preserve supported separators", () => {
  const labels = [
    "会場：幕張メッセ 8ホール",
    "【会場】幕張メッセ 8ホール",
    "会 場\n\n幕張メッセ 8ホール",
    "会場 幕張メッセ 8ホール",
  ];
  const result = extract(
    labels.map((label, index) => ({
      sourceUrl: `https://equal-love.jp/schedule/detail/${9100 + index}`,
      title: "ミニライブ",
      date: "2018-12-09",
      text: `2018年12月9日\n${label}\nミニライブ`,
    })),
  );
  assert.deepEqual(result.gaps, []);
  assert.deepEqual(
    result.candidates.map(({ venue }) => venue),
    labels.map(() => "幕張メッセ 8ホール"),
  );
});
