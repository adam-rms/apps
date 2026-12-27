// The plan as an SVG string, made from the same drawing the editor shows and prints
// (../../canvas/PlanDrawing.tsx and Sheet.tsx), with an optional grid of coordinates over it so
// whoever looks at the picture can say where things are.
import { renderToStaticMarkup } from "react-dom/server.edge";
import type { PlanDocument, Point } from "../../model";
import { PlanDrawing, PlanText, planTransform } from "../../canvas/PlanDrawing";
import { Sheet } from "../../canvas/Sheet";
import { sheet, type Layout } from "../../canvas/layout";
import type { Box } from "../../canvas/geometry";

export interface PictureView {
  layout: Layout;
  /** The part of the plan to show, in its millimetres. Without one, the whole sheet. */
  area?: Box;
  /** Lines every metre or so, with their coordinates in metres round the edge. */
  grid: boolean;
}

const GRID = "#8fb4d9";
const AXIS = "#d9480f";

/** A step for grid lines that gives no more than about 30 across the view. */
function gridStep(span: number) {
  for (const step of [500, 1000, 2000, 5000, 10_000, 20_000, 50_000])
    if (span / step <= 30) return step;
  return 100_000;
}

const metres = (mm: number) => String(Number((mm / 1000).toFixed(2)));

function Grid({ box }: { box: Box }) {
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  const step = gridStep(Math.max(width, height));
  const size = Math.max(width, height) * 0.011;
  const thin = size * 0.05;
  const lines: React.ReactNode[] = [];
  const text = (
    key: string,
    at: Point,
    label: string,
    colour: string,
    anchor: "start" | "middle" | "end" = "middle",
  ) => (
    <PlanText key={key} at={at} size={size} colour={colour} anchor={anchor}>
      {label}
    </PlanText>
  );
  for (let x = Math.ceil(box.x0 / step) * step; x <= box.x1; x += step) {
    const axis = x === 0;
    lines.push(
      <line
        key={`x${x}`}
        x1={x}
        y1={box.y0}
        x2={x}
        y2={box.y1}
        stroke={axis ? AXIS : GRID}
        strokeWidth={axis ? thin * 2.5 : thin}
        strokeDasharray={axis ? `${size} ${size * 0.5}` : undefined}
      />,
    );
    // Clear of the corner, where the y labels are.
    if (x - box.x0 > size * 3)
      lines.push(
        text(
          `xt${x}`,
          { x, y: box.y0 + size },
          metres(x),
          axis ? AXIS : "#33618f",
        ),
      );
    if (axis)
      lines.push(
        text(
          "centre",
          { x: size * 0.6, y: box.y1 - size * 1.2 },
          "centre line (x 0)",
          AXIS,
          "start",
        ),
      );
  }
  for (let y = Math.ceil(box.y0 / step) * step; y <= box.y1; y += step) {
    const axis = y === 0;
    lines.push(
      <line
        key={`y${y}`}
        x1={box.x0}
        y1={y}
        x2={box.x1}
        y2={y}
        stroke={axis ? AXIS : GRID}
        strokeWidth={axis ? thin * 2.5 : thin}
        strokeDasharray={axis ? `${size} ${size * 0.5}` : undefined}
      />,
      text(
        `yt${y}`,
        { x: box.x0 + size * 1.6, y: y + size * 0.7 },
        metres(y),
        axis ? AXIS : "#33618f",
      ),
    );
    if (axis)
      lines.push(
        text(
          "setting",
          { x: box.x0 + size * 4, y: size * 0.8 },
          "setting line (y 0)",
          AXIS,
          "start",
        ),
      );
  }
  return <g>{lines}</g>;
}

/** The view's SVG, and the part of the plan it shows. */
export function planSvg(
  plan: PlanDocument,
  view: PictureView,
): { svg: string; box: Box } {
  const { centre, widthMm, heightMm } = sheet(plan, view.layout);
  const whole: Box = {
    x0: centre.x - widthMm / 2,
    y0: centre.y - heightMm / 2,
    x1: centre.x + widthMm / 2,
    y1: centre.y + heightMm / 2,
  };
  const box = view.area ?? whole;
  const prefix = "p-";
  const svg = renderToStaticMarkup(
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${box.x0} ${-box.y1} ${box.x1 - box.x0} ${box.y1 - box.y0}`}
    >
      <g transform={planTransform}>
        {view.grid && <Grid box={box} />}
        <PlanDrawing plan={plan} layout={view.layout} idPrefix={prefix} print />
        {!view.area && (
          <Sheet
            plan={plan}
            layout={view.layout}
            symbolPrefix={`${prefix}symbol-`}
          />
        )}
      </g>
    </svg>,
  );
  return { svg, box };
}
