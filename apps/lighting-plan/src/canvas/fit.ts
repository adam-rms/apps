// Fitting the sheet to what's drawn: where the sheet sits over the plan, and at what scale, so
// that everything is inside its border and clear of the title block.
import type { PlanDocument, Point } from "../model";
import { symbolReach } from "./labels";
import {
  fixturePlace,
  planPoints,
  positionsById,
  sheet,
  type Layout,
} from "./layout";
import { titleBlockPaperSize } from "./Sheet";
import { planTexts, textCorners } from "./texts";

/** The scales a sheet is fitted to, largest drawing first. */
export const SCALES = [10, 20, 25, 50, 75, 100, 200];

/** The box round everything drawn in a layout, text and symbols included, or null if empty. */
export function drawnBox(plan: PlanDocument, layout: Layout) {
  const positions = positionsById(plan);
  const types = new Map(plan.fixtureTypes.map((type) => [type.id, type]));
  const points: Point[] = [
    ...planPoints(plan, layout),
    ...planTexts(plan, layout).flatMap(textCorners),
    // A fixture reaches no further than its symbol's longest side, whichever way it's turned.
    ...plan.fixtures.flatMap((fixture) => {
      const type = types.get(fixture.typeId);
      if (!type) return [];
      const { front, back, side } = symbolReach(type);
      const reach = Math.hypot(Math.max(front, back), side);
      const { at } = fixturePlace(fixture, layout, positions);
      return [
        { x: at.x - reach, y: at.y - reach },
        { x: at.x + reach, y: at.y + reach },
      ];
    }),
  ];
  if (!points.length) return null;
  return {
    x0: Math.min(...points.map((p) => p.x)),
    y0: Math.min(...points.map((p) => p.y)),
    x1: Math.max(...points.map((p) => p.x)),
    y1: Math.max(...points.map((p) => p.y)),
  };
}

/**
 * The plan with its sheet moved and scaled so the whole drawing is inside the border, at the
 * largest of the usual scales that fits. Room is left for the title block and key, beside the
 * drawing or below it, whichever leaves the drawing larger. A drawing too big for 1:200 is
 * centred at 1:200.
 */
export function fitSheet(plan: PlanDocument, layout: Layout): PlanDocument {
  const box = drawnBox(plan, layout);
  if (!box) return plan;
  const { page } = plan;
  const frameWidth = page.widthPaperMm - 2 * page.marginPaperMm;
  const frameHeight = page.heightPaperMm - 2 * page.marginPaperMm;
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  const corner = page.titleBlock.corner;
  const gap = 5;

  let best: { scale: number; centre: Point } | null = null;
  for (const scale of SCALES) {
    const block = titleBlockPaperSize(plan, scale);
    // Where the drawing may go: all the frame, or the frame less a column or a strip.
    const rooms =
      block.width === 0
        ? [{ w: frameWidth, h: frameHeight, dx: 0, dy: 0 }]
        : [
            {
              w: frameWidth - block.width - gap,
              h: frameHeight,
              dx:
                ((block.width + gap) / 2) * (corner.endsWith("right") ? 1 : -1),
              dy: 0,
            },
            {
              w: frameWidth,
              h: frameHeight - block.height - gap,
              dx: 0,
              dy:
                ((block.height + gap) / 2) *
                (corner.startsWith("bottom") ? -1 : 1),
            },
          ];
    const room = rooms.find(
      (room) => width <= room.w * scale && height <= room.h * scale,
    );
    if (!room && scale !== SCALES[SCALES.length - 1]) continue;
    const { dx, dy } = room ?? { dx: 0, dy: 0 };
    // The sheet's centre is moved away from the drawing's by half of what the block takes.
    best = {
      scale,
      centre: {
        x: (box.x0 + box.x1) / 2 + dx * scale,
        y: (box.y0 + box.y1) / 2 + dy * scale,
      },
    };
    break;
  }
  if (!best) return plan;
  const own = layout === "schematic";
  return {
    ...plan,
    page: own
      ? { ...page, schematic: best }
      : { ...page, scale: best.scale, centre: best.centre },
  };
}

/** Whether anything drawn in a layout is outside the sheet's border. */
export function outsideBorder(plan: PlanDocument, layout: Layout): boolean {
  const box = drawnBox(plan, layout);
  if (!box) return false;
  const { scale, centre, widthMm, heightMm } = sheet(plan, layout);
  const margin = plan.page.marginPaperMm * scale;
  return (
    box.x0 < centre.x - widthMm / 2 + margin ||
    box.x1 > centre.x + widthMm / 2 - margin ||
    box.y0 < centre.y - heightMm / 2 + margin ||
    box.y1 > centre.y + heightMm / 2 - margin
  );
}
