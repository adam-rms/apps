// Geometry for the canvas, in the plan's own frame: millimetres, y up the page, angles in degrees
// anticlockwise. Nothing here knows about the screen.
import type { Point } from "../model";

export const add = (a: Point, b: Point): Point => ({
  x: a.x + b.x,
  y: a.y + b.y,
});
export const sub = (a: Point, b: Point): Point => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** `p` turned anticlockwise about the origin. */
export function rotate(p: Point, degrees: number): Point {
  const r = (degrees * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** The direction from `a` to `b`, in degrees anticlockwise from +x. */
export const angleOf = (a: Point, b: Point) =>
  (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

export const snapTo = (value: number, step: number) =>
  step > 0 ? Math.round(value / step) * step : value;

export function pathLength(path: Point[]) {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += distance(path[i - 1], path[i]);
  return total;
}

/** Where a point sits against a line: how far along it, and how far to its left. */
export interface OnPath {
  /** Millimetres from the path's start, measured along it. Before the start is negative. */
  along: number;
  /** Millimetres to the left of the path's direction. Negative is to its right. */
  side: number;
  /** The nearest point on the path. */
  point: Point;
  /** The path's direction there. */
  angle: number;
}

/**
 * The nearest place on a path to `p`. A point beyond either end of a path is measured against
 * that end's segment carried on, so a fixture hung past the end of a bar keeps its overhang.
 */
export function project(path: Point[], p: Point): OnPath {
  if (path.length === 1)
    return {
      along: p.x - path[0].x,
      side: p.y - path[0].y,
      point: path[0],
      angle: 0,
    };
  let best: (OnPath & { gap: number }) | null = null;
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = distance(a, b);
    if (length === 0) continue;
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    let t = (p.x - a.x) * ux + (p.y - a.y) * uy;
    // Only the first and last segments carry on past their ends.
    if (i > 1) t = Math.max(0, t);
    if (i < path.length - 1) t = Math.min(length, t);
    const point = { x: a.x + ux * t, y: a.y + uy * t };
    const side = (p.x - a.x) * -uy + (p.y - a.y) * ux;
    const gap = distance(p, point);
    if (!best || gap < best.gap)
      best = { along: walked + t, side, point, angle: angleOf(a, b), gap };
    walked += length;
  }
  if (!best) return { along: 0, side: 0, point: path[0], angle: 0 };
  return best;
}

/** The point `along` a path and `side` to its left: what `project` undoes. */
export function place(
  path: Point[],
  along: number,
  side: number,
): { point: Point; angle: number } {
  if (path.length === 1)
    return { point: { x: path[0].x + along, y: path[0].y + side }, angle: 0 };
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = distance(a, b);
    if (length === 0) continue;
    const last = i === path.length - 1;
    if (along <= walked + length || last) {
      const t = along - walked;
      const ux = (b.x - a.x) / length;
      const uy = (b.y - a.y) / length;
      return {
        point: { x: a.x + ux * t - uy * side, y: a.y + uy * t + ux * side },
        angle: angleOf(a, b),
      };
    }
    walked += length;
  }
  return { point: path[0], angle: 0 };
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function boxOf(points: Point[]): Box | null {
  if (!points.length) return null;
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of points) {
    box.x0 = Math.min(box.x0, p.x);
    box.y0 = Math.min(box.y0, p.y);
    box.x1 = Math.max(box.x1, p.x);
    box.y1 = Math.max(box.y1, p.y);
  }
  return box;
}

export const boxFrom = (a: Point, b: Point): Box => ({
  x0: Math.min(a.x, b.x),
  y0: Math.min(a.y, b.y),
  x1: Math.max(a.x, b.x),
  y1: Math.max(a.y, b.y),
});

export const inBox = (box: Box, p: Point) =>
  p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1;

/**
 * The numbers in SVG path data, as points. It's only for finding roughly how big a drawing is:
 * it reads relative commands and arc flags as if they were points too, which is close enough
 * for symbols and wrong for nothing that matters.
 */
export function roughPathPoints(d: string): Point[] {
  const numbers = d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
  const points: Point[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2)
    points.push({ x: numbers[i], y: numbers[i + 1] });
  return points;
}

/**
 * The box round SVG path data, taking curves' control points as if the line reached them and
 * arcs as their end points. A little generous for curves, which suits spacing labels off a
 * symbol.
 */
export function pathBounds(d: string): Box | null {
  const tokens = d.match(/[a-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const points: Point[] = [];
  let at = { x: 0, y: 0 };
  let start = at;
  let command = "";
  let i = 0;
  const number = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) command = tokens[i++];
    else if (!command) break;
    const relative = command === command.toLowerCase();
    const point = () => {
      const x = number();
      const y = number();
      return relative ? { x: at.x + x, y: at.y + y } : { x, y };
    };
    switch (command.toUpperCase()) {
      case "Z":
        at = start;
        continue;
      case "H": {
        const x = number();
        at = { x: relative ? at.x + x : x, y: at.y };
        break;
      }
      case "V": {
        const y = number();
        at = { x: at.x, y: relative ? at.y + y : y };
        break;
      }
      case "C": {
        const a = point();
        const b = point();
        points.push(a, b);
        at = point();
        break;
      }
      case "S":
      case "Q":
        points.push(point());
        at = point();
        break;
      case "A":
        i += 5;
        at = point();
        break;
      case "M":
        at = point();
        start = at;
        // Further pairs after a move are lines.
        command = relative ? "l" : "L";
        break;
      default:
        at = point();
    }
    if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
    points.push(at);
  }
  return points.length ? boxOf(points) : null;
}
