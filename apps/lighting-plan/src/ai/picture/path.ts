// SVG path data as straight lines: every command, with curves and arcs cut into short chords.
// The picture maker (raster.ts) only fills and strokes polylines.

export interface Subpath {
  points: number[];
  closed: boolean;
}

const TOKEN = /[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

/** How many chords a curve of roughly this size gets, at a tolerance of `flat` user units. */
const chords = (size: number, flat: number) =>
  Math.max(
    4,
    Math.min(64, Math.ceil(Math.sqrt(size / Math.max(flat, 1e-6)) * 2)),
  );

/**
 * The path as polylines in its own units. `flat` is the furthest a chord may stray from its
 * curve: pass about a third of a pixel in those units.
 */
export function flattenPath(d: string, flat: number): Subpath[] {
  const tokens = d.match(TOKEN) ?? [];
  const subpaths: Subpath[] = [];
  let current: Subpath | null = null;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  // The last control point, for the smooth commands S and T.
  let controlX = 0;
  let controlY = 0;
  let previous = "";
  let command = "";
  let i = 0;
  const number = () => Number(tokens[i++]);
  const lineTo = (nx: number, ny: number) => {
    if (!current) {
      current = { points: [x, y], closed: false };
      subpaths.push(current);
    }
    current.points.push(nx, ny);
    x = nx;
    y = ny;
  };
  const cubic = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
  ) => {
    const x0 = x;
    const y0 = y;
    const size =
      Math.hypot(x1 - x0, y1 - y0) +
      Math.hypot(x2 - x1, y2 - y1) +
      Math.hypot(x3 - x2, y3 - y2);
    const n = chords(size, flat);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      lineTo(
        u * u * u * x0 +
          3 * u * u * t * x1 +
          3 * u * t * t * x2 +
          t * t * t * x3,
        u * u * u * y0 +
          3 * u * u * t * y1 +
          3 * u * t * t * y2 +
          t * t * t * y3,
      );
    }
  };
  const arc = (
    rx: number,
    ry: number,
    turn: number,
    large: boolean,
    sweep: boolean,
    x1: number,
    y1: number,
  ) => {
    const x0 = x;
    const y0 = y;
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (!rx || !ry || (x0 === x1 && y0 === y1)) return lineTo(x1, y1);
    // The SVG specification's conversion from end points to a centre.
    const phi = (turn * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (x0 - x1) / 2;
    const dy = (y0 - y1) / 2;
    const px = cos * dx + sin * dy;
    const py = -sin * dx + cos * dy;
    const stretch = (px * px) / (rx * rx) + (py * py) / (ry * ry);
    if (stretch > 1) {
      rx *= Math.sqrt(stretch);
      ry *= Math.sqrt(stretch);
    }
    const top = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
    const bottom = rx * rx * py * py + ry * ry * px * px;
    const factor =
      (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / bottom));
    const cxp = (factor * rx * py) / ry;
    const cyp = (-factor * ry * px) / rx;
    const cx = cos * cxp - sin * cyp + (x0 + x1) / 2;
    const cy = sin * cxp + cos * cyp + (y0 + y1) / 2;
    const angle = (ux: number, uy: number, vx: number, vy: number) => {
      const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      return a;
    };
    const a0 = angle(1, 0, (px - cxp) / rx, (py - cyp) / ry);
    let sweepAngle = angle(
      (px - cxp) / rx,
      (py - cyp) / ry,
      (-px - cxp) / rx,
      (-py - cyp) / ry,
    );
    if (!sweep && sweepAngle > 0) sweepAngle -= 2 * Math.PI;
    if (sweep && sweepAngle < 0) sweepAngle += 2 * Math.PI;
    const n = chords(Math.abs(sweepAngle) * Math.max(rx, ry), flat);
    for (let k = 1; k <= n; k++) {
      const a = a0 + (sweepAngle * k) / n;
      const ex = rx * Math.cos(a);
      const ey = ry * Math.sin(a);
      if (k === n) lineTo(x1, y1);
      else lineTo(cx + cos * ex - sin * ey, cy + sin * ex + cos * ey);
    }
  };

  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) command = tokens[i++];
    else if (!command) break;
    const relative = command === command.toLowerCase();
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    const kind = command.toUpperCase();
    switch (kind) {
      case "M": {
        x = ox + number();
        y = oy + number();
        startX = x;
        startY = y;
        current = null;
        // Further pairs after a move are lines.
        command = relative ? "l" : "L";
        break;
      }
      case "L":
        lineTo(ox + number(), oy + number());
        break;
      case "H":
        lineTo(ox + number(), y);
        break;
      case "V":
        lineTo(x, oy + number());
        break;
      case "C": {
        const x1 = ox + number();
        const y1 = oy + number();
        const x2 = ox + number();
        const y2 = oy + number();
        const x3 = ox + number();
        const y3 = oy + number();
        cubic(x1, y1, x2, y2, x3, y3);
        controlX = x2;
        controlY = y2;
        break;
      }
      case "S": {
        const smooth = previous === "C" || previous === "S";
        const x1 = smooth ? 2 * x - controlX : x;
        const y1 = smooth ? 2 * y - controlY : y;
        const x2 = ox + number();
        const y2 = oy + number();
        const x3 = ox + number();
        const y3 = oy + number();
        cubic(x1, y1, x2, y2, x3, y3);
        controlX = x2;
        controlY = y2;
        break;
      }
      case "Q":
      case "T": {
        let qx: number;
        let qy: number;
        if (kind === "Q") {
          qx = ox + number();
          qy = oy + number();
        } else {
          const smooth = previous === "Q" || previous === "T";
          qx = smooth ? 2 * x - controlX : x;
          qy = smooth ? 2 * y - controlY : y;
        }
        const x3 = ox + number();
        const y3 = oy + number();
        // The same curve as a cubic.
        cubic(
          x + (2 / 3) * (qx - x),
          y + (2 / 3) * (qy - y),
          x3 + (2 / 3) * (qx - x3),
          y3 + (2 / 3) * (qy - y3),
          x3,
          y3,
        );
        controlX = qx;
        controlY = qy;
        break;
      }
      case "A": {
        const rx = number();
        const ry = number();
        const turn = number();
        const large = number() !== 0;
        const sweep = number() !== 0;
        arc(rx, ry, turn, large, sweep, ox + number(), oy + number());
        break;
      }
      case "Z":
        // Asked for by name: the compiler can't see that lineTo sets it.
        if (current as Subpath | null) {
          (current as unknown as Subpath).closed = true;
          x = startX;
          y = startY;
          current = null;
        }
        break;
      default:
        // Not a path command: stop rather than loop on it.
        return subpaths;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return subpaths;
    previous = kind;
  }
  return subpaths;
}
