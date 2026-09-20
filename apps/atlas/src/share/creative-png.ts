export interface CreativeShareBlock {
  readonly heading: string;
  readonly text: string;
}
export interface CreativeShareSnapshot {
  readonly version: 1;
  readonly heading: string;
  readonly sources: readonly string[];
  readonly blocks: readonly CreativeShareBlock[];
  readonly publicSummary: string;
}

/** Explicit projection: local ids, private unselected fields and revisions have no output path. */
export function createCreativeShareSnapshot(
  heading: string,
  sources: readonly string[],
  blocks: readonly CreativeShareBlock[],
  selected: readonly number[],
  includeSources: boolean,
  publicSummary: string,
): CreativeShareSnapshot {
  if (
    heading.length > 120 ||
    publicSummary.length > 2000 ||
    selected.some((index) => !Number.isInteger(index) || !blocks[index]) ||
    new Set(selected).size !== selected.length
  )
    throw new Error("Invalid disclosure");
  return {
    version: 1,
    heading,
    sources: includeSources ? sources.map((source) => String(source)) : [],
    blocks: selected.map((index) => ({
      heading: blocks[index].heading,
      text: blocks[index].text,
    })),
    publicSummary: publicSummary.trim(),
  };
}
export interface CreativeDrawLine {
  text: string;
  y: number;
  size: number;
  weight: number;
}
export function creativeDrawPlan(
  snapshot: CreativeShareSnapshot,
  measure: (text: string, size: number, weight: number) => number,
) {
  const lines: CreativeDrawLine[] = [];
  let y = 80;
  function paragraph(text: string, size: number, weight: number) {
    for (const paragraph of text.split(/\r?\n/)) {
      let line = "";
      const graphemes =
        typeof Intl.Segmenter === "function"
          ? Array.from(
              new Intl.Segmenter(undefined, {
                granularity: "grapheme",
              }).segment(paragraph),
              (part) => part.segment,
            )
          : Array.from(paragraph);
      for (const grapheme of graphemes) {
        if (line && measure(line + grapheme, size, weight) > 944) {
          lines.push({ text: line, y, size, weight });
          y += size * 1.55;
          line = "";
        }
        line += grapheme;
      }
      lines.push({ text: line, y, size, weight });
      y += size * 1.55;
    }
    y += 22;
  }
  paragraph(snapshot.heading, 46, 700);
  for (const source of snapshot.sources) paragraph(source, 28, 500);
  for (const block of snapshot.blocks) {
    paragraph(block.heading, 30, 700);
    paragraph(block.text, 28, 400);
  }
  if (snapshot.publicSummary) paragraph(snapshot.publicSummary, 30, 400);
  paragraph("ATLAS", 22, 600);
  if (y > 16000) throw new Error("Image is too tall; select less text");
  return { width: 1080, height: Math.max(630, Math.ceil(y + 48)), lines };
}
export async function generateCreativePng(
  snapshot: CreativeShareSnapshot,
  dark: boolean,
): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  const font = (size: number, weight: number) =>
    `${weight} ${size}px system-ui, sans-serif`;
  const plan = creativeDrawPlan(snapshot, (text, size, weight) => {
    context.font = font(size, weight);
    return context.measureText(text).width;
  });
  canvas.width = plan.width;
  canvas.height = plan.height;
  context.fillStyle = dark ? "#161a20" : "#fcfaf7";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = dark ? "#f5f2ed" : "#202936";
  context.textBaseline = "top";
  for (const line of plan.lines) {
    context.font = font(line.size, line.weight);
    context.fillText(line.text, 68, line.y);
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("PNG generation failed")),
      "image/png",
    ),
  );
}
