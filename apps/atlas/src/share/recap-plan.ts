import { EXPERIENCE_SONG_LIMIT } from "../contracts/experience-limits.js";
import type {
  AnnualRecap,
  RecapCount,
} from "../features/recap/annual-recap.js";
import type { RecapMessages } from "../i18n/recap/messages.js";
import {
  MEMORY_CANVAS_WIDTH,
  MEMORY_CANVAS_HEIGHT,
  MEMORY_TEMPLATE_ID,
  type MemoryDrawPlan,
} from "./memory-draw-plan.js";

export interface RecapDisclosure {
  groups: boolean;
  venues: boolean;
  songs: boolean;
  modes: boolean;
}
export const EMPTY_RECAP_DISCLOSURE: RecapDisclosure = {
  groups: false,
  venues: false,
  songs: false,
  modes: false,
};
const short = (text: string) =>
  Array.from(text).length > 14
    ? Array.from(text).slice(0, 13).join("") + "…"
    : text;
/** Explicit export allowlist. Memo, highlights, reference IDs and URLs never enter the draw plan. */
export function createRecapPlan(
  recap: AnnualRecap,
  selection: RecapDisclosure,
  m: RecapMessages,
): MemoryDrawPlan {
  const sections: MemoryDrawPlan["sections"][number][] = [];
  const add = (label: string, values: readonly RecapCount[], limit = 1) =>
    sections.push({
      label,
      values: values.length
        ? values.slice(0, limit).map((v) => `${short(v.label)} · ${v.count}`)
        : [m.emptyCategory],
    });
  if (selection.modes)
    sections.push({
      label: m.modes,
      values: [
        `${m.inPerson} · ${recap.modes["in-person"]}`,
        `${m.livestream} · ${recap.modes.livestream}`,
        `${m.archive} · ${recap.modes.archive}`,
      ],
    });
  if (selection.groups) add(m.groups, recap.groups);
  if (selection.venues) add(m.venues, recap.venues);
  if (selection.songs) add(m.songs, recap.songs, EXPERIENCE_SONG_LIMIT);
  return {
    templateId: MEMORY_TEMPLATE_ID,
    width: MEMORY_CANVAS_WIDTH,
    height: MEMORY_CANVAS_HEIGHT,
    groupName: "RECAP",
    eventName: `${recap.year} · ${m.title}`,
    dateLabel: m.total,
    date: String(recap.total),
    nicknameLine: m.utc,
    sections,
    noOptionalDetails: m.summary,
  };
}
