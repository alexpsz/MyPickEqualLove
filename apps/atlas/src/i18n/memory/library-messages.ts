import type { ShellLocale } from "../shell/messages.js";

interface LibraryMessages {
  title: string;
  description: string;
  year: string;
  group: string;
  search: string;
  all: string;
  open: string;
  edit: string;
  recap: string;
  noResults: string;
  session: string;
}
export const LIBRARY_MESSAGES: Readonly<Record<ShellLocale, LibraryMessages>> =
  {
    "zh-CN": {
      title: "我的回忆库",
      description: "重温每次相遇，重新制作属于你的纪念卡。",
      year: "经历年份（UTC）",
      group: "活动团体",
      search: "查找活动或场次",
      all: "全部",
      open: "打开纪念卡",
      edit: "编辑或删除这段 Journey",
      recap: "年度回顾",
      noResults: "没有符合筛选条件的回忆。",
      session: "卡片选项仅在本次页面保留；离开后可从 Journey 重新制作。",
    },
    en: {
      title: "Memory Library",
      description: "Revisit each experience and make its memory card again.",
      year: "Experience year (UTC)",
      group: "Event group",
      search: "Find an event or performance",
      all: "All",
      open: "Open memory card",
      edit: "Edit or delete this Journey",
      recap: "Annual recap",
      noResults: "No memories match these filters.",
      session:
        "Card options stay in this page session; return to remake a card from Journey.",
    },
    ja: {
      title: "思い出ライブラリ",
      description: "一つひとつの体験を振り返り、思い出のカードをもう一度。",
      year: "体験した年（UTC）",
      group: "イベントのグループ",
      search: "イベント・公演を探す",
      all: "すべて",
      open: "思い出カードを開く",
      edit: "この Journey を編集・削除",
      recap: "年間の振り返り",
      noResults: "条件に合う思い出はありません。",
      session:
        "カードの設定はこのページを開いている間だけ保持されます。Journey からいつでも作り直せます。",
    },
    ko: {
      title: "추억 라이브러리",
      description: "각 경험을 돌아보고 추억 카드를 다시 만들어 보세요.",
      year: "경험 연도 (UTC)",
      group: "이벤트 그룹",
      search: "이벤트 또는 공연 찾기",
      all: "전체",
      open: "추억 카드 열기",
      edit: "이 Journey 편집 또는 삭제",
      recap: "연간 돌아보기",
      noResults: "조건에 맞는 추억이 없습니다.",
      session:
        "카드 설정은 이 페이지를 여는 동안만 유지됩니다. Journey에서 언제든 다시 만들 수 있어요.",
    },
  };
