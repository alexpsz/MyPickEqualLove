import { readFileSync, writeFileSync, existsSync } from "node:fs";

const root = process.argv[2] ?? "memory/live-census";
const sites = ["equal-love", "not-equal-me", "nearly-equal-joy"];
const read = (path) =>
  JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const rejected = [];
const candidates = [];
for (const site of sites) {
  for (const row of read(`${root}/${site}-schedule.json`)) {
    const reject = (reason) => rejected.push({ ...row, reason });
    if (row.date > "2026-09-04") {
      reject("upcoming-announcement-date-review");
      continue;
    }
    const file = `${root}/details/${row.sourceUrl.replace("https://", "").replaceAll("/", "_")}.json`;
    if (!existsSync(file)) {
      reject("detail-not-read");
      continue;
    }
    let text = read(file).text.normalize("NFKC");
    const relatedSourceUrls = [];
    const linksPath = `${root}/pending-links/${row.sourceUrl.replace("https://", "").replaceAll("/", "_")}.json`;
    if (existsSync(linksPath))
      for (const link of read(linksPath).links) {
        const linkedUrl = link.url.replace(/^http:/, "https:");
        if (
          !/^https:\/\/(equal-love|not-equal-me|nearly-equal-joy)\.jp\/news\/detail\/\d+$/.test(
            linkedUrl,
          )
        )
          continue;
        const linkedPath = `${root}/details/${linkedUrl.replace("https://", "").replaceAll("/", "_")}.json`;
        if (existsSync(linkedPath)) {
          text += `\n${read(linkedPath).text.normalize("NFKC")}`;
          relatedSourceUrls.push(linkedUrl);
        }
      }
    const title = row.title.normalize("NFKC");
    if (
      /歌唱はありません|歌唱はございません|ミニライブはありません|歌唱・ライブパフォーマンスはございません/.test(
        text,
      )
    ) {
      reject("explicit-no-music");
      continue;
    }
    // Titles are discovery hints, never evidence that an event contains no music.
    // In particular fan meetings, sports appearances and benefit events can include live stages.
    if (
      /個別|ツーショット|スリーショット|サイン会|撮影会|生誕祭|マヂラブ|舞台|朗読|お渡し|公開収録|上映|観覧募集|ファンミーティング|衣装展|お見送り|トーク|声優|劇場版|発売記念イベント応募|大運動会|Honey Cinnamon|はなまるうどん|HADO|けものフレンズ|特典会|イーグルス|マリーンズ|日本ハム|YOKOHAMA|BLUE☆LIGHT|Fun Party|Popteen|プログラミング|体験入学|地域安全/.test(
        title,
      ) &&
      !/ミニライブ|ミニライヴ|ミニLIVE|ミニコンサート|歌唱|パフォーマンス|ライブステージ|LIVE STAGE|スペシャルライブ/i.test(
        text,
      )
    ) {
      reject("non-musical-scope-review");
      continue;
    }
    if (
      text
        .split("SHARE")[0]
        .split("\n")
        .some((line) => /^(?:メディア|リリース)$/.test(line)) &&
      !/無観客|限定ライブ配信/.test(title)
    ) {
      reject("broadcast-or-release");
      continue;
    }
    if (
      /B\.LEAGUE|J1リーグ|ジャイアンツ|オープン戦/.test(title) &&
      !/ミニライブ|歌唱|パフォーマンス|ライブステージ/.test(text)
    ) {
      reject("non-musical-scope-review");
      continue;
    }
    if (
      !/ライブ|ライヴ|コンサート|ツアー|周年|FESTIVAL|FES|TIF|LIVE|TOUR|CONCERT|ANNIVERSARY|フェス|IDOL|イコノイ|JAM|歌合戦|AYAKARNIVAL|BEAT AX|Matsuri|JAPAN EXPO|銀河劇場公演|定期公演|特別(?:追加)?公演|クリスマス公演|元日公演|アイドル武者修行|OTODAMA|GIRLS GIRLS|MUSIC PARK|UP GATE|ちかっぱ|SUMMER STATION|SPARK|ISE GIRLS FRONTIER/i.test(
        title,
      ) &&
      !/ミニライブ|ミニライヴ|ミニLIVE|ミニコンサート|歌唱|パフォーマンス/i.test(
        text.slice(0, 4000),
      )
    ) {
      reject("music-not-confirmed");
      continue;
    }
    if (
      /行こラブ会|ノイミー会|大感謝祭/.test(title) &&
      !/ミニライブ|ミニライヴ|歌唱|カラオケ|ソロライブ/.test(
        text.slice(0, 1400),
      )
    ) {
      reject("music-program-review");
      continue;
    }
    if (/握手会/.test(title) && !/ミニライブ|ミニライヴ/.test(text)) {
      reject("no-mini-live");
      continue;
    }
    if (
      /※/.test(title) &&
      !/※\s*(?:[=≠≒]?(?:LOVE|ME|JOY)|イコノイ)/.test(title) &&
      !/追記|更新|スペシャルゲスト/.test(title)
    ) {
      reject("individual-appearance-review");
      continue;
    }
    const [, month, day] = row.date.split("-").map(Number);
    const lines = text.split("\n");
    const datePattern = new RegExp(
      `(?:^|[^0-9])${month}(?:月|/)${day}(?:日|[^0-9])`,
    );
    const dateLine = lines.findIndex((line) => datePattern.test(line));
    let segment =
      dateLine >= 0 ? lines.slice(dateLine, dateLine + 10).join("\n") : text;
    if (dateLine >= 0) {
      const next = lines
        .slice(dateLine + 1)
        .findIndex((line) => /(?:20\d{2}年)?\d+月\d+日/.test(line));
      if (next >= 0)
        segment = lines.slice(dateLine, dateLine + next + 1).join("\n");
    }
    // A venue label needs a boundary: prose such as "会場での..." is not a field.
    const venuePattern =
      /(?:^|\n)[【\[■● \t]*(?:公演)?会[ \t]*場(?:場所|名)?(?:[ \t]*[】\]：:][ \t]*\n?[ \t]*|[ \t]*\n\s*|[ \t]+)([^\n]+)/;
    let venue =
      segment.match(venuePattern)?.[1] ?? text.match(venuePattern)?.[1];
    if (!venue && dateLine >= 0)
      venue = lines[dateLine].match(/[都道府県]・([^\n]+)/)?.[1];
    if (!venue)
      venue = segment.match(/(?:^|\n)[^\n]*[都道府県][:：]\s*([^\n]+)/)?.[1];
    if (!venue && dateLine >= 0)
      venue = lines[dateLine].match(/[@＠]\s*([^\n]+)/)?.[1];
    if (!venue && dateLine >= 0) {
      const afterDate = lines[dateLine].replace(
        /^.*?\d+月\d+日\s*\([^)]*\)\s*/,
        "",
      );
      if (
        afterDate !== lines[dateLine] &&
        /ホール|会館|Zepp|劇場|アリーナ/.test(afterDate)
      )
        venue = afterDate;
    }
    const nextDateLine =
      dateLine >= 0
        ? segment
            .split("\n")
            .slice(1)
            .find((line) => line.trim())
        : undefined;
    if (
      !venue &&
      nextDateLine &&
      !/\d+月\d+日/.test(nextDateLine) &&
      /モール|ステージ|ホール|アリーナ|Zepp|\bHALL\b/i.test(nextDateLine)
    )
      venue = nextDateLine;
    if (!venue) venue = title.match(/.+[@＠]([^\n]+)/)?.[1];
    if (venue)
      venue = venue
        .replace(/(?:https?:\/\/|〒|※|開場|開演|【チケット】|【MAP】).*$/, "")
        .replace(/\s*[(（]詳細[)）].*/, "")
        .replace(/^【場所】/, "")
        .trim();
    if (
      !venue ||
      venue.length < 3 ||
      venue.length > 150 ||
      /こちら|コチラ|詳細|調整|各会場|●|■|<DAY|^\d+\/\d+|^会\s*場|。|ファンレター|お手洗い|お客様|ご入場|ください|下さい/.test(
        venue,
      )
    ) {
      reject("venue-review");
      continue;
    }
    const times = [
      ...segment.matchAll(
        /(?:開\s*演|START)\s*[：:]?\s*(\d{1,2})(?:[:：](\d{2})|時(\d{2})?)/g,
      ),
    ].map(
      (match) => `${match[1].padStart(2, "0")}:${match[2] ?? match[3] ?? "00"}`,
    );
    const starts = [...new Set(times)].filter(
      (time) => Number(time.slice(0, 2)) < 24,
    );
    candidates.push({
      ...row,
      relatedSourceUrls,
      venue,
      starts,
      lifecycle: /【中止】|\[中止\]/.test(title)
        ? "cancelled"
        : /【延期】|\[延期\]/.test(title)
          ? "postponed"
          : "unknown",
      excerpt: segment.slice(0, 600),
    });
  }
}
writeFileSync(
  `${root}/schedule-candidates.json`,
  JSON.stringify(candidates, null, 2) + "\n",
);
writeFileSync(
  `${root}/schedule-gaps.json`,
  JSON.stringify(rejected, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    candidates: candidates.length,
    gaps: Object.fromEntries(
      [...new Set(rejected.map((row) => row.reason))].map((reason) => [
        reason,
        rejected.filter((row) => row.reason === reason).length,
      ]),
    ),
  }),
);
