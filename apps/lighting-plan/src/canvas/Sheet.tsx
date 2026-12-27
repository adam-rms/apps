// The sheet a plan is printed on: its border, its title block and the key to its symbols. Drawn
// in the plan's frame like the plan itself (see PlanDrawing.tsx), so it prints as it's shown.
import type { PlanDocument, Point } from "../model";
import { PlanText } from "./PlanDrawing";
import { sheet, type Layout } from "./layout";

const BLOCK_WIDTH = 95;
const ROW = 6;
const KEY_ROW = 11;

const PAPER_SIZES: [string, number, number][] = [
  ["A0", 841, 1189],
  ["A1", 594, 841],
  ["A2", 420, 594],
  ["A3", 297, 420],
  ["A4", 210, 297],
];

/** "A1", or the sheet's size in millimetres if it isn't a standard one. */
export function paperName(widthPaperMm: number, heightPaperMm: number) {
  const short = Math.min(widthPaperMm, heightPaperMm);
  const long = Math.max(widthPaperMm, heightPaperMm);
  const size = PAPER_SIZES.find(
    ([, w, h]) => Math.abs(w - short) < 1 && Math.abs(h - long) < 1,
  );
  return size ? size[0] : `${widthPaperMm} x ${heightPaperMm} mm`;
}

/** What the title block says about scale, such as "1:50 at A1". */
export function scaleText(plan: PlanDocument, layout: Layout) {
  const paper = paperName(plan.page.widthPaperMm, plan.page.heightPaperMm);
  return layout === "schematic"
    ? `Not to scale, ${paper}`
    : `1:${sheet(plan, layout).scale} at ${paper}`;
}

export function Sheet({
  plan,
  layout,
  symbolPrefix,
}: {
  plan: PlanDocument;
  layout: Layout;
  /** The prefix PlanDrawing gave its symbols, so the key can show them. */
  symbolPrefix: string;
}) {
  const { page, info } = plan;
  const { scale, centre, widthMm, heightMm } = sheet(plan, layout);
  const s = (paperMm: number) => paperMm * scale;
  const margin = s(page.marginPaperMm);
  const left = centre.x - widthMm / 2 + margin;
  const right = centre.x + widthMm / 2 - margin;
  const bottom = centre.y - heightMm / 2 + margin;
  const top = centre.y + heightMm / 2 - margin;
  const line = { fill: "#ffffff", stroke: "#000000", strokeWidth: s(0.35) };

  const corner = page.titleBlock.corner;
  const atRight = corner.endsWith("right");
  const atBottom = corner.startsWith("bottom");
  const blockLeft = atRight ? right - s(BLOCK_WIDTH) : left;

  const rows: { label: string; value: string; bold?: boolean }[] = [
    { label: "Show", value: info.show || plan.name, bold: true },
    { label: "Venue", value: info.venue },
    { label: "Designer", value: info.designer },
    { label: "Date", value: info.date },
    { label: "Revision", value: info.revision },
    { label: "Scale", value: scaleText(plan, layout) },
  ].filter((row) => row.value);
  const blockHeight = s(rows.length * ROW + 2);
  const blockBottom = atBottom ? bottom : top - blockHeight;

  const used = new Map<string, number>();
  for (const fixture of plan.fixtures)
    used.set(fixture.typeId, (used.get(fixture.typeId) ?? 0) + 1);
  const key = plan.fixtureTypes.filter((type) => used.has(type.id));
  const keyHeight = s(key.length * KEY_ROW + 8);
  const keyBottom = atBottom
    ? blockBottom + blockHeight
    : blockBottom - keyHeight;

  const text = (at: Point, value: string, size: number, bold?: boolean) => (
    <PlanText at={at} size={s(size)} anchor="start" bold={bold}>
      {value}
    </PlanText>
  );

  return (
    <g>
      <rect
        x={left}
        y={bottom}
        width={right - left}
        height={top - bottom}
        {...line}
        fill="none"
      />
      {page.titleBlock.shown && (
        <g>
          <rect
            x={blockLeft}
            y={blockBottom}
            width={s(BLOCK_WIDTH)}
            height={blockHeight}
            {...line}
          />
          {rows.map((row, i) => {
            const y = blockBottom + blockHeight - s(1 + ROW * (i + 0.5));
            return (
              <g key={row.label}>
                {text({ x: blockLeft + s(2), y }, row.label, 2)}
                {text(
                  { x: blockLeft + s(20), y },
                  row.value,
                  row.bold ? 3.5 : 3,
                  row.bold,
                )}
              </g>
            );
          })}
        </g>
      )}
      {page.keyShown && key.length > 0 && (
        <g>
          <rect
            x={blockLeft}
            y={keyBottom}
            width={s(BLOCK_WIDTH)}
            height={keyHeight}
            {...line}
          />
          {text(
            { x: blockLeft + s(2), y: keyBottom + keyHeight - s(4) },
            "Key",
            3,
            true,
          )}
          {key.map((type, i) => {
            const y = keyBottom + keyHeight - s(8 + KEY_ROW * (i + 0.5));
            return (
              <g key={type.id}>
                <use
                  href={`#${symbolPrefix}${type.id}`}
                  transform={`translate(${blockLeft + s(9)} ${y})`}
                  fill="#ffffff"
                  stroke="#000000"
                />
                {text({ x: blockLeft + s(20), y }, type.name, 2.5)}
                <PlanText
                  at={{ x: blockLeft + s(BLOCK_WIDTH - 2), y }}
                  size={s(2.5)}
                  anchor="end"
                >
                  {String(used.get(type.id))}
                </PlanText>
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
}
