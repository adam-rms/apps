import type { SymbolSpec } from "./draw";

export const SYMBOL_CATEGORIES = [
  "profile",
  "fresnel",
  "pc",
  "par",
  "flood",
  "batten",
  "moving",
  "effect",
  "followspot",
  "atmosphere",
  "other",
  "accessory",
  "control",
  "staging",
  "sound",
  "video",
  "equipment",
] as const;
/** Categories of things that aren't lights, so take no channel number. */
export const UNLIT_CATEGORIES: readonly SymbolCategory[] = [
  "accessory",
  "control",
  "staging",
  "sound",
  "video",
  "equipment",
];
export type SymbolCategory = (typeof SYMBOL_CATEGORIES)[number];

/**
 * How the drawn size was arrived at:
 * - "published": the maker's own stated length and width.
 * - "diagram": read from the maker's dimension drawing, where which figure is which is our reading.
 * - "nominal": a typical size for its class. Every generic symbol, and any fixture whose maker's
 *   dimensions we haven't found.
 */
export type SizeFrom = "published" | "diagram" | "nominal";

/** One fixture in the library: what it is, what's known about it, and what its symbol is drawn from. */
export interface LibraryFixture {
  /** Never changes: plans keep it as their fixture type's `symbol.key`. */
  key: string;
  name: string;
  shortName: string;
  /** Empty for a generic symbol. */
  manufacturer: string;
  category: SymbolCategory;
  draw: SymbolSpec;
  sizeFrom: SizeFrom;
  // Everything below is the maker's published figure, or left empty. Nothing is estimated.
  wattage?: number;
  weightKg?: number;
  lamp?: string;
  frameSize?: string;
  /** In degrees, where they're fixed. */
  beamAngle?: number;
  fieldAngle?: number;
  /** In degrees, narrowest to widest, where the beam zooms. */
  zoom?: [number, number];
  modes?: { name: string; addresses: number }[];
  /** Other names people search by. Filled in from `aliases.ts`. */
  aliases: string[];
  /** Where each figure came from. */
  sources?: { url: string; gives: string }[];
  note?: string;
}

/** A fixture as its data file writes it, before its aliases are joined on. */
export type LibraryEntry = Omit<LibraryFixture, "aliases">;
