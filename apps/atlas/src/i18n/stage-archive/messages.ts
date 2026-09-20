import type { ShellLocale } from "../shell/messages";

export interface StageArchiveMessages {
  title: string;
  description: string;
  scope: string;
  chooseSong: string;
  appearances: (count: number) => string;
  sampleUnavailable: string;
  noComparison: string;
  unavailable: string;
  chooseTwo: string;
  first: string;
  second: string;
  selectedElsewhere: string;
  order: (order: number) => string;
  comparison: string;
  samePerformance: string;
  differentPerformances: string;
  orderHint: string;
  date: string;
  venue: string;
  unknownVenue: string;
  timezone: string;
  openPerformance: string;
  openSong: string;
  songLinkHint: string;
  missingSongLink: string;
  sources: string;
  source: (number: number) => string;
  coverage: (included: number, total: number) => string;
  coverageHint: string;
  exclusions: (excluded: number, unresolved: number) => string;
  backToEvents: string;
}

export const STAGE_ARCHIVE_MESSAGES: Record<ShellLocale, StageArchiveMessages> =
  {
    "zh-CN": {
      title: "同一首歌，不同的登场",
      description: "把两次真实登场放在一起，看看这首歌在演出中出现的位置。",
      scope:
        "这是三首歌曲的样板，只涵盖当前已收录歌单，不代表完整演出历史。资料尚未证明这些登场在编曲、音色或阵容上有何不同。",
      chooseSong: "选择一首歌",
      appearances: (count) => `${count} 次已收录登场`,
      sampleUnavailable: "这个歌曲样板暂时没有可用资料。",
      noComparison: "目前不足两次可用登场，暂时无法对比。",
      unavailable: "部分引用或来源已不可用；这里只展示仍能对应的记录。",
      chooseTwo: "选择两次登场",
      first: "第一次对照",
      second: "第二次对照",
      selectedElsewhere: "已在另一侧选择",
      order: (order) => `曲序 ${order}`,
      comparison: "登场对照",
      samePerformance: "同一场里的两次登场。重复演唱分别保留。",
      differentPerformances: "来自不同场次的两次登场。",
      orderHint:
        "曲序保留来源编号，可能包含未收录环节留下的空位；它不是时间戳或演出评价。",
      date: "演出日期",
      venue: "场馆",
      unknownVenue: "场馆未公布",
      timezone: "演出时区",
      openPerformance: "查看这一场的歌单",
      openSong: "打开歌曲页",
      songLinkHint: "歌曲页可查看已收录官方媒体；它不是这次登场的现场视频。",
      missingSongLink: "当前没有能精确对应的歌曲页链接。",
      sources: "来源与收录范围",
      source: (number) => `来源 ${number}`,
      coverage: (included, total) =>
        `本场来源条目：已收录 ${included} / ${total}`,
      coverageHint: "此数字是本场资料的收录范围，不是历史覆盖率或资料准确率。",
      exclusions: (excluded, unresolved) =>
        `排除条目 ${excluded} · 待对应项 ${unresolved}`,
      backToEvents: "浏览活动",
    },
    en: {
      title: "One song, different appearances",
      description:
        "Put two documented appearances side by side and see where the song appears in each show.",
      scope:
        "A three-song sample of currently documented setlists, not a complete performance history. Differences in arrangement, sound or performers have not been established.",
      chooseSong: "Choose a song",
      appearances: (count) => `${count} documented appearances`,
      sampleUnavailable:
        "This song sample has no available records at present.",
      noComparison: "Fewer than two appearances are available to compare.",
      unavailable:
        "Some references or sources are unavailable. Only records that still resolve are shown.",
      chooseTwo: "Choose two appearances",
      first: "First selection",
      second: "Second selection",
      selectedElsewhere: "Selected on the other side",
      order: (order) => `Setlist position ${order}`,
      comparison: "Appearance comparison",
      samePerformance:
        "Two appearances in the same show. Repeated songs remain separate.",
      differentPerformances: "Two appearances from different shows.",
      orderHint:
        "Positions retain source numbering, including gaps for omitted items. They are not timestamps or ratings.",
      date: "Show date",
      venue: "Venue",
      unknownVenue: "Venue not announced",
      timezone: "Show time zone",
      openPerformance: "View this show's setlist",
      openSong: "Open song page",
      songLinkHint:
        "The song page links to documented official media, not a video of this appearance.",
      missingSongLink: "An exact song-page link is currently unavailable.",
      sources: "Sources and coverage",
      source: (number) => `Source ${number}`,
      coverage: (included, total) =>
        `This show's source entries: ${included} / ${total} included`,
      coverageHint:
        "This describes the show's source coverage, not historical completeness or accuracy.",
      exclusions: (excluded, unresolved) =>
        `${excluded} excluded · ${unresolved} unresolved`,
      backToEvents: "Browse events",
    },
    ja: {
      title: "同じ曲、それぞれの出番",
      description:
        "記録された2回の披露を並べて、公演のどこで歌われたかを見てみましょう。",
      scope:
        "現在収録されているセットリストから3曲を取り上げたサンプルです。全公演の履歴ではなく、編曲・音色・出演者の違いは確認されていません。",
      chooseSong: "曲を選ぶ",
      appearances: (count) => `収録済みの披露 ${count} 件`,
      sampleUnavailable: "この曲のサンプルは現在利用できません。",
      noComparison: "比較できる披露記録が2件未満です。",
      unavailable:
        "一部の参照や出典が利用できません。現在対応が確認できる記録のみ表示しています。",
      chooseTwo: "2回の披露を選ぶ",
      first: "比較対象 1",
      second: "比較対象 2",
      selectedElsewhere: "もう一方で選択中",
      order: (order) => `曲順 ${order}`,
      comparison: "披露記録の比較",
      samePerformance:
        "同じ公演での2回の披露です。同じ曲の再披露も別々に残しています。",
      differentPerformances: "異なる公演での2回の披露です。",
      orderHint:
        "曲順は出典の番号を保持しており、未収録の項目による欠番もあります。時刻や評価ではありません。",
      date: "公演日",
      venue: "会場",
      unknownVenue: "会場未発表",
      timezone: "公演のタイムゾーン",
      openPerformance: "この公演のセットリストを見る",
      openSong: "楽曲ページを開く",
      songLinkHint:
        "楽曲ページから収録済みの公式メディアを確認できます。この披露のライブ映像ではありません。",
      missingSongLink: "正確に対応する楽曲ページのリンクは現在ありません。",
      sources: "出典と収録範囲",
      source: (number) => `出典 ${number}`,
      coverage: (included, total) =>
        `この公演の出典項目：${total} 件中 ${included} 件収録`,
      coverageHint:
        "この公演の資料の収録範囲です。全履歴の網羅率や正確性を表すものではありません。",
      exclusions: (excluded, unresolved) =>
        `除外 ${excluded} 件 · 未解決 ${unresolved} 件`,
      backToEvents: "イベントを見る",
    },
    ko: {
      title: "같은 곡, 서로 다른 무대 순서",
      description:
        "기록된 두 번의 무대를 나란히 놓고 공연의 어느 순서에 등장했는지 살펴보세요.",
      scope:
        "현재 수록된 세트리스트에서 고른 세 곡의 예시이며 전체 공연 이력이 아닙니다. 편곡, 음색, 출연진의 차이는 확인되지 않았습니다.",
      chooseSong: "곡 선택",
      appearances: (count) => `수록된 무대 ${count}회`,
      sampleUnavailable: "현재 이 곡의 예시 자료를 사용할 수 없습니다.",
      noComparison: "비교할 수 있는 무대 기록이 두 개 미만입니다.",
      unavailable:
        "일부 참조 또는 출처를 사용할 수 없어 현재 확인 가능한 기록만 표시합니다.",
      chooseTwo: "두 무대 선택",
      first: "첫 번째 선택",
      second: "두 번째 선택",
      selectedElsewhere: "다른 쪽에서 선택됨",
      order: (order) => `곡 순서 ${order}`,
      comparison: "무대 기록 비교",
      samePerformance:
        "같은 공연에서 두 번 선보인 기록입니다. 반복된 곡도 각각 보존합니다.",
      differentPerformances: "서로 다른 공연에서 선보인 기록입니다.",
      orderHint:
        "곡 순서는 출처의 번호를 유지하며 제외된 항목 때문에 번호가 빠질 수 있습니다. 타임스탬프나 평가가 아닙니다.",
      date: "공연 날짜",
      venue: "공연장",
      unknownVenue: "공연장 미발표",
      timezone: "공연 시간대",
      openPerformance: "이 공연의 세트리스트 보기",
      openSong: "곡 페이지 열기",
      songLinkHint:
        "곡 페이지에서 수록된 공식 미디어를 볼 수 있습니다. 이 무대의 공연 영상은 아닙니다.",
      missingSongLink: "정확히 대응하는 곡 페이지 링크가 현재 없습니다.",
      sources: "출처와 수록 범위",
      source: (number) => `출처 ${number}`,
      coverage: (included, total) =>
        `이 공연의 출처 항목: ${total}개 중 ${included}개 수록`,
      coverageHint:
        "이 공연 자료의 수록 범위이며 전체 이력의 완전성이나 정확도를 뜻하지 않습니다.",
      exclusions: (excluded, unresolved) =>
        `제외 ${excluded}개 · 미해결 ${unresolved}개`,
      backToEvents: "이벤트 둘러보기",
    },
  };
