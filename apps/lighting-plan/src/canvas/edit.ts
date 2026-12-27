// Changes to a plan made on the canvas. Each takes a plan and returns a new one, leaving the old
// one as it was, so undo is just keeping the old one.
import {
  uid,
  type Backdrop,
  type Fixture,
  type Note,
  type PlanDocument,
  type Point,
  type Position,
  type Shape,
} from "../model";
import { add, project, type OnPath } from "./geometry";
import {
  fixturePlace,
  positionPath,
  positionsById,
  type Layout,
} from "./layout";

const move = (delta: Point) => (p: Point) => add(p, delta);

/** Every id selected along with `ids`: the rest of each one's group. */
export function withGroups(plan: PlanDocument, ids: string[]): string[] {
  const all = [
    ...plan.positions,
    ...plan.fixtures,
    ...plan.shapes,
    ...plan.notes,
    ...plan.backdrops,
  ];
  const chosen = new Set(ids);
  const groups = new Set(
    all
      .filter((item) => chosen.has(item.id) && item.groupId)
      .map((item) => item.groupId),
  );
  if (!groups.size) return ids;
  return all
    .filter((item) => chosen.has(item.id) || groups.has(item.groupId))
    .map((item) => item.id);
}

/** The ids of everything on a layer that can be changed: shown and not locked. */
export function editableIds(plan: PlanDocument): Set<string> {
  const open = new Set(
    plan.layers
      .filter((layer) => layer.visible && !layer.locked)
      .map((layer) => layer.id),
  );
  return new Set(
    [
      ...plan.positions,
      ...plan.fixtures,
      ...plan.shapes,
      ...plan.notes,
      ...plan.backdrops,
    ]
      .filter((item) => open.has(item.layerId))
      .map((item) => item.id),
  );
}

/**
 * Moves absolute SVG path data. Relative commands don't change when a path moves, apart from a
 * leading `m`, which SVG reads as absolute.
 */
export function movePathData(d: string, delta: Point): string {
  let first = true;
  return d.replace(
    /([a-zA-Z])([^a-zA-Z]*)/g,
    (_, command: string, rest: string) => {
      const numbers = rest.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number);
      const absolute = command === command.toUpperCase() || first;
      first = false;
      if (!numbers?.length || !absolute) return command + rest;
      const kind = command.toUpperCase();
      const moved = numbers.map((n, i) => {
        if (kind === "H") return n + delta.x;
        if (kind === "V") return n + delta.y;
        if (kind === "A") {
          const part = i % 7;
          return part === 5 ? n + delta.x : part === 6 ? n + delta.y : n;
        }
        return i % 2 === 0 ? n + delta.x : n + delta.y;
      });
      return `${command}${moved.join(" ")}`;
    },
  );
}

function moveShape(shape: Shape, delta: Point): Shape {
  switch (shape.kind) {
    case "polyline":
      return { ...shape, points: shape.points.map(move(delta)) };
    case "rectangle":
    case "ellipse":
      return { ...shape, at: add(shape.at, delta) };
    case "dimension":
      // An end fixed to something stays with it.
      return {
        ...shape,
        from: shape.fromRef ? shape.from : add(shape.from, delta),
        to: shape.toRef ? shape.to : add(shape.to, delta),
      };
    case "path":
      return { ...shape, d: movePathData(shape.d, delta) };
  }
}

/** The nearest position to a point in a layout, if one is within `tolerance`. */
export function nearestPosition(
  plan: PlanDocument,
  point: Point,
  layout: Layout,
  tolerance: number,
  among?: Set<string>,
): { position: Position; on: OnPath } | null {
  let best: { position: Position; on: OnPath; gap: number } | null = null;
  for (const position of plan.positions) {
    if (among && !among.has(position.id)) continue;
    const path = positionPath(position, layout);
    const on = project(path, point);
    // Past the end of a bar isn't on it.
    const gap = Math.hypot(point.x - on.point.x, point.y - on.point.y);
    if (gap <= tolerance && (!best || gap < best.gap))
      best = { position, on, gap };
  }
  return best && { position: best.position, on: best.on };
}

/**
 * Moves what's selected by `delta` in a layout.
 *
 * A position takes its fixtures with it. In the scaled layout a moved fixture hangs on whatever
 * position it's dropped on, within `attachWithin`, or on none. One on a boom, or any position at
 * one point, is drawn beside it and never on it, so it stays on it unless it's dropped on
 * another position or carried further than `leaveBeyond` from it. In the schematic layout only the
 * schematic places change: nothing moves in the real world.
 */
export function moveItems(
  plan: PlanDocument,
  ids: string[],
  delta: Point,
  layout: Layout,
  attachWithin = 0,
  leaveBeyond = Infinity,
): PlanDocument {
  if (!delta.x && !delta.y) return plan;
  const chosen = new Set(ids);
  const before = positionsById(plan);
  const movedPositions = new Set(
    plan.positions.filter((p) => chosen.has(p.id)).map((p) => p.id),
  );

  const positions = plan.positions.map((position) => {
    if (!chosen.has(position.id)) return position;
    return layout === "scaled"
      ? { ...position, path: position.path.map(move(delta)) }
      : {
          ...position,
          schematic: {
            path: positionPath(position, layout).map(move(delta)),
          },
        };
  });
  const next = { ...plan, positions };

  const fixtures = plan.fixtures.map((fixture): Fixture => {
    const carried =
      fixture.positionId !== null && movedPositions.has(fixture.positionId);
    if (layout === "scaled") {
      if (carried) return { ...fixture, at: add(fixture.at, delta) };
      if (!chosen.has(fixture.id)) return fixture;
      const at = add(fixture.at, delta);
      const hung = nearestPosition(next, at, layout, attachWithin);
      if (hung) return { ...fixture, at, positionId: hung.position.id };
      const was = fixture.positionId ? before.get(fixture.positionId) : null;
      const stays =
        was?.path.length === 1 &&
        Math.hypot(at.x - was.path[0].x, at.y - was.path[0].y) <= leaveBeyond;
      return { ...fixture, at, positionId: stays ? was.id : null };
    }
    // A fixture worked out from its position follows it without being touched.
    if (carried && !fixture.schematic) return fixture;
    if (!carried && !chosen.has(fixture.id)) return fixture;
    const drawn = fixturePlace(fixture, layout, before);
    return {
      ...fixture,
      schematic: { at: add(drawn.at, delta), rotation: drawn.rotation },
    };
  });

  return {
    ...next,
    fixtures,
    shapes: plan.shapes.map((shape) =>
      chosen.has(shape.id) ? moveShape(shape, delta) : shape,
    ),
    notes: plan.notes.map((note) =>
      chosen.has(note.id) ? { ...note, at: add(note.at, delta) } : note,
    ),
    backdrops: plan.backdrops.map((backdrop) =>
      chosen.has(backdrop.id)
        ? { ...backdrop, at: add(backdrop.at, delta) }
        : backdrop,
    ),
  };
}

/** Turns each selected thing about its own centre. Positions and lines don't turn. */
export function rotateItems(
  plan: PlanDocument,
  ids: string[],
  degrees: number,
  layout: Layout,
): PlanDocument {
  const chosen = new Set(ids);
  const positions = positionsById(plan);
  return {
    ...plan,
    fixtures: plan.fixtures.map((fixture) => {
      if (!chosen.has(fixture.id)) return fixture;
      if (layout === "scaled")
        return { ...fixture, rotation: fixture.rotation + degrees };
      const drawn = fixturePlace(fixture, layout, positions);
      return {
        ...fixture,
        schematic: { at: drawn.at, rotation: drawn.rotation + degrees },
      };
    }),
    shapes: plan.shapes.map((shape) =>
      chosen.has(shape.id) &&
      (shape.kind === "rectangle" || shape.kind === "ellipse")
        ? { ...shape, rotation: shape.rotation + degrees }
        : shape,
    ),
    notes: plan.notes.map((note) =>
      chosen.has(note.id)
        ? { ...note, rotation: note.rotation + degrees }
        : note,
    ),
    backdrops: plan.backdrops.map((backdrop) =>
      chosen.has(backdrop.id)
        ? { ...backdrop, rotation: backdrop.rotation + degrees }
        : backdrop,
    ),
  };
}

/** Deletes what's selected. Fixtures on a deleted position stay where they are, on none. */
export function deleteItems(plan: PlanDocument, ids: string[]): PlanDocument {
  const chosen = new Set(ids);
  const keep = <T extends { id: string }>(list: T[]) =>
    list.filter((item) => !chosen.has(item.id));
  return {
    ...plan,
    positions: keep(plan.positions),
    fixtures: keep(plan.fixtures).map((fixture) =>
      fixture.positionId && chosen.has(fixture.positionId)
        ? { ...fixture, positionId: null }
        : fixture,
    ),
    shapes: keep(plan.shapes),
    notes: keep(plan.notes),
    backdrops: keep(plan.backdrops),
  };
}

/** A copy of part of a plan, to put back into it or another. */
export interface Clip {
  positions: Position[];
  fixtures: Fixture[];
  shapes: Shape[];
  notes: Note[];
  backdrops: Backdrop[];
}

/** What's selected, with the fixtures on any selected position: a bar is copied with its lights. */
export function copyItems(plan: PlanDocument, ids: string[]): Clip {
  const chosen = new Set(ids);
  const positions = plan.positions.filter((p) => chosen.has(p.id));
  const copied = new Set(positions.map((p) => p.id));
  const pick = <T extends { id: string }>(list: T[]) =>
    list.filter((item) => chosen.has(item.id));
  return {
    positions,
    fixtures: plan.fixtures.filter(
      (f) =>
        chosen.has(f.id) || (f.positionId !== null && copied.has(f.positionId)),
    ),
    shapes: pick(plan.shapes),
    notes: pick(plan.notes),
    backdrops: pick(plan.backdrops),
  };
}

/**
 * Adds a clip to a plan, moved by `delta`, with new ids. Fixtures stay on the copy of their
 * position if it came too, and on the original otherwise. Returns the plan and the new ids.
 */
export function pasteClip(
  plan: PlanDocument,
  clip: Clip,
  delta: Point,
  layout: Layout,
): { plan: PlanDocument; ids: string[] } {
  const ids = new Map<string, string>();
  const renew = (old: string) => {
    if (!ids.has(old)) ids.set(old, uid());
    return ids.get(old)!;
  };
  const layers = new Set(plan.layers.map((layer) => layer.id));
  const fresh = <
    T extends { id: string; layerId: string; groupId: string | null },
  >(
    item: T,
  ): T => ({
    ...item,
    id: renew(item.id),
    layerId: layers.has(item.layerId) ? item.layerId : plan.layers[0].id,
    groupId: item.groupId && renew(`group:${item.groupId}`),
  });
  const copied = new Set(clip.positions.map((p) => p.id));
  const known = new Set(plan.positions.map((p) => p.id));

  const added: Clip = {
    positions: clip.positions.map(fresh),
    fixtures: clip.fixtures.map((fixture) => ({
      ...fresh(fixture),
      positionId:
        fixture.positionId === null
          ? null
          : copied.has(fixture.positionId)
            ? renew(fixture.positionId)
            : known.has(fixture.positionId)
              ? fixture.positionId
              : null,
    })),
    shapes: clip.shapes.map(fresh),
    notes: clip.notes.map(fresh),
    backdrops: clip.backdrops.map(fresh),
  };
  const newIds = [
    ...added.positions,
    ...added.fixtures.filter(
      (f) =>
        !f.positionId || !added.positions.some((p) => p.id === f.positionId),
    ),
    ...added.shapes,
    ...added.notes,
    ...added.backdrops,
  ].map((item) => item.id);

  const merged: PlanDocument = {
    ...plan,
    positions: [...plan.positions, ...added.positions],
    fixtures: [...plan.fixtures, ...added.fixtures],
    shapes: [...plan.shapes, ...added.shapes],
    notes: [...plan.notes, ...added.notes],
    backdrops: [...plan.backdrops, ...added.backdrops],
  };
  return { plan: moveItems(merged, newIds, delta, layout), ids: newIds };
}

/** The next free name of the form "LX 1", "LX 2". */
export function nextPositionName(plan: PlanDocument, prefix = "LX") {
  const taken = new Set(plan.positions.map((p) => p.name));
  for (let n = 1; ; n++)
    if (!taken.has(`${prefix} ${n}`)) return `${prefix} ${n}`;
}
