// Where things are drawn in each of a plan's two layouts. This is the only file that knows how
// the scaled and schematic places are stored, so the rest of the canvas asks it instead of
// reading `at`, `path` and `schematic` itself.
import type { Fixture, PlanDocument, Point, Position, Shape } from "../model";
import { add, place, project, rotate } from "./geometry";

export type Layout = "scaled" | "schematic";

/** A position's line in a layout. */
export const positionPath = (position: Position, layout: Layout): Point[] =>
  layout === "schematic" && position.schematic
    ? position.schematic.path
    : position.path;

/**
 * Where a fixture is drawn in a layout. In the schematic layout a fixture on a position sits as
 * far along its position's schematic line, and as far to the side, as it really is on the real
 * one, and turns with the line.
 */
export function fixturePlace(
  fixture: Fixture,
  layout: Layout,
  positions: Map<string, Position>,
): { at: Point; rotation: number } {
  if (layout === "scaled")
    return { at: fixture.at, rotation: fixture.rotation };
  if (fixture.schematic) return fixture.schematic;
  const position = fixture.positionId
    ? positions.get(fixture.positionId)
    : undefined;
  if (!position?.schematic)
    return { at: fixture.at, rotation: fixture.rotation };
  const real = project(position.path, fixture.at);
  const drawn = place(position.schematic.path, real.along, real.side);
  return {
    at: drawn.point,
    rotation: fixture.rotation + drawn.angle - real.angle,
  };
}

export const positionsById = (plan: PlanDocument) =>
  new Map(plan.positions.map((position) => [position.id, position]));

/** Whether a shape, note or backdrop is drawn in a layout. */
export const shownIn = (item: { shownIn: "both" | Layout }, layout: Layout) =>
  item.shownIn === "both" || item.shownIn === layout;

/** The scale and centre of the sheet for a layout. */
export function sheet(plan: PlanDocument, layout: Layout) {
  const { page } = plan;
  const own = layout === "schematic" ? page.schematic : null;
  return {
    scale: own?.scale ?? page.scale,
    centre: own?.centre ?? page.centre,
    widthMm: page.widthPaperMm * (own?.scale ?? page.scale),
    heightMm: page.heightPaperMm * (own?.scale ?? page.scale),
  };
}

/** The points that say where a shape is, for selecting it and for fitting the view. */
export function shapePoints(shape: Shape): Point[] {
  switch (shape.kind) {
    case "polyline":
      return shape.points;
    case "rectangle":
    case "ellipse": {
      const w =
        shape.kind === "rectangle" ? shape.widthMm / 2 : shape.radiusXMm;
      const h =
        shape.kind === "rectangle" ? shape.heightMm / 2 : shape.radiusYMm;
      return [
        { x: -w, y: -h },
        { x: w, y: -h },
        { x: w, y: h },
        { x: -w, y: h },
      ].map((corner) => add(shape.at, rotate(corner, shape.rotation)));
    }
    case "dimension":
      return [shape.from, shape.to];
    case "path":
      return [];
  }
}

/** Everything drawn in a layout, as points: enough to fit the view round a plan. */
export function planPoints(plan: PlanDocument, layout: Layout): Point[] {
  const positions = positionsById(plan);
  return [
    ...plan.positions.flatMap((position) => positionPath(position, layout)),
    ...plan.fixtures.map(
      (fixture) => fixturePlace(fixture, layout, positions).at,
    ),
    ...plan.shapes
      .filter((shape) => shownIn(shape, layout))
      .flatMap(shapePoints),
    ...plan.notes.filter((note) => shownIn(note, layout)).map((n) => n.at),
  ];
}
