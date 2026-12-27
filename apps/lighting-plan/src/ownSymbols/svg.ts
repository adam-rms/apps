// Reads the shapes out of an SVG file someone chose, and nothing else.
//
// The file is untrusted. It is read as text by our own small XML reader, never handed to the
// browser as markup, so nothing in it runs or loads. Only seven kinds of shape are understood
// (path, rect, circle, ellipse, line, polyline, polygon) inside `svg` and `g`. Scripts, styles,
// images, text, links, references to other parts of the file and anything else are passed over
// without being looked at. What comes out is a list of points.
import {
  parseXml,
  XmlParseError,
  type XmlElement,
} from "../exchange/lxxplot/xml";
import {
  IDENTITY,
  ellipse,
  multiply,
  parsePathData,
  transformSubpath,
  type Matrix,
  type Pt,
  type Subpath,
} from "./paths";

/** The biggest file read, in characters. */
export const MAX_SVG_CHARACTERS = 2_000_000;
/** The most lines and curves kept. */
export const MAX_SEGMENTS = 4000;

export class SvgImportError extends Error {}

const number = (value: string | undefined, fallback = 0) => {
  const parsed = parseFloat(value ?? "");
  return Number.isFinite(parsed) ? parsed : fallback;
};

function parseTransform(value: string | undefined): Matrix {
  let matrix = IDENTITY;
  if (!value) return matrix;
  const each = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = each.exec(value)) !== null && count++ < 20) {
    const v = match[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (v.some((x) => !Number.isFinite(x))) continue;
    let next: Matrix = IDENTITY;
    const radians = ((v[0] ?? 0) * Math.PI) / 180;
    switch (match[1]) {
      case "matrix":
        if (v.length === 6) next = v as Matrix;
        break;
      case "translate":
        next = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
        break;
      case "scale":
        next = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const turn: Matrix = [
          Math.cos(radians),
          Math.sin(radians),
          -Math.sin(radians),
          Math.cos(radians),
          0,
          0,
        ];
        next =
          v.length >= 3
            ? multiply(multiply([1, 0, 0, 1, v[1], v[2]], turn), [
                1,
                0,
                0,
                1,
                -v[1],
                -v[2],
              ])
            : turn;
        break;
      }
      case "skewX":
        next = [1, 0, Math.tan(radians), 1, 0, 0];
        break;
      case "skewY":
        next = [1, Math.tan(radians), 0, 1, 0, 0];
        break;
    }
    matrix = multiply(matrix, next);
  }
  return matrix;
}

const points = (value: string | undefined): Pt[] => {
  const numbers = (value ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const out: Pt[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2)
    if (Number.isFinite(numbers[i]) && Number.isFinite(numbers[i + 1]))
      out.push({ x: numbers[i], y: numbers[i + 1] });
  return out;
};

const polyline = (pts: Pt[], closed: boolean): Subpath[] =>
  pts.length < 2
    ? []
    : [
        {
          start: pts[0],
          segments: pts.slice(1).map((to) => ({ kind: "L" as const, to })),
          closed,
        },
      ];

/** The local part of a tag name: `svg:path` is `path`. */
const local = (tag: string) => tag.slice(tag.indexOf(":") + 1);

const hidden = ({ attributes: a }: XmlElement) =>
  a.display === "none" ||
  a.visibility === "hidden" ||
  /(?:^|;)\s*display\s*:\s*none/.test(a.style ?? "");

function shapeOf(element: XmlElement): Subpath[] {
  const a = element.attributes;
  switch (local(element.tag)) {
    case "path":
      return parsePathData(a.d ?? "", MAX_SEGMENTS * 2);
    case "rect": {
      const x = number(a.x);
      const y = number(a.y);
      const w = number(a.width);
      const h = number(a.height);
      if (w <= 0 || h <= 0) return [];
      let rx = number(a.rx, NaN);
      let ry = number(a.ry, NaN);
      if (Number.isNaN(rx)) rx = Number.isNaN(ry) ? 0 : ry;
      if (Number.isNaN(ry)) ry = rx;
      rx = Math.min(Math.max(rx, 0), w / 2);
      ry = Math.min(Math.max(ry, 0), h / 2);
      if (!rx || !ry)
        return polyline(
          [
            { x, y },
            { x: x + w, y },
            { x: x + w, y: y + h },
            { x, y: y + h },
          ],
          true,
        );
      return parsePathData(
        `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}` +
          `V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}` +
          `H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}` +
          `V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`,
      );
    }
    case "circle": {
      const r = number(a.r);
      return r > 0 ? [ellipse({ x: number(a.cx), y: number(a.cy) }, r, r)] : [];
    }
    case "ellipse": {
      const rx = number(a.rx);
      const ry = number(a.ry);
      return rx > 0 && ry > 0
        ? [ellipse({ x: number(a.cx), y: number(a.cy) }, rx, ry)]
        : [];
    }
    case "line":
      return polyline(
        [
          { x: number(a.x1), y: number(a.y1) },
          { x: number(a.x2), y: number(a.y2) },
        ],
        false,
      );
    case "polyline":
      return polyline(points(a.points), false);
    case "polygon":
      return polyline(points(a.points), true);
    default:
      return [];
  }
}

export interface ImportedShapes {
  /** In the file's own units, with y running down the page as SVG has it. */
  subpaths: Subpath[];
  /** How many things in the file were passed over: text, pictures, scripts and so on. */
  skipped: number;
}

/** Reads the shapes from the text of an SVG file. Throws `SvgImportError` with a reason to show. */
export function readSvgShapes(source: string): ImportedShapes {
  if (source.length > MAX_SVG_CHARACTERS)
    throw new SvgImportError(
      "That file is too big. Export a simpler drawing of the one symbol, then try again.",
    );
  let root: XmlElement;
  try {
    root = parseXml(source);
  } catch (error) {
    if (error instanceof XmlParseError)
      throw new SvgImportError(
        "Couldn't read that file as an SVG drawing. Export it again, then try again.",
      );
    throw error;
  }
  if (local(root.tag) !== "svg")
    throw new SvgImportError(
      "That file isn't an SVG drawing. Choose a file that ends in .svg.",
    );

  const subpaths: Subpath[] = [];
  let segments = 0;
  let skipped = 0;
  const walk = (element: XmlElement, matrix: Matrix, depth: number) => {
    if (depth > 40 || hidden(element)) return;
    const tag = local(element.tag);
    const here = multiply(matrix, parseTransform(element.attributes.transform));
    if (tag === "svg" || tag === "g") {
      for (const child of element.children) walk(child, here, depth + 1);
      return;
    }
    const found = shapeOf(element);
    if (!found.length) {
      // Descriptions and definitions aren't things the member would miss.
      if (!["title", "desc", "metadata", "defs", "style"].includes(tag))
        skipped++;
      return;
    }
    for (const sub of found) {
      segments += sub.segments.length;
      if (segments > MAX_SEGMENTS)
        throw new SvgImportError(
          "That drawing has too much detail for a symbol. Simplify it, then try again.",
        );
      subpaths.push(transformSubpath(here, sub));
    }
  };
  walk(root, IDENTITY, 0);
  if (!subpaths.length)
    throw new SvgImportError(
      "No shapes were found in that file. A symbol is made from lines and outlines, so a photo or text alone can't be used.",
    );
  return { subpaths, skipped };
}
