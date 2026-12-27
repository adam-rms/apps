// Outlines as plain lists of points, and the SVG path data they're read from and written to.
//
// Everything an organisation's own symbol is made of goes through here, so a saved symbol only
// ever holds four absolute commands: M, L, C and Z. Curves of every other kind are turned into
// cubic curves as they're read.

export interface Pt {
  x: number;
  y: number;
}

/** One stroke of an outline: where it starts, then lines and cubic curves. */
export interface Subpath {
  start: Pt;
  segments: ({ kind: "L"; to: Pt } | { kind: "C"; c1: Pt; c2: Pt; to: Pt })[];
  closed: boolean;
}

/** A 2D transform, as SVG's matrix(a b c d e f). */
export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `outer` applied after `inner`. */
export const multiply = (outer: Matrix, inner: Matrix): Matrix => [
  outer[0] * inner[0] + outer[2] * inner[1],
  outer[1] * inner[0] + outer[3] * inner[1],
  outer[0] * inner[2] + outer[2] * inner[3],
  outer[1] * inner[2] + outer[3] * inner[3],
  outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
  outer[1] * inner[4] + outer[3] * inner[5] + outer[5],
];

export const apply = (m: Matrix, p: Pt): Pt => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});

export function transformSubpath(m: Matrix, sub: Subpath): Subpath {
  return {
    start: apply(m, sub.start),
    closed: sub.closed,
    segments: sub.segments.map((s) =>
      s.kind === "L"
        ? { kind: "L", to: apply(m, s.to) }
        : {
            kind: "C",
            c1: apply(m, s.c1),
            c2: apply(m, s.c2),
            to: apply(m, s.to),
          },
    ),
  };
}

/** A quarter-or-less arc of an ellipse as one cubic curve. */
function arcSegment(
  centre: Pt,
  rx: number,
  ry: number,
  rotation: number,
  from: number,
  to: number,
): { c1: Pt; c2: Pt; to: Pt } {
  const k = (4 / 3) * Math.tan((to - from) / 4);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const at = (x: number, y: number): Pt => ({
    x: centre.x + rx * x * cos - ry * y * sin,
    y: centre.y + rx * x * sin + ry * y * cos,
  });
  return {
    c1: at(
      Math.cos(from) - k * Math.sin(from),
      Math.sin(from) + k * Math.cos(from),
    ),
    c2: at(Math.cos(to) + k * Math.sin(to), Math.sin(to) - k * Math.cos(to)),
    to: at(Math.cos(to), Math.sin(to)),
  };
}

/** A whole ellipse, as four curves. */
export function ellipse(
  centre: Pt,
  rx: number,
  ry: number,
  rotationDegrees = 0,
): Subpath {
  const rotation = (rotationDegrees * Math.PI) / 180;
  const quarter = Math.PI / 2;
  const segments = [0, 1, 2, 3].map((i) => ({
    kind: "C" as const,
    ...arcSegment(centre, rx, ry, rotation, i * quarter, (i + 1) * quarter),
  }));
  return { start: segments[3].to, segments, closed: true };
}

/** SVG's elliptical arc from one point to another, as cubic curves. */
function arcTo(
  from: Pt,
  rx: number,
  ry: number,
  xRotation: number,
  large: boolean,
  sweep: boolean,
  to: Pt,
): { c1: Pt; c2: Pt; to: Pt }[] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (from.x === to.x && from.y === to.y)) return [];
  const phi = (xRotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const factor =
    (large === sweep ? -1 : 1) *
    Math.sqrt(Math.max(0, numerator / denominator));
  const cx1 = (factor * rx * y1) / ry;
  const cy1 = (-factor * ry * x1) / rx;
  const centre = {
    x: cos * cx1 - sin * cy1 + (from.x + to.x) / 2,
    y: sin * cx1 + cos * cy1 + (from.y + to.y) / 2,
  };
  const start = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let delta = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - start;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  const pieces = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const curves = [];
  for (let i = 0; i < pieces; i++)
    curves.push(
      arcSegment(
        centre,
        rx,
        ry,
        phi,
        start + (delta * i) / pieces,
        start + (delta * (i + 1)) / pieces,
      ),
    );
  // End exactly where the arc was told to.
  curves[curves.length - 1].to = to;
  return curves;
}

const COMMAND = /[MmLlHhVvCcSsQqTtAaZz]/;
const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/;

/**
 * Reads SVG path data into subpaths. Anything it can't read ends the path there, as a browser
 * does, so a damaged path gives what came before the damage.
 */
export function parsePathData(d: string, limit = 20_000): Subpath[] {
  const subpaths: Subpath[] = [];
  let current: Subpath | null = null;
  let at: Pt = { x: 0, y: 0 };
  let start: Pt = at;
  /** The last control point, for the smooth commands S and T. */
  let control: Pt | null = null;
  let previous = "";
  let i = 0;
  let count = 0;

  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++;
  };
  const number = (): number => {
    skip();
    const match = NUMBER.exec(d.slice(i, i + 40));
    if (!match) return NaN;
    i += match[0].length;
    return Number(match[0]);
  };
  const flag = (): number => {
    skip();
    const c = d[i];
    if (c !== "0" && c !== "1") return NaN;
    i++;
    return Number(c);
  };
  const begin = () => {
    if (!current) {
      current = { start: at, segments: [], closed: false };
      subpaths.push(current);
    }
    return current;
  };

  let command = "";
  while (i < d.length && count++ < limit) {
    skip();
    if (i >= d.length) break;
    if (COMMAND.test(d[i])) command = d[i++];
    else if (!command || command === "Z" || command === "z") break;
    const relative = command === command.toLowerCase();
    const kind = command.toUpperCase();
    const point = (): Pt => {
      const x = number();
      const y = number();
      return relative ? { x: at.x + x, y: at.y + y } : { x, y };
    };
    const ok = (...points: Pt[]) =>
      points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

    if (kind === "Z") {
      if (current) (current as Subpath).closed = true;
      current = null;
      at = start;
      control = null;
      previous = kind;
      continue;
    }
    if (kind === "M") {
      const to = point();
      if (!ok(to)) break;
      at = start = to;
      current = null;
      // Further pairs after a move are lines.
      command = relative ? "l" : "L";
      control = null;
      previous = kind;
      continue;
    }
    let to: Pt;
    if (kind === "L") {
      to = point();
      if (!ok(to)) break;
      begin().segments.push({ kind: "L", to });
      control = null;
    } else if (kind === "H" || kind === "V") {
      const value = number();
      if (!Number.isFinite(value)) break;
      to =
        kind === "H"
          ? { x: relative ? at.x + value : value, y: at.y }
          : { x: at.x, y: relative ? at.y + value : value };
      begin().segments.push({ kind: "L", to });
      control = null;
    } else if (kind === "C" || kind === "S") {
      const reflected: Pt =
        control && (previous === "C" || previous === "S")
          ? { x: 2 * at.x - control.x, y: 2 * at.y - control.y }
          : at;
      const c1 = kind === "C" ? point() : reflected;
      const c2 = point();
      to = point();
      if (!ok(c1, c2, to)) break;
      begin().segments.push({ kind: "C", c1, c2, to });
      control = c2;
    } else if (kind === "Q" || kind === "T") {
      const reflected: Pt =
        control && (previous === "Q" || previous === "T")
          ? { x: 2 * at.x - control.x, y: 2 * at.y - control.y }
          : at;
      const q = kind === "Q" ? point() : reflected;
      to = point();
      if (!ok(q, to)) break;
      begin().segments.push({
        kind: "C",
        c1: {
          x: at.x + (2 / 3) * (q.x - at.x),
          y: at.y + (2 / 3) * (q.y - at.y),
        },
        c2: {
          x: to.x + (2 / 3) * (q.x - to.x),
          y: to.y + (2 / 3) * (q.y - to.y),
        },
        to,
      });
      control = q;
    } else {
      // An arc.
      const rx = number();
      const ry = number();
      const rotation = number();
      const large = flag();
      const sweep = flag();
      to = point();
      if (![rx, ry, rotation, large, sweep].every(Number.isFinite) || !ok(to))
        break;
      const curves = arcTo(at, rx, ry, rotation, !!large, !!sweep, to);
      const sub = begin();
      if (curves.length)
        for (const curve of curves) sub.segments.push({ kind: "C", ...curve });
      else sub.segments.push({ kind: "L", to });
      control = null;
    }
    at = to;
    previous = kind;
  }
  return subpaths.filter((sub) => sub.segments.length);
}

const n = (value: number) => {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? "0" : String(rounded);
};

/** Writes subpaths as SVG path data, to a tenth of a unit, with only M, L, C and Z. */
export function writePathData(subpaths: Subpath[]): string {
  let d = "";
  for (const sub of subpaths) {
    d += `M${n(sub.start.x)} ${n(sub.start.y)}`;
    for (const s of sub.segments)
      d +=
        s.kind === "L"
          ? `L${n(s.to.x)} ${n(s.to.y)}`
          : `C${n(s.c1.x)} ${n(s.c1.y)} ${n(s.c2.x)} ${n(s.c2.y)} ${n(s.to.x)} ${n(s.to.y)}`;
    if (sub.closed) d += "Z";
  }
  return d;
}

/** The box round some subpaths, following each curve rather than its control points. */
export function boundsOf(
  subpaths: Subpath[],
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const see = (p: Pt) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  };
  for (const sub of subpaths) {
    let at = sub.start;
    see(at);
    for (const s of sub.segments) {
      if (s.kind === "C")
        for (let step = 1; step < 16; step++) {
          const t = step / 16;
          const u = 1 - t;
          see({
            x:
              u * u * u * at.x +
              3 * u * u * t * s.c1.x +
              3 * u * t * t * s.c2.x +
              t * t * t * s.to.x,
            y:
              u * u * u * at.y +
              3 * u * u * t * s.c1.y +
              3 * u * t * t * s.c2.y +
              t * t * t * s.to.y,
          });
        }
      see(s.to);
      at = s.to;
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}
