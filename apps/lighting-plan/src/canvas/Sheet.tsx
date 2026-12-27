// The sheet a plan is printed on: its border, its title block and the key to its symbols. Drawn
// in the plan's frame like the plan itself (see PlanDrawing.tsx), so it prints as it's shown.
import type { PlanDocument, Point } from "../model";
import { PlanText } from "./PlanDrawing";
import { FIELD_NAMES, symbolReach } from "./labels";
import { sheet, type Layout } from "./layout";

const BLOCK_WIDTH = 95;
const ROW = 6;
const KEY_ROW = 11;
const LOGO_ROW = 22;

const PAPER_SIZES: [string, number, number][] = [
  ["A0", 841, 1189],
  ["A1", 594, 841],
  ["A2", 420, 594],
  ["A3", 297, 420],
  ["A4", 210, 297],
];

/**
 * How much of the sheet the title block and the key above or below it take, in millimetres on
 * paper, at a scale. Nothing if neither is shown. Rows that are only sometimes filled, such as
 * the sheet number, are all counted, so this is never too small.
 */
export function titleBlockPaperSize(plan: PlanDocument, scale: number) {
  const { page, info } = plan;
  let height = 0;
  if (page.titleBlock.shown) {
    const rows =
      3 +
      [info.title, info.venue, info.designer, info.date, info.revision].filter(
        Boolean,
      ).length;
    height += rows * ROW + 2 + (page.titleBlock.logoFileUuid ? LOGO_ROW : 0);
  }
  if (page.keyShown) {
    const used = new Map<string, number>();
    for (const fixture of plan.fixtures)
      used.set(fixture.typeId, (used.get(fixture.typeId) ?? 0) + 1);
    const key = plan.fixtureTypes.filter((type) => used.has(type.id));
    const sample = [...key]
      .filter((type) => type.labels.length)
      .sort((a, b) => used.get(b.id)! - used.get(a.id)!)[0];
    const reach = sample && symbolReach(sample);
    const offsets = sample?.labels.map((slot) => slot.offset) ?? [];
    const sampleHeight = sample
      ? (Math.max(reach!.front, ...offsets.map((o) => o.y)) +
          Math.max(reach!.back, ...offsets.map((o) => -o.y))) /
          scale +
        12
      : 0;
    height += key.length * KEY_ROW + 8 + sampleHeight;
  }
  return height ? { width: BLOCK_WIDTH, height } : { width: 0, height: 0 };
}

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
  images = {},
  number,
}: {
  /** Which sheet of the plan this is, such as "2 of 3". Left off a plan with one sheet. */
  number?: string;
  /** Pictures by file UUID, as `data:` addresses, for the title block's logo. */
  images?: Readonly<Record<string, string>>;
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
    { label: "Drawing", value: info.title },
    { label: "Venue", value: info.venue },
    { label: "Designer", value: info.designer },
    { label: "Date", value: info.date },
    { label: "Revision", value: info.revision },
    { label: "Scale", value: scaleText(plan, layout) },
    { label: "Sheet", value: number ?? "" },
  ].filter((row) => row.value);
  const logo = page.titleBlock.logoFileUuid
    ? images[page.titleBlock.logoFileUuid]
    : undefined;
  const logoHeight = logo ? s(LOGO_ROW) : 0;
  const blockHeight = s(rows.length * ROW + 2) + logoHeight;
  const blockBottom = atBottom ? bottom : top - blockHeight;

  const used = new Map<string, number>();
  for (const fixture of plan.fixtures)
    used.set(fixture.typeId, (used.get(fixture.typeId) ?? 0) + 1);
  const key = plan.fixtureTypes.filter((type) => used.has(type.id));
  // A sample of the most used type, with each label's name written where that label prints.
  const sample = [...key]
    .filter((type) => type.labels.length)
    .sort((a, b) => used.get(b.id)! - used.get(a.id)!)[0];
  const reach = sample && symbolReach(sample);
  const offsets = sample?.labels.map((slot) => slot.offset) ?? [];
  const sampleTop = Math.max(reach?.front ?? 0, ...offsets.map((o) => o.y));
  const sampleBottom = Math.max(reach?.back ?? 0, ...offsets.map((o) => -o.y));
  const sampleHeight = sample ? sampleTop + sampleBottom + s(12) : 0;
  const keyHeight = s(key.length * KEY_ROW + 8) + sampleHeight;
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
          {logo && (
            // Drawn in a group flipped back upright, as text is.
            <g
              transform={`translate(${blockLeft + s(2)} ${blockBottom + blockHeight - s(2)}) scale(1 -1)`}
            >
              <image
                href={logo}
                x={0}
                y={0}
                width={s(BLOCK_WIDTH - 4)}
                height={s(LOGO_ROW - 3)}
                preserveAspectRatio="xMidYMid meet"
              />
            </g>
          )}
          {rows.map((row, i) => {
            const y =
              blockBottom + blockHeight - logoHeight - s(1 + ROW * (i + 0.5));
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
            // A long symbol, such as a batten, is drawn smaller so it stays in its column.
            const size = symbolReach(type);
            const fit = Math.min(
              1,
              s(14) / Math.max(2 * size.side, 1),
              s(KEY_ROW - 2) / Math.max(size.front + size.back, 1),
            );
            const lift = ((size.front - size.back) / 2) * fit;
            return (
              <g key={type.id}>
                <use
                  href={`#${symbolPrefix}${type.id}`}
                  transform={`translate(${blockLeft + s(9)} ${y - lift}) scale(${fit})`}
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
          {sample && (
            <g>
              {text(
                { x: blockLeft + s(2), y: keyBottom + sampleHeight - s(4) },
                "Labels",
                3,
                true,
              )}
              <use
                href={`#${symbolPrefix}${sample.id}`}
                transform={`translate(${blockLeft + s(BLOCK_WIDTH / 2)} ${keyBottom + sampleBottom + s(3)})`}
                fill="#ffffff"
                stroke="#000000"
              />
              {sample.labels.map((slot) => (
                <PlanText
                  key={slot.field}
                  at={{
                    x: blockLeft + s(BLOCK_WIDTH / 2) + slot.offset.x,
                    y: keyBottom + sampleBottom + s(3) + slot.offset.y,
                  }}
                  size={s(2)}
                >
                  {FIELD_NAMES[slot.field]}
                </PlanText>
              ))}
            </g>
          )}
        </g>
      )}
    </g>
  );
}
