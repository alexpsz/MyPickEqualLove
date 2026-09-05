import type { EventStatusSummary } from "../../features/events/event-status.js";
import {
  getEventsMessages,
  getLifecycleLabel,
  type EventsLocale,
} from "./messages.js";

export const eventStatusMessages = {
  "zh-CN": {
    heading: "场次排期概览",
    overall: "活动记录状态",
    announced: "已公布 {n} 场",
    mixed: "场次状态不同，请查看各场次",
    uniform: "场次状态",
    empty: "暂无已收录场次",
    unknown: "状态未确认",
    venues: "场馆（{n}）",
  },
  en: {
    heading: "Performance schedule overview",
    overall: "Event record status",
    announced: "{n} performances announced",
    mixed: "Mixed statuses; check each performance",
    uniform: "Performance status",
    empty: "No performances cataloged yet",
    unknown: "Status unconfirmed",
    venues: "Venues ({n})",
  },
  ja: {
    heading: "各公演の日程概要",
    overall: "イベント記録の状態",
    announced: "{n}公演を発表済み",
    mixed: "公演ごとに状態が異なります",
    uniform: "公演の状態",
    empty: "収録済みの公演はありません",
    unknown: "状態未確認",
    venues: "会場（{n}）",
  },
  ko: {
    heading: "공연 일정 개요",
    overall: "행사 기록 상태",
    announced: "{n}개 공연 발표",
    mixed: "공연별 상태가 다릅니다. 각 공연을 확인하세요",
    uniform: "공연 상태",
    empty: "아직 수록된 공연이 없습니다",
    unknown: "상태 미확인",
    venues: "공연장 ({n})",
  },
} as const;

export function formatEventStatus(
  summary: EventStatusSummary,
  locale: EventsLocale,
) {
  const copy = eventStatusMessages[locale];
  const messages = getEventsMessages(locale);
  const announced = copy.announced.replace("{n}", String(summary.total));
  const label =
    summary.total > 0
      ? announced
      : `${copy.overall}: ${getLifecycleLabel(messages, summary.overall)}`;
  const counts = summary.counts
    .map(
      ({ status, count }) =>
        `${status === "unknown" ? copy.unknown : getLifecycleLabel(messages, status)} ${count}`,
    )
    .join(" · ");
  const detail =
    summary.kind === "no-performances"
      ? copy.empty
      : `${summary.kind === "mixed" ? copy.mixed : copy.uniform} — ${counts}${summary.overall === "unknown" ? "" : ` · ${copy.overall}: ${getLifecycleLabel(messages, summary.overall)}`}`;
  return { label, detail };
}
