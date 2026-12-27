// Arranging what's selected: grouping, order, mirroring, lining up and spacing out. Like edit.ts,
// each takes a plan and returns a new one.
import {
  uid,
  type Note,
  type PlanDocument,
  type Point,
  type Shape,
} from "../model";
import { moveItems, nearestPosition } from "./edit";
import { boxOf, type Box } from "./geometry";
import {
  fixturePlace,
  positionPath,
  positionsById,
  shapePoints,
  type Layout,
} from "./layout";

const LISTS = [
  "positions",
  "fixtures",
  "shapes",
  "notes",
  "backdrops",
] as const;

/** Applies `change` to every selected thing in every list. */
function mapChosen(
  plan: PlanDocument,
  ids: string[],
  change: <T extends { id: string; groupId: string | null }>(item: T) => T,
): PlanDocument {
  const chosen = new Set(ids);
  const next = { ...plan };
  for (const list of LISTS)
    (next[list] as { id: string; groupId: string | null }[]) = plan[list].map(
      (item) => (chosen.has(item.id) ? change(item) : item),
    );
  return next;
}

/** Makes one group of what's selected, so it's selected and moved as one. */
export function groupItems(plan: PlanDocument, ids: string[]): PlanDocument {
  if (ids.length < 2) return plan;
  const groupId = uid();
  return mapChosen(plan, ids, (item) => ({ ...item, groupId }));
}

export const ungroupItems = (plan: PlanDocument, ids: string[]) =>
  mapChosen(plan, ids, (item) => ({ ...item, groupId: null }));

/**
 * Draws what's selected in front of, or behind, everything else of its kind on its layer. Lists
 * are drawn in order, first at the back.
 */
export function reorderItems(
  plan: PlanDocument,
  ids: string[],
  to: "front" | "back",
): PlanDocument {
  const chosen = new Set(ids);
  const next = { ...plan };
  for (const list of LISTS) {
    const items = plan[list] as { id: string }[];
    if (!items.some((item) => chosen.has(item.id))) continue;
    const picked = items.filter((item) => chosen.has(item.id));
    const rest = items.filter((item) => !chosen.has(item.id));
    (next[list] as { id: string }[]) =
      to === "front" ? [...rest, ...picked] : [...picked, ...rest];
  }
  return next;
}

/** The points that say where one thing is drawn, whatever kind it is. */
export function itemPoints(
  plan: PlanDocument,
  id: string,
  layout: Layout,
): Point[] {
  const position = plan.positions.find((p) => p.id === id);
  if (position) return positionPath(position, layout);
  const fixture = plan.fixtures.find((f) => f.id === id);
  if (fixture) return [fixturePlace(fixture, layout, positionsById(plan)).at];
  const shape = plan.shapes.find((s) => s.id === id);
  if (shape) return shapePoints(shape);
  const note = plan.notes.find((n) => n.id === id);
  if (note) return [note.at];
  const backdrop = plan.backdrops.find((b) => b.id === id);
  if (backdrop)
    return [
      {
        x: backdrop.at.x - backdrop.widthMm / 2,
        y: backdrop.at.y - backdrop.heightMm / 2,
      },
      {
        x: backdrop.at.x + backdrop.widthMm / 2,
        y: backdrop.at.y + backdrop.heightMm / 2,
      },
    ];
  return [];
}

/** The selected things that move by themselves: not fixtures whose position is selected too. */
function movers(plan: PlanDocument, ids: string[], layout: Layout) {
  const chosen = new Set(ids);
  return ids
    .filter((id) => {
      const fixture = plan.fixtures.find((f) => f.id === id);
      return !(fixture?.positionId && chosen.has(fixture.positionId));
    })
    .map((id) => ({ id, box: boxOf(itemPoints(plan, id, layout)) }))
    .filter((item): item is { id: string; box: Box } => item.box !== null);
}

export type Edge = "left" | "centre" | "right" | "top" | "middle" | "bottom";

/** Lines up what's selected by an edge or by its middle. */
export function alignItems(
  plan: PlanDocument,
  ids: string[],
  edge: Edge,
  layout: Layout,
): PlanDocument {
  const items = movers(plan, ids, layout);
  if (items.length < 2) return plan;
  const all = boxOf(
    items.flatMap(({ box }) => [
      { x: box.x0, y: box.y0 },
      { x: box.x1, y: box.y1 },
    ]),
  )!;
  let next = plan;
  for (const { id, box } of items) {
    const delta = { x: 0, y: 0 };
    if (edge === "left") delta.x = all.x0 - box.x0;
    if (edge === "right") delta.x = all.x1 - box.x1;
    if (edge === "centre")
      delta.x = (all.x0 + all.x1) / 2 - (box.x0 + box.x1) / 2;
    if (edge === "bottom") delta.y = all.y0 - box.y0;
    if (edge === "top") delta.y = all.y1 - box.y1;
    if (edge === "middle")
      delta.y = (all.y0 + all.y1) / 2 - (box.y0 + box.y1) / 2;
    next = moveItems(next, [id], delta, layout, 60);
  }
  return next;
}

/** Spaces the middles of what's selected evenly between the first and the last. */
export function distributeItems(
  plan: PlanDocument,
  ids: string[],
  along: "x" | "y",
  layout: Layout,
): PlanDocument {
  const mid = (box: Box) =>
    along === "x" ? (box.x0 + box.x1) / 2 : (box.y0 + box.y1) / 2;
  const items = movers(plan, ids, layout).sort(
    (a, b) => mid(a.box) - mid(b.box),
  );
  if (items.length < 3) return plan;
  const first = mid(items[0].box);
  const step = (mid(items[items.length - 1].box) - first) / (items.length - 1);
  let next = plan;
  items.forEach(({ id, box }, i) => {
    const by = first + step * i - mid(box);
    next = moveItems(
      next,
      [id],
      along === "x" ? { x: by, y: 0 } : { x: 0, y: by },
      layout,
      60,
    );
  });
  return next;
}

const flip = (p: Point): Point => ({ x: -p.x || 0, y: p.y });
const flipAlign = (align: Note["align"]): Note["align"] =>
  align === "left" ? "right" : align === "right" ? "left" : align;

/**
 * Mirrors what's selected across the centre line, turning each thing the other way. A fixture
 * on a mirrored position stays on it. Freeform paths and backdrops aren't mirrored.
 */
export function mirrorItems(
  plan: PlanDocument,
  ids: string[],
  layout: Layout,
): PlanDocument {
  const chosen = new Set(ids);
  const before = positionsById(plan);
  const positions = plan.positions.map((position) => {
    if (!chosen.has(position.id)) return position;
    return layout === "scaled"
      ? { ...position, path: position.path.map(flip) }
      : {
          ...position,
          schematic: { path: positionPath(position, layout).map(flip) },
        };
  });
  const next = { ...plan, positions };
  return {
    ...next,
    fixtures: plan.fixtures.map((fixture) => {
      const carried =
        fixture.positionId !== null && chosen.has(fixture.positionId);
      if (!chosen.has(fixture.id) && !carried) return fixture;
      if (layout === "scaled") {
        const at = flip(fixture.at);
        return {
          ...fixture,
          at,
          rotation: -fixture.rotation || 0,
          positionId: carried
            ? fixture.positionId
            : (nearestPosition(next, at, layout, 60)?.position.id ?? null),
        };
      }
      // A fixture worked out from its position follows the mirrored line by itself.
      if (carried && !fixture.schematic) return fixture;
      const drawn = fixturePlace(fixture, layout, before);
      return {
        ...fixture,
        schematic: { at: flip(drawn.at), rotation: -drawn.rotation || 0 },
      };
    }),
    shapes: plan.shapes.map((shape) => {
      if (!chosen.has(shape.id)) return shape;
      if (shape.kind === "polyline")
        return { ...shape, points: shape.points.map(flip) };
      if (shape.kind === "path") return shape;
      if (shape.kind === "dimension")
        return {
          ...shape,
          from: shape.fromRef ? shape.from : flip(shape.from),
          to: shape.toRef ? shape.to : flip(shape.to),
        };
      return {
        ...shape,
        at: flip(shape.at),
        rotation: -shape.rotation || 0,
      };
    }),
    notes: plan.notes.map((note) =>
      chosen.has(note.id)
        ? {
            ...note,
            at: flip(note.at),
            rotation: -note.rotation || 0,
            align: flipAlign(note.align),
          }
        : note,
    ),
  };
}

/**
 * Where a dimension's two ends are now: on the things they're fixed to, where those are still
 * on the plan, or where they were left.
 */
export function dimensionEnds(
  plan: PlanDocument,
  shape: Extract<Shape, { kind: "dimension" }>,
  layout: Layout,
): { from: Point; to: Point } {
  const end = (ref: typeof shape.fromRef, fallback: Point) =>
    (ref && itemPoints(plan, ref.id, layout)[ref.point]) || fallback;
  return {
    from: end(shape.fromRef, shape.from),
    to: end(shape.toRef, shape.to),
  };
}

/** The dimensions on a plan with their ends where they are now. */
export function withDimensionEnds(
  plan: PlanDocument,
  layout: Layout,
): PlanDocument["shapes"] {
  if (!plan.shapes.some((shape) => shape.kind === "dimension"))
    return plan.shapes;
  return plan.shapes.map((shape) =>
    shape.kind === "dimension"
      ? { ...shape, ...dimensionEnds(plan, shape, layout) }
      : shape,
  );
}

/**
 * The point of some fixture, position or shape within `tolerance` of `point`, for fixing a
 * dimension's end to. Dimensions themselves aren't offered, nor is `not`.
 */
export function anchorNear(
  plan: PlanDocument,
  point: Point,
  layout: Layout,
  tolerance: number,
  not?: string,
): { ref: { id: string; point: number }; at: Point } | null {
  let best: { ref: { id: string; point: number }; at: Point } | null = null;
  let gap = tolerance;
  const offer = (id: string) => {
    if (id === not) return;
    itemPoints(plan, id, layout).forEach((at, index) => {
      const far = Math.hypot(at.x - point.x, at.y - point.y);
      if (far <= gap) {
        gap = far;
        best = { ref: { id, point: index }, at };
      }
    });
  };
  for (const fixture of plan.fixtures) offer(fixture.id);
  for (const position of plan.positions) offer(position.id);
  for (const shape of plan.shapes)
    if (shape.kind !== "dimension") offer(shape.id);
  return best;
}
