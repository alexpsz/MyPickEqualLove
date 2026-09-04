import type { EventsLocale } from "./messages";

export const historyMessages = {
  en: {
    year: "Year",
    type: "Performance type",
    venue: "Search venue or event",
    all: "All",
    upcoming: "Upcoming",
    coverage: "Catalog coverage",
    note: "Verified public performances through 4 September 2026, plus announced upcoming dates. Historical coverage is still partial; unavailable setlists do not mean an event had no songs.",
    types: {
      concert: "Concert",
      tour: "Tour",
      anniversary: "Anniversary",
      graduation: "Graduation",
      "fan-club": "Fan club",
      festival: "Joint / festival",
      release: "Release mini-live",
      livestream: "Online concert",
    },
  },
  "zh-CN": {
    year: "年份",
    type: "演出类型",
    venue: "搜索场馆或活动",
    all: "全部",
    upcoming: "即将举办",
    coverage: "目录覆盖情况",
    note: "收录截至 2026 年 9 月 4 日可核实的公开演出，以及已公布的未来场次。历史覆盖仍不完整；缺少歌单不代表现场没有演唱。",
    types: {
      concert: "专场",
      tour: "巡演",
      anniversary: "周年",
      graduation: "毕业",
      "fan-club": "FC 演出",
      festival: "联合 / 音乐节",
      release: "发行 mini-live",
      livestream: "线上专场",
    },
  },
  ja: {
    year: "年",
    type: "公演の種類",
    venue: "会場・イベントを検索",
    all: "すべて",
    upcoming: "開催予定",
    coverage: "収録範囲",
    note: "2026年9月4日までに確認できた公開音楽公演と、発表済みの今後の公演を掲載しています。過去の公演はまだ網羅できていません。セットリスト未掲載は歌唱がなかったことを意味しません。",
    types: {
      concert: "コンサート",
      tour: "ツアー",
      anniversary: "周年",
      graduation: "卒業",
      "fan-club": "FC公演",
      festival: "合同・フェス",
      release: "リリースミニライブ",
      livestream: "配信ライブ",
    },
  },
  ko: {
    year: "연도",
    type: "공연 유형",
    venue: "공연장 또는 행사 검색",
    all: "전체",
    upcoming: "개최 예정",
    coverage: "수록 범위",
    note: "2026년 9월 4일까지 확인된 공개 음악 공연과 발표된 향후 공연을 수록합니다. 과거 공연은 아직 일부만 수록되어 있습니다. 세트리스트가 없다는 것은 노래를 부르지 않았다는 뜻이 아닙니다.",
    types: {
      concert: "단독 공연",
      tour: "투어",
      anniversary: "기념 공연",
      graduation: "졸업 공연",
      "fan-club": "팬클럽 공연",
      festival: "합동 / 페스티벌",
      release: "발매 미니 라이브",
      livestream: "온라인 공연",
    },
  },
} satisfies Record<
  EventsLocale,
  {
    year: string;
    type: string;
    venue: string;
    all: string;
    upcoming: string;
    coverage: string;
    note: string;
    types: Record<string, string>;
  }
>;
