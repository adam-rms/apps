// Turns the plan's SVG into a PNG picture, for an AI to look at.
//
// The App's functions run where there is no browser, no canvas and no fonts, so this draws the
// few kinds of element the plan's drawing uses (../../canvas/PlanDrawing.tsx and Sheet.tsx) by
// itself: groups, paths, lines, polygons, rectangles, circles, ellipses, `use` and text. Pictures
// under a plan (`image`) are left out.
import { textOutlines, textWidth } from "./font";
import { flattenPath, type Subpath } from "./path";

// --- Reading the SVG ---

interface Element {
  tag: string;
  attributes: Record<string, string>;
  children: Element[];
  /** Text directly inside it. */
  text: string;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) =>
    name[0] === "#"
      ? String.fromCodePoint(
          name[1].toLowerCase() === "x"
            ? parseInt(name.slice(2), 16)
            : Number(name.slice(1)),
        )
      : (ENTITIES[name] ?? whole),
  );

/** The SVG as a tree. It reads what React writes, not every SVG there is. */
export function parseSvg(svg: string): Element {
  const root: Element = { tag: "", attributes: {}, children: [], text: "" };
  const stack = [root];
  const tags = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g;
  let last = 0;
  for (let match = tags.exec(svg); match; match = tags.exec(svg)) {
    const top = stack[stack.length - 1];
    top.text += decode(svg.slice(last, match.index));
    last = tags.lastIndex;
    const [, closing, tag, attributeText, selfClosing] = match;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const attributes: Record<string, string> = {};
    for (const [, name, value] of attributeText.matchAll(
      /([\w:-]+)="([^"]*)"/g,
    ))
      attributes[name] = decode(value);
    const element = { tag, attributes, children: [], text: "" };
    top.children.push(element);
    if (!selfClosing) stack.push(element);
  }
  return root;
}

// --- Transforms: [a, b, c, d, e, f], as SVG's matrix(a b c d e f) ---

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

function parseTransform(text: string | undefined): Matrix {
  let matrix = IDENTITY;
  if (!text) return matrix;
  for (const [, name, inside] of text.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const n = inside
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    let next: Matrix = IDENTITY;
    if (name === "translate") next = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
    else if (name === "scale")
      next = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
    else if (name === "rotate") {
      const r = ((n[0] ?? 0) * Math.PI) / 180;
      const turn: Matrix = [
        Math.cos(r),
        Math.sin(r),
        -Math.sin(r),
        Math.cos(r),
        0,
        0,
      ];
      next =
        n.length >= 3
          ? multiply(multiply([1, 0, 0, 1, n[1], n[2]], turn), [
              1,
              0,
              0,
              1,
              -n[1],
              -n[2],
            ])
          : turn;
    } else if (name === "matrix" && n.length === 6) next = n as Matrix;
    matrix = multiply(matrix, next);
  }
  return matrix;
}

// --- Colours ---

type Colour = [number, number, number] | null;
const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  grey: [128, 128, 128],
  gray: [128, 128, 128],
  yellow: [255, 255, 0],
  orange: [255, 165, 0],
};

function parseColour(text: string | undefined, inherited: Colour): Colour {
  if (text === undefined || text === "inherit") return inherited;
  const value = text.trim().toLowerCase();
  if (value === "none" || value === "transparent") return null;
  if (/^#[0-9a-f]{3}$/.test(value))
    return [1, 2, 3].map((i) => parseInt(value[i] + value[i], 16)) as [
      number,
      number,
      number,
    ];
  if (/^#[0-9a-f]{6}/.test(value))
    return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as [
      number,
      number,
      number,
    ];
  const rgb = /^rgba?\(([^)]+)\)/.exec(value);
  if (rgb) {
    const [r, g, b] = rgb[1].split(/[\s,/]+/).map(Number);
    return [r || 0, g || 0, b || 0];
  }
  return NAMED[value] ?? [0, 0, 0];
}

// --- The picture ---

interface Style {
  fill: Colour;
  stroke: Colour;
  strokeWidth: number;
  opacity: number;
  fillOpacity: number;
  strokeOpacity: number;
  dashes: number[];
  fontSize: number;
  bold: boolean;
  italic: boolean;
  anchor: "start" | "middle" | "end";
}

const INITIAL: Style = {
  fill: [0, 0, 0],
  stroke: null,
  strokeWidth: 1,
  opacity: 1,
  fillOpacity: 1,
  strokeOpacity: 1,
  dashes: [],
  fontSize: 16,
  bold: false,
  italic: false,
  anchor: "start",
};

const number = (text: string | undefined, fallback: number) => {
  const value = text === undefined ? NaN : parseFloat(text);
  return Number.isFinite(value) ? value : fallback;
};

function styleOf(attributes: Record<string, string>, parent: Style): Style {
  const dash = attributes["stroke-dasharray"];
  const anchor = attributes["text-anchor"];
  const weight = attributes["font-weight"];
  return {
    fill: parseColour(attributes.fill, parent.fill),
    stroke: parseColour(attributes.stroke, parent.stroke),
    strokeWidth: number(attributes["stroke-width"], parent.strokeWidth),
    // A group's opacity is taken as each of its children's, which is the same wherever they
    // don't overlap.
    opacity: parent.opacity * number(attributes.opacity, 1),
    fillOpacity: number(attributes["fill-opacity"], parent.fillOpacity),
    strokeOpacity: number(attributes["stroke-opacity"], parent.strokeOpacity),
    dashes:
      dash === undefined
        ? parent.dashes
        : dash === "none"
          ? []
          : dash
              .split(/[\s,]+/)
              .map(Number)
              .filter((n) => n >= 0),
    fontSize: number(attributes["font-size"], parent.fontSize),
    bold:
      weight === undefined
        ? parent.bold
        : weight === "bold" || Number(weight) >= 600,
    italic:
      attributes["font-style"] === undefined
        ? parent.italic
        : attributes["font-style"] !== "normal",
    anchor:
      anchor === "start" || anchor === "middle" || anchor === "end"
        ? anchor
        : parent.anchor,
  };
}

/** Rows of red, green and blue, drawn on with fills and strokes in pixels. */
class Canvas {
  readonly pixels: Uint8Array;
  /** How much of each pixel the shape being drawn covers. */
  private readonly coverage: Float32Array;
  private box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8Array(width * height * 3).fill(255);
    this.coverage = new Float32Array(width * height);
  }

  private touch(x0: number, y0: number, x1: number, y1: number) {
    this.box.x0 = Math.min(this.box.x0, x0);
    this.box.y0 = Math.min(this.box.y0, y0);
    this.box.x1 = Math.max(this.box.x1, x1);
    this.box.y1 = Math.max(this.box.y1, y1);
  }

  /** Paints what's been covered since the last time, and starts again. */
  paint(colour: [number, number, number], alpha: number) {
    const { x0, y0, x1, y1 } = this.box;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const index = y * this.width + x;
        const cover = this.coverage[index];
        if (!cover) continue;
        this.coverage[index] = 0;
        const a = Math.min(1, cover) * alpha;
        const p = index * 3;
        this.pixels[p] += (colour[0] - this.pixels[p]) * a;
        this.pixels[p + 1] += (colour[1] - this.pixels[p + 1]) * a;
        this.pixels[p + 2] += (colour[2] - this.pixels[p + 2]) * a;
      }
    this.box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  }

  /** Covers the inside of closed outlines, by the non-zero rule. */
  fill(outlines: number[][]) {
    // x0, y0, x1, y1 of every edge that isn't level, pointing down the picture.
    const edges: number[] = [];
    let top = Infinity;
    let bottom = -Infinity;
    for (const points of outlines) {
      const n = points.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = points[i * 2];
        const ay = points[i * 2 + 1];
        const bx = points[j * 2];
        const by = points[j * 2 + 1];
        if (ay === by) continue;
        if (ay < by) edges.push(ax, ay, bx, by, 1);
        else edges.push(bx, by, ax, ay, -1);
        top = Math.min(top, ay, by);
        bottom = Math.max(bottom, ay, by);
      }
    }
    if (!edges.length) return;
    const SAMPLES = 4;
    const firstRow = Math.max(0, Math.floor(top));
    const lastRow = Math.min(this.height - 1, Math.floor(bottom));
    const crossings: { x: number; way: number }[] = [];
    for (let row = firstRow; row <= lastRow; row++) {
      for (let sample = 0; sample < SAMPLES; sample++) {
        const y = row + (sample + 0.5) / SAMPLES;
        crossings.length = 0;
        for (let e = 0; e < edges.length; e += 5) {
          if (y < edges[e + 1] || y >= edges[e + 3]) continue;
          const t = (y - edges[e + 1]) / (edges[e + 3] - edges[e + 1]);
          crossings.push({
            x: edges[e] + (edges[e + 2] - edges[e]) * t,
            way: edges[e + 4],
          });
        }
        crossings.sort((a, b) => a.x - b.x);
        let winding = 0;
        let from = 0;
        for (const crossing of crossings) {
          if (winding === 0) from = crossing.x;
          winding += crossing.way;
          if (winding === 0) this.span(row, from, crossing.x, 1 / SAMPLES);
        }
      }
    }
  }

  private span(row: number, from: number, to: number, weight: number) {
    const x0 = Math.max(0, from);
    const x1 = Math.min(this.width, to);
    if (x1 <= x0) return;
    const first = Math.floor(x0);
    const last = Math.min(this.width - 1, Math.floor(x1));
    const base = row * this.width;
    if (first === last) this.coverage[base + first] += (x1 - x0) * weight;
    else {
      this.coverage[base + first] += (first + 1 - x0) * weight;
      for (let x = first + 1; x < last; x++) this.coverage[base + x] += weight;
      this.coverage[base + last] += (x1 - last) * weight;
    }
    this.touch(first, row, last, row);
  }

  /** Covers a line of `width` pixels along a polyline, with round ends and corners. */
  stroke(points: number[], width: number) {
    // A line thinner than a pixel is drawn a pixel wide and that much fainter.
    const strength = Math.min(1, Math.max(width, 0.35));
    const half = Math.max(width, 1) / 2;
    const n = points.length / 2;
    if (n === 1)
      this.segment(points[0], points[1], points[0], points[1], half, strength);
    for (let i = 0; i + 1 < n; i++)
      this.segment(
        points[i * 2],
        points[i * 2 + 1],
        points[i * 2 + 2],
        points[i * 2 + 3],
        half,
        strength,
      );
  }

  private segment(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    half: number,
    strength: number,
  ) {
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const reach = half + 1;
    const cover = (x: number, y: number) => {
      // The distance from the pixel's middle to the segment.
      const px = x + 0.5 - ax;
      const py = y + 0.5 - ay;
      const t = lengthSquared
        ? Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared))
        : 0;
      const distance = Math.hypot(px - dx * t, py - dy * t);
      const amount = Math.min(1, half + 0.5 - distance) * strength;
      if (amount <= 0) return;
      const index = y * this.width + x;
      if (amount > this.coverage[index]) this.coverage[index] = amount;
    };
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach));
    const x1 = Math.min(this.width - 1, Math.ceil(Math.max(ax, bx) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach));
    const y1 = Math.min(this.height - 1, Math.ceil(Math.max(ay, by) + reach));
    if (x1 < x0 || y1 < y0) return;
    this.touch(x0, y0, x1, y1);
    // Walk along the longer way, covering only the pixels near the line.
    if (Math.abs(dx) >= Math.abs(dy)) {
      const slope = dx ? dy / dx : 0;
      const spread = reach * Math.sqrt(1 + slope * slope) + 1;
      for (let x = x0; x <= x1; x++) {
        const along = Math.max(
          Math.min(ax, bx),
          Math.min(Math.max(ax, bx), x + 0.5),
        );
        const y = ay + (along - ax) * slope;
        const from = Math.max(y0, Math.floor(y - spread));
        const to = Math.min(y1, Math.ceil(y + spread));
        for (let row = from; row <= to; row++) cover(x, row);
      }
    } else {
      const slope = dx / dy;
      const spread = reach * Math.sqrt(1 + slope * slope) + 1;
      for (let y = y0; y <= y1; y++) {
        const along = Math.max(
          Math.min(ay, by),
          Math.min(Math.max(ay, by), y + 0.5),
        );
        const x = ax + (along - ay) * slope;
        const from = Math.max(x0, Math.floor(x - spread));
        const to = Math.min(x1, Math.ceil(x + spread));
        for (let column = from; column <= to; column++) cover(column, y);
      }
    }
  }
}

/** A polyline cut into its dashes. `dashes` are lengths drawn and left, in turn. */
function dashed(points: number[], dashes: number[]): number[][] {
  const pattern = dashes.length % 2 ? [...dashes, ...dashes] : dashes;
  if (!pattern.length || pattern.every((n) => n <= 0)) return [points];
  const out: number[][] = [];
  let index = 0;
  let left = pattern[0];
  let drawing = true;
  let current: number[] = [points[0], points[1]];
  for (let i = 0; i + 3 < points.length; i += 2) {
    let ax = points[i];
    let ay = points[i + 1];
    const bx = points[i + 2];
    const by = points[i + 3];
    let length = Math.hypot(bx - ax, by - ay);
    while (length > left) {
      const t = left / length;
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
      length -= left;
      if (drawing) {
        current.push(ax, ay);
        out.push(current);
      }
      drawing = !drawing;
      current = [ax, ay];
      index = (index + 1) % pattern.length;
      left = pattern[index] || 0.01;
    }
    left -= length;
    if (drawing) current.push(bx, by);
  }
  if (drawing && current.length > 2) out.push(current);
  return out;
}

interface Drawing {
  canvas: Canvas;
  ids: Map<string, Element>;
}

const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

function apply(m: Matrix, points: number[]): number[] {
  const out = new Array<number>(points.length);
  for (let i = 0; i < points.length; i += 2) {
    out[i] = m[0] * points[i] + m[2] * points[i + 1] + m[4];
    out[i + 1] = m[1] * points[i] + m[3] * points[i + 1] + m[5];
  }
  return out;
}

function drawShape(
  drawing: Drawing,
  subpaths: Subpath[],
  matrix: Matrix,
  style: Style,
) {
  const { canvas } = drawing;
  const placed = subpaths
    .filter((subpath) => subpath.points.length >= 2)
    .map((subpath) => ({ ...subpath, points: apply(matrix, subpath.points) }));
  if (style.fill && style.opacity * style.fillOpacity > 0) {
    canvas.fill(
      placed.filter((s) => s.points.length >= 6).map((s) => s.points),
    );
    canvas.paint(style.fill, style.opacity * style.fillOpacity);
  }
  if (style.stroke && style.strokeWidth > 0) {
    const scale = scaleOf(matrix);
    const width = style.strokeWidth * scale;
    for (const subpath of placed) {
      const line = subpath.closed
        ? [...subpath.points, subpath.points[0], subpath.points[1]]
        : subpath.points;
      for (const part of dashed(
        line,
        style.dashes.map((n) => n * scale),
      ))
        canvas.stroke(part, width);
    }
    canvas.paint(style.stroke, style.opacity * style.strokeOpacity);
  }
}

const pointList = (text: string | undefined): number[] =>
  (text ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

function ellipsePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pixels: number,
) {
  const n = Math.max(12, Math.min(96, Math.ceil(pixels * 2)));
  const points: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    points.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
  }
  return points;
}

function drawText(
  drawing: Drawing,
  element: Element,
  matrix: Matrix,
  style: Style,
) {
  if (!style.fill) return;
  const lines = element.children.length
    ? element.children.filter((child) => child.tag === "tspan")
    : [element];
  for (const line of lines) {
    const own = styleOf(line.attributes, style);
    const x =
      number(line.attributes.x, number(element.attributes.x, 0)) +
      number(line.attributes.dx, 0);
    const y =
      number(line.attributes.y, number(element.attributes.y, 0)) +
      number(line.attributes.dy, 0);
    const size = own.fontSize;
    const width = textWidth(line.text, size, own);
    const start =
      own.anchor === "middle"
        ? x - width / 2
        : own.anchor === "end"
          ? x - width
          : x;
    if (!own.fill) continue;
    // Curves are kept within a quarter of a pixel of their true line.
    const flat = 0.25 / Math.max(scaleOf(matrix), 1e-9);
    drawing.canvas.fill(
      textOutlines(line.text, size, own, flat).map((outline) =>
        apply(
          matrix,
          outline.map((value, i) => value + (i % 2 ? y : start)),
        ),
      ),
    );
    drawing.canvas.paint(own.fill, own.opacity * own.fillOpacity);
  }
}

function draw(
  drawing: Drawing,
  element: Element,
  parentMatrix: Matrix,
  parentStyle: Style,
  depth = 0,
) {
  const a = element.attributes;
  if (a.display === "none" || a.visibility === "hidden") return;
  const matrix = a.transform
    ? multiply(parentMatrix, parseTransform(a.transform))
    : parentMatrix;
  const style = styleOf(a, parentStyle);
  // About a third of a pixel, in the element's own units.
  const flat = 0.3 / Math.max(scaleOf(matrix), 1e-9);
  const shape = (subpaths: Subpath[]) =>
    drawShape(drawing, subpaths, matrix, style);
  switch (element.tag) {
    case "defs":
    case "symbol":
    case "title":
    case "desc":
    case "image":
      return;
    case "svg":
    case "g":
      for (const child of element.children)
        draw(drawing, child, matrix, style, depth);
      return;
    case "use": {
      const target = drawing.ids.get(
        (a.href ?? a["xlink:href"] ?? "").replace(/^#/, ""),
      );
      // A drawing that uses itself would never end.
      if (!target || depth > 8) return;
      const moved =
        a.x || a.y
          ? multiply(matrix, [1, 0, 0, 1, number(a.x, 0), number(a.y, 0)])
          : matrix;
      if (target.tag === "symbol")
        for (const child of target.children)
          draw(drawing, child, moved, style, depth + 1);
      else draw(drawing, target, moved, style, depth + 1);
      return;
    }
    case "path":
      return shape(flattenPath(a.d ?? "", flat));
    case "line":
      return shape([
        {
          points: [
            number(a.x1, 0),
            number(a.y1, 0),
            number(a.x2, 0),
            number(a.y2, 0),
          ],
          closed: false,
        },
      ]);
    case "polyline":
    case "polygon":
      return shape([
        { points: pointList(a.points), closed: element.tag === "polygon" },
      ]);
    case "rect": {
      const x = number(a.x, 0);
      const y = number(a.y, 0);
      const w = number(a.width, 0);
      const h = number(a.height, 0);
      if (w <= 0 || h <= 0) return;
      return shape([
        { points: [x, y, x + w, y, x + w, y + h, x, y + h], closed: true },
      ]);
    }
    case "circle":
    case "ellipse": {
      const rx = number(element.tag === "circle" ? a.r : a.rx, 0);
      const ry = number(element.tag === "circle" ? a.r : a.ry, 0);
      if (rx <= 0 || ry <= 0) return;
      return shape([
        {
          points: ellipsePoints(
            number(a.cx, 0),
            number(a.cy, 0),
            rx,
            ry,
            Math.max(rx, ry) * scaleOf(matrix),
          ),
          closed: true,
        },
      ]);
    }
    case "text":
      return drawText(drawing, element, matrix, style);
  }
}

/** The most pixels a picture has, so it can be drawn in the time a function is given. */
export const MAX_PIXELS = 2_600_000;

/**
 * Draws an SVG as rows of red, green and blue. The SVG's `viewBox` is fitted to `width` pixels
 * across, and the height follows from its shape.
 */
export function rasterise(
  svg: string,
  width: number,
): { width: number; height: number; pixels: Uint8Array } {
  const root = parseSvg(svg).children.find((child) => child.tag === "svg");
  if (!root) throw new Error("There is no drawing to make a picture of.");
  const box = pointList(root.attributes.viewBox);
  if (box.length !== 4 || !(box[2] > 0) || !(box[3] > 0))
    throw new Error("The drawing has no size.");
  let w = Math.max(16, Math.round(width));
  let h = Math.max(16, Math.round((w * box[3]) / box[2]));
  if (w * h > MAX_PIXELS) {
    const shrink = Math.sqrt(MAX_PIXELS / (w * h));
    w = Math.floor(w * shrink);
    h = Math.floor(h * shrink);
  }
  const ids = new Map<string, Element>();
  const index = (element: Element) => {
    if (element.attributes.id) ids.set(element.attributes.id, element);
    element.children.forEach(index);
  };
  index(root);
  const canvas = new Canvas(w, h);
  const scale = w / box[2];
  for (const child of root.children)
    draw(
      { canvas, ids },
      child,
      [scale, 0, 0, scale, -box[0] * scale, -box[1] * scale],
      INITIAL,
    );
  return { width: w, height: h, pixels: canvas.pixels };
}
