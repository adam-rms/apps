// An organisation's own symbols: ones its members drew or brought in as SVG, beside the
// library that comes with the editor.
import { z } from "zod";
import type { FixtureType } from "../model";
import { SYMBOL_CATEGORIES, UNLIT_CATEGORIES } from "../symbols/types";
import {
  boundsOf,
  parsePathData,
  transformSubpath,
  writePathData,
  type Matrix,
  type Subpath,
} from "./paths";

/** What a fixture type's `symbol.key` starts with when it came from one of these. */
export const OWN_PREFIX = "own:";

/** As long as a plan lets a symbol's path be, so one of these always fits in a plan. */
export const MAX_PATH_CHARACTERS = 20_000;

export const ownSymbolSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  shortName: z.string().max(40).default(""),
  manufacturer: z.string().max(200).default(""),
  /** Other names to find it by. */
  aliases: z.array(z.string().max(100)).max(30).default([]),
  category: z.enum(SYMBOL_CATEGORIES).default("other"),
  /**
   * Its outline and lighter lines, as in a plan's fixture type: millimetres at full size, the
   * hanging point at the origin, the front towards +y. Only M, L, C and Z, all absolute.
   */
  path: z.string().max(MAX_PATH_CHARACTERS),
  detailPath: z.string().max(MAX_PATH_CHARACTERS).default(""),
  wattage: z.number().min(0).nullable().default(null),
  weightKg: z.number().min(0).nullable().default(null),
  /** The AdamRMS asset type this is, if any, and its name when it was chosen. */
  assetTypeUuid: z.string().max(64).nullable().default(null),
  assetTypeName: z.string().max(300).default(""),
});
export type OwnSymbol = z.infer<typeof ownSymbolSchema>;

/** A symbol's outline and lighter lines, before they're written as path data. */
export interface SymbolShapes {
  outline: Subpath[];
  detail: Subpath[];
}

export const shapesOf = (symbol: Pick<OwnSymbol, "path" | "detailPath">) => ({
  outline: parsePathData(symbol.path),
  detail: parsePathData(symbol.detailPath),
});

/** How big a symbol is, and where its hanging point is within that: from its left and from its back. */
export function sizeOf(symbol: Pick<OwnSymbol, "path" | "detailPath">) {
  const { outline, detail } = shapesOf(symbol);
  const box = boundsOf([...outline, ...detail]);
  if (!box) return null;
  return {
    widthMm: box.maxX - box.minX,
    lengthMm: box.maxY - box.minY,
    hangFromLeftMm: -box.minX,
    hangFromBackMm: -box.minY,
    box,
  };
}

function transformed(
  symbol: Pick<OwnSymbol, "path" | "detailPath">,
  matrix: Matrix,
) {
  const { outline, detail } = shapesOf(symbol);
  return {
    path: writePathData(outline.map((s) => transformSubpath(matrix, s))),
    detailPath: writePathData(detail.map((s) => transformSubpath(matrix, s))),
  };
}

/** The same symbol at another real width, keeping its proportions and where it hangs. */
export function withWidth<T extends Pick<OwnSymbol, "path" | "detailPath">>(
  symbol: T,
  widthMm: number,
): T {
  const size = sizeOf(symbol);
  if (!size || !size.widthMm || !(widthMm > 0)) return symbol;
  const k = widthMm / size.widthMm;
  return { ...symbol, ...transformed(symbol, [k, 0, 0, k, 0, 0]) };
}

/** The same symbol hanging from another point, given from its left edge and from its back. */
export function withHangingPoint<
  T extends Pick<OwnSymbol, "path" | "detailPath">,
>(symbol: T, fromLeftMm: number, fromBackMm: number): T {
  const size = sizeOf(symbol);
  if (!size) return symbol;
  return {
    ...symbol,
    ...transformed(symbol, [
      1,
      0,
      0,
      1,
      size.hangFromLeftMm - fromLeftMm,
      size.hangFromBackMm - fromBackMm,
    ]),
  };
}

/**
 * Turns shapes into a symbol's two paths: `widthMm` wide, hanging from its middle. Closed
 * shapes make the outline, which the editor fills so the symbol hides the bar behind it, and
 * open lines are drawn inside it. `flipY` is for shapes read from SVG, where y runs down the
 * page: the top of the picture becomes the symbol's front.
 */
export function symbolPaths(
  subpaths: Subpath[],
  widthMm: number,
  flipY: boolean,
): { path: string; detailPath: string } {
  const box = boundsOf(subpaths);
  if (!box || box.maxX - box.minX <= 0)
    throw new Error("The drawing has no width.");
  const k = widthMm / (box.maxX - box.minX);
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const matrix: Matrix = flipY
    ? [k, 0, 0, -k, -k * cx, k * cy]
    : [k, 0, 0, k, -k * cx, -k * cy];
  const placed = subpaths.map((s) => transformSubpath(matrix, s));
  const path = writePathData(placed.filter((s) => s.closed));
  const detailPath = writePathData(placed.filter((s) => !s.closed));
  if (
    path.length > MAX_PATH_CHARACTERS ||
    detailPath.length > MAX_PATH_CHARACTERS
  )
    throw new Error(
      "That drawing has too much detail for a symbol. Simplify it, then try again.",
    );
  return { path, detailPath };
}

/** A plan's fixture type made from one of these. The plan keeps the drawing itself. */
export function fixtureTypeFromOwn(symbol: OwnSymbol, id: string): FixtureType {
  const size = sizeOf(symbol);
  return {
    id,
    name: symbol.name,
    shortName: symbol.shortName,
    manufacturer: symbol.manufacturer,
    wattage: symbol.wattage,
    weightKg: symbol.weightKg,
    lamp: "",
    frameSize: "",
    beamAngle: null,
    fieldAngle: null,
    modes: [],
    symbol: {
      key: OWN_PREFIX + symbol.id,
      path: symbol.path,
      detailPath: symbol.detailPath,
    },
    cells: 1,
    labels:
      UNLIT_CATEGORIES.includes(symbol.category) || !size
        ? []
        : [
            {
              field: "channel",
              // The middle of the symbol, wherever it hangs from.
              offset: {
                x: Math.round((size.box.minX + size.box.maxX) / 2),
                y: Math.round((size.box.minY + size.box.maxY) / 2),
              },
              frame: "none",
              sizePaperMm: 2.5,
              bold: false,
              italic: false,
            },
          ],
    assetTypeUuid: symbol.assetTypeUuid,
  };
}

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Those of the organisation's own symbols that match what was typed, best first. */
export function searchOwnSymbols(symbols: OwnSymbol[], text: string) {
  const typed = plain(text);
  if (!typed) return symbols;
  const squashed = typed.replace(/ /g, "");
  const words = typed.split(" ");
  const scored = symbols.flatMap((symbol) => {
    const names = [symbol.name, symbol.shortName, ...symbol.aliases].map(plain);
    const all = [...names, plain(symbol.manufacturer)].join(" ");
    let score = 0;
    names.forEach((name, i) => {
      const weight = i === 0 ? 1 : 0.9;
      if (name === typed) score = Math.max(score, 100 * weight);
      else if (name.startsWith(typed)) score = Math.max(score, 60 * weight);
      else if (name.replace(/ /g, "").includes(squashed))
        score = Math.max(score, 30 * weight);
    });
    if (!score && words.every((word) => (" " + all).includes(" " + word)))
      score = 20;
    return score ? [{ symbol, score }] : [];
  });
  return scored.sort((a, b) => b.score - a.score).map((s) => s.symbol);
}

/** How many bytes a symbol takes when it's saved. */
export const savedBytes = (symbol: OwnSymbol) =>
  new TextEncoder().encode(JSON.stringify(symbol)).length;
