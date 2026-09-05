import { parseMemorySnapshot } from "../contracts/memory-snapshot.js";
import type { MemoryMessages } from "../i18n/memory/messages.js";

export const MEMORY_CANVAS_WIDTH = 1200 as const;
export const MEMORY_CANVAS_HEIGHT = 630 as const;
export const MEMORY_TEMPLATE_ID = "atlas-memory-v1" as const;
export const MEMORY_STORY_TEMPLATE_ID = "atlas-memory-story-v1" as const;
export type MemoryTemplateId =
  | typeof MEMORY_TEMPLATE_ID
  | typeof MEMORY_STORY_TEMPLATE_ID;

export const MEMORY_TEMPLATE_SIZES = {
  [MEMORY_TEMPLATE_ID]: {
    width: MEMORY_CANVAS_WIDTH,
    height: MEMORY_CANVAS_HEIGHT,
  },
  [MEMORY_STORY_TEMPLATE_ID]: { width: 1080, height: 1920 },
} as const;

const MEMORY_DETAIL_LINE_BUDGET = 22;
const LEFT_COLUMN_X = 64;
const LEFT_COLUMN_MAX_WIDTH = 560;
const EVENT_START_Y = 116;
const EVENT_LINE_HEIGHT = 56;
const DATE_OFFSET_Y = 24;
const DATE_TEXT_HEIGHT = 24;
const NICKNAME_OFFSET_Y = 18;
const NICKNAME_LINE_HEIGHT = 26;
const LEFT_CONTENT_BOTTOM = 520;
const SYSTEM_FONT_STACK =
  'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const GROUP_FONT = `700 22px ${SYSTEM_FONT_STACK}`;
const EVENT_FONT = `700 48px ${SYSTEM_FONT_STACK}`;
const DATE_FONT = `600 20px ${SYSTEM_FONT_STACK}`;
const NICKNAME_FONT = `700 18px ${SYSTEM_FONT_STACK}`;

export interface MemoryDrawSection {
  readonly label: string;
  readonly values: readonly string[];
}

export interface MemoryDrawPlan {
  readonly templateId: MemoryTemplateId;
  readonly width: (typeof MEMORY_TEMPLATE_SIZES)[MemoryTemplateId]["width"];
  readonly height: (typeof MEMORY_TEMPLATE_SIZES)[MemoryTemplateId]["height"];
  readonly groupName: string;
  readonly eventName: string;
  readonly dateLabel: string;
  readonly date: string;
  readonly nicknameLine: string | null;
  readonly sections: readonly MemoryDrawSection[];
  readonly noOptionalDetails: string;
}

export type MemoryDrawPlanResult =
  | { readonly ok: true; readonly plan: MemoryDrawPlan }
  | {
      readonly ok: false;
      readonly reason: "invalid-snapshot" | "content-too-long";
    };

export interface MemoryCanvasTextMetrics {
  readonly width: number;
}

export interface MemoryCanvasContext {
  fillStyle: string;
  font: string;
  textBaseline: "top";
  fillRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): MemoryCanvasTextMetrics;
}

function estimatedLines(value: string, charactersPerLine: number) {
  return Math.max(1, Math.ceil(Array.from(value).length / charactersPerLine));
}

function detailLineCount(sections: readonly MemoryDrawSection[]) {
  return sections.reduce(
    (count, section) =>
      count +
      1 +
      section.values.reduce(
        (valueCount, value) => valueCount + estimatedLines(value, 38),
        0,
      ),
    0,
  );
}

export function createMemoryDrawPlan(
  value: unknown,
  messages: MemoryMessages,
  templateId: MemoryTemplateId = MEMORY_TEMPLATE_ID,
): MemoryDrawPlanResult {
  const parsed = parseMemorySnapshot(value);
  if (!parsed.ok) {
    return { ok: false, reason: "invalid-snapshot" };
  }

  const snapshot = parsed.value;
  const sections: MemoryDrawSection[] = [];
  if (snapshot.event.performanceName !== null) {
    sections.push({
      label: messages.card.performanceLabel,
      values: [snapshot.event.performanceName],
    });
  }
  if (snapshot.selected.mode !== null) {
    sections.push({
      label: messages.card.modeLabel,
      values: [messages.card.modes[snapshot.selected.mode.value]],
    });
  }
  if (snapshot.selected.highlights.length > 0) {
    sections.push({
      label: messages.card.highlightsLabel,
      values: snapshot.selected.highlights.map((highlight) => highlight.value),
    });
  }
  if (snapshot.selected.songs.length > 0) {
    sections.push({
      label: messages.card.songsLabel,
      values: snapshot.selected.songs.map(
        (song) => `${song.value.groupName} · ${song.value.title}`,
      ),
    });
  }
  if (snapshot.selected.summary !== null) {
    sections.push({
      label: messages.card.summaryLabel,
      values: [snapshot.selected.summary.value],
    });
  }

  if (
    estimatedLines(snapshot.event.eventName, 24) > 4 ||
    detailLineCount(sections) >
      (templateId === MEMORY_STORY_TEMPLATE_ID ? 28 : MEMORY_DETAIL_LINE_BUDGET)
  ) {
    return { ok: false, reason: "content-too-long" };
  }

  return {
    ok: true,
    plan: {
      templateId,
      ...MEMORY_TEMPLATE_SIZES[templateId],
      groupName: snapshot.event.groupName,
      eventName: snapshot.event.eventName,
      dateLabel: messages.card.dateLabel,
      date: snapshot.event.date,
      nicknameLine:
        snapshot.selected.nickname === null
          ? null
          : messages.card.nickname
              .split("{name}")
              .join(snapshot.selected.nickname.value),
      sections,
      noOptionalDetails: messages.card.noOptionalDetails,
    },
  };
}

function measuredWidth(
  context: Pick<MemoryCanvasContext, "measureText">,
  value: string,
) {
  const width = context.measureText(value).width;
  if (!Number.isFinite(width) || width < 0) {
    throw new Error("Canvas text measurement failed");
  }
  return width;
}

function brandLine(plan: MemoryDrawPlan) {
  return `ATLAS × ${plan.groupName}`;
}

function wrapText(
  context: MemoryCanvasContext,
  value: string,
  maxWidth: number,
): readonly string[] {
  // Keep words intact when they fit. Split only oversized tokens, including
  // unspaced CJK text, at grapheme boundaries rather than inside an emoji.
  const tokens = value.match(/\s+|[^\s]+/gu) ?? [];
  const lines: string[] = [];
  let line = "";
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (const token of tokens) {
    if (measuredWidth(context, line + token) <= maxWidth) {
      line += token;
      continue;
    }
    const word = token.trimStart();
    if (measuredWidth(context, word) <= maxWidth) {
      if (line.trim()) lines.push(line.trimEnd());
      line = "";
    }
    for (const { segment } of segmenter.segment(word)) {
      if (line && measuredWidth(context, line + segment) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += segment;
    }
  }
  if (line.length > 0) {
    lines.push(line.trimEnd());
  }
  return lines.length > 0 ? lines : [""];
}

function drawWrappedText(
  context: MemoryCanvasContext,
  value: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
) {
  let y = startY;
  for (const line of wrapText(context, value, maxWidth)) {
    context.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

interface RequiredLeftLayout {
  readonly eventLines: readonly string[];
  readonly eventBottom: number;
  readonly dateText: string;
  readonly dateY: number;
  readonly nicknameLines: readonly string[];
  readonly nicknameY: number | null;
}

function measureRequiredLeftLayout(
  context: MemoryCanvasContext,
  plan: MemoryDrawPlan,
): RequiredLeftLayout {
  context.font = GROUP_FONT;
  if (measuredWidth(context, brandLine(plan)) > LEFT_COLUMN_MAX_WIDTH) {
    throw new Error("Memory group name exceeds the left column");
  }

  context.font = EVENT_FONT;
  const eventLines = wrapText(context, plan.eventName, LEFT_COLUMN_MAX_WIDTH);
  if (
    eventLines.some(
      (line) => measuredWidth(context, line) > LEFT_COLUMN_MAX_WIDTH,
    )
  ) {
    throw new Error("Memory event title exceeds the left column");
  }

  const eventBottom = EVENT_START_Y + eventLines.length * EVENT_LINE_HEIGHT;
  const dateY = eventBottom + DATE_OFFSET_Y;
  const dateText = `${plan.dateLabel} · ${plan.date}`;
  context.font = DATE_FONT;
  if (
    measuredWidth(context, dateText) > LEFT_COLUMN_MAX_WIDTH ||
    dateY + DATE_TEXT_HEIGHT > LEFT_CONTENT_BOTTOM
  ) {
    throw new Error("Memory date exceeds the left column");
  }

  const nicknameY =
    plan.nicknameLine === null
      ? null
      : dateY + DATE_TEXT_HEIGHT + NICKNAME_OFFSET_Y;
  const nicknameLines =
    plan.nicknameLine === null
      ? []
      : (() => {
          context.font = NICKNAME_FONT;
          return wrapText(context, plan.nicknameLine, LEFT_COLUMN_MAX_WIDTH);
        })();
  if (
    nicknameLines.length > 2 ||
    nicknameLines.some(
      (line) => measuredWidth(context, line) > LEFT_COLUMN_MAX_WIDTH,
    ) ||
    (nicknameY !== null &&
      nicknameY + nicknameLines.length * NICKNAME_LINE_HEIGHT >
        LEFT_CONTENT_BOTTOM)
  ) {
    throw new Error("Memory nickname exceeds the left column");
  }

  return {
    eventLines,
    eventBottom,
    dateText,
    dateY,
    nicknameLines,
    nicknameY,
  };
}

function validateRequiredLeftLayout(
  context: MemoryCanvasContext,
  plan: MemoryDrawPlan,
  layout: RequiredLeftLayout,
) {
  context.font = GROUP_FONT;
  if (measuredWidth(context, brandLine(plan)) > LEFT_COLUMN_MAX_WIDTH) {
    throw new Error("Memory group name changed beyond the left column");
  }

  context.font = EVENT_FONT;
  if (
    layout.eventLines.some(
      (line) => measuredWidth(context, line) > LEFT_COLUMN_MAX_WIDTH,
    )
  ) {
    throw new Error("Memory event layout changed beyond the left column");
  }

  context.font = DATE_FONT;
  if (
    measuredWidth(context, layout.dateText) > LEFT_COLUMN_MAX_WIDTH ||
    layout.dateY + DATE_TEXT_HEIGHT > LEFT_CONTENT_BOTTOM
  ) {
    throw new Error("Memory date changed beyond the left column");
  }

  if (layout.nicknameY !== null) {
    context.font = NICKNAME_FONT;
    if (
      layout.nicknameLines.length > 2 ||
      layout.nicknameLines.some(
        (line) => measuredWidth(context, line) > LEFT_COLUMN_MAX_WIDTH,
      ) ||
      layout.nicknameY + layout.nicknameLines.length * NICKNAME_LINE_HEIGHT >
        LEFT_CONTENT_BOTTOM
    ) {
      throw new Error("Memory nickname changed beyond the left column");
    }
  }
}

function drawTextLines(
  context: MemoryCanvasContext,
  lines: readonly string[],
  x: number,
  startY: number,
  lineHeight: number,
) {
  let y = startY;
  for (const line of lines) {
    context.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function paintMemoryPlan(context: MemoryCanvasContext, plan: MemoryDrawPlan) {
  if (
    plan.templateId === MEMORY_STORY_TEMPLATE_ID &&
    plan.width === MEMORY_TEMPLATE_SIZES[MEMORY_STORY_TEMPLATE_ID].width &&
    plan.height === MEMORY_TEMPLATE_SIZES[MEMORY_STORY_TEMPLATE_ID].height
  ) {
    drawStory(context, plan);
    return;
  }
  if (
    plan.templateId !== MEMORY_TEMPLATE_ID ||
    plan.width !== MEMORY_CANVAS_WIDTH ||
    plan.height !== MEMORY_CANVAS_HEIGHT
  ) {
    throw new Error("Unsupported Memory draw plan");
  }

  // Required fields are laid out using the actual Canvas context. The exact
  // chosen lines and positions are checked again immediately before and after
  // drawing, so changing metrics fail before the canvas can be encoded.
  const requiredLeftLayout = measureRequiredLeftLayout(context, plan);
  validateRequiredLeftLayout(context, plan, requiredLeftLayout);

  context.textBaseline = "top";
  context.fillStyle = "#ff3f72";
  context.fillRect(0, 0, plan.width, plan.height);
  context.fillStyle = "#ffffff";
  context.fillRect(4, 4, plan.width - 8, plan.height - 8);

  context.fillStyle = "#ff2f68";
  context.font = GROUP_FONT;
  context.fillText(brandLine(plan), LEFT_COLUMN_X, 54);

  context.fillStyle = "#201c22";
  context.font = EVENT_FONT;
  const eventBottom = drawTextLines(
    context,
    requiredLeftLayout.eventLines,
    LEFT_COLUMN_X,
    EVENT_START_Y,
    EVENT_LINE_HEIGHT,
  );
  if (eventBottom !== requiredLeftLayout.eventBottom) {
    throw new Error("Memory event layout changed while drawing");
  }

  context.fillStyle = "#6e6670";
  context.font = DATE_FONT;
  context.fillText(
    requiredLeftLayout.dateText,
    LEFT_COLUMN_X,
    requiredLeftLayout.dateY,
  );

  if (requiredLeftLayout.nicknameY !== null) {
    context.fillStyle = "#6e6670";
    context.font = NICKNAME_FONT;
    drawTextLines(
      context,
      requiredLeftLayout.nicknameLines,
      LEFT_COLUMN_X,
      requiredLeftLayout.nicknameY,
      NICKNAME_LINE_HEIGHT,
    );
  }

  validateRequiredLeftLayout(context, plan, requiredLeftLayout);

  context.fillStyle = "#eadfe3";
  context.fillRect(676, 82, 1, 446);

  // Use measured full text in both SVG and PNG. Compact only as much as needed;
  // content that cannot fit at the minimum legible size remains a visible error.
  const detailStyle = [21, 19, 17]
    .map((fontSize) => {
      context.font = `500 ${fontSize}px ${SYSTEM_FONT_STACK}`;
      const lineHeight = fontSize + 7;
      const labelHeight = fontSize === 21 ? 26 : 22;
      const sectionGap = fontSize === 21 ? 12 : 8;
      const valueGap = fontSize === 21 ? 5 : 3;
      const height = plan.sections.reduce(
        (total, section) =>
          total +
          labelHeight +
          sectionGap +
          section.values.reduce(
            (sum, value) =>
              sum +
              wrapText(context, value, 408).length * lineHeight +
              valueGap,
            0,
          ),
        0,
      );
      return {
        fontSize,
        lineHeight,
        labelHeight,
        sectionGap,
        valueGap,
        height,
      };
    })
    .find((style) => style.height <= 426);
  if (!detailStyle) throw new Error("Memory content exceeds the canvas");
  let detailY = 100;
  if (plan.sections.length === 0) {
    context.fillStyle = "#6e6670";
    context.font = `500 22px ${SYSTEM_FONT_STACK}`;
    drawWrappedText(context, plan.noOptionalDetails, 724, detailY, 408, 31);
  } else {
    for (const section of plan.sections) {
      context.fillStyle = "#ff2f68";
      context.font = `700 16px ${SYSTEM_FONT_STACK}`;
      context.fillText(section.label.toUpperCase(), 724, detailY);
      detailY += detailStyle.labelHeight;

      context.fillStyle = "#201c22";
      context.font = `500 ${detailStyle.fontSize}px ${SYSTEM_FONT_STACK}`;
      for (const value of section.values) {
        detailY = drawWrappedText(
          context,
          value,
          724,
          detailY,
          408,
          detailStyle.lineHeight,
        );
        detailY += detailStyle.valueGap;
      }
      detailY += detailStyle.sectionGap;
      if (detailY > 526) {
        throw new Error("Memory content exceeds the canvas");
      }
    }
  }

  context.fillStyle = "#ff2f68";
  context.font = `700 19px ${SYSTEM_FONT_STACK}`;
  context.fillText("ATLAS MEMORY", 984, 568);
}

function drawStory(context: MemoryCanvasContext, plan: MemoryDrawPlan) {
  context.textBaseline = "top";
  context.fillStyle = "#ff3f72";
  context.fillRect(0, 0, plan.width, plan.height);
  context.fillStyle = "#ffffff";
  context.fillRect(4, 4, plan.width - 8, plan.height - 8);
  const x = 88;
  const width = 904;
  let y = 220;
  const text = (
    value: string,
    size: number,
    weight: number,
    color: string,
    lineHeight: number,
  ) => {
    context.font = `${weight} ${size}px ${SYSTEM_FONT_STACK}`;
    context.fillStyle = color;
    const lines = wrapText(context, value, width);
    if (
      lines.some((line) => measuredWidth(context, line) > width) ||
      y + lines.length * lineHeight > 1660
    ) {
      throw new Error("Memory content exceeds the Story canvas");
    }
    y = drawTextLines(context, lines, x, y, lineHeight);
  };
  text(brandLine(plan), 30, 700, "#ff2f68", 40);
  y += 40;
  text(plan.eventName, 64, 700, "#201c22", 76);
  y += 32;
  text(`${plan.dateLabel} · ${plan.date}`, 28, 600, "#6e6670", 38);
  if (plan.nicknameLine !== null) {
    y += 18;
    text(plan.nicknameLine, 28, 700, "#6e6670", 38);
  }
  y += 42;
  context.fillStyle = "#eadfe3";
  context.fillRect(x, y, width, 2);
  y += 42;
  if (!plan.sections.length)
    text(plan.noOptionalDetails, 30, 500, "#6e6670", 42);
  for (const section of plan.sections) {
    text(section.label.toUpperCase(), 22, 700, "#ff2f68", 32);
    y += 8;
    for (const value of section.values) {
      text(value, 30, 500, "#201c22", 40);
      y += 8;
    }
    y += 20;
  }
  context.fillStyle = "#ff2f68";
  context.font = `700 26px ${SYSTEM_FONT_STACK}`;
  context.fillText("ATLAS MEMORY", x, 1720);
}

export type MemoryDrawCommand =
  | {
      readonly kind: "rect";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly color: string;
    }
  | {
      readonly kind: "text";
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly font: string;
      readonly color: string;
      readonly measuredWidth: number;
    };

/** One measured line/coordinate plan consumed by both SVG DOM and PNG. */
export function layoutMemoryPlan(
  context: Pick<MemoryCanvasContext, "font" | "measureText">,
  plan: MemoryDrawPlan,
): readonly MemoryDrawCommand[] {
  const commands: MemoryDrawCommand[] = [];
  const recorder: MemoryCanvasContext = {
    fillStyle: "",
    font: "",
    textBaseline: "top",
    measureText(text) {
      context.font = this.font;
      return context.measureText(text);
    },
    fillRect(x, y, width, height) {
      commands.push({
        kind: "rect",
        x,
        y,
        width,
        height,
        color: this.fillStyle,
      });
    },
    fillText(text, x, y) {
      context.font = this.font;
      const width = measuredWidth(context, text);
      if (x + width > plan.width - 4)
        throw new Error("Memory text exceeds the canvas");
      commands.push({
        kind: "text",
        text,
        x,
        y,
        font: this.font,
        color: this.fillStyle,
        measuredWidth: width,
      });
    },
  };
  paintMemoryPlan(recorder, plan);
  return commands;
}

export function drawMemoryPlan(
  context: MemoryCanvasContext,
  plan: MemoryDrawPlan,
) {
  const commands = layoutMemoryPlan(context, plan);
  context.textBaseline = "top";
  for (const command of commands) {
    context.fillStyle = command.color;
    if (command.kind === "rect") {
      context.fillRect(command.x, command.y, command.width, command.height);
    } else {
      context.font = command.font;
      if (measuredWidth(context, command.text) !== command.measuredWidth)
        throw new Error("Memory font metrics changed");
      context.fillText(command.text, command.x, command.y);
    }
  }
}
