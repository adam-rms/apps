// Where a fixture type's labels sit round its symbol. A type stores each label's offset, so the
// choices here ("in front", "behind") are worked out from the symbol's size and read back from
// the offsets.
import type { FixtureType, LabelSlot, Point } from "../model";
import { pathBounds } from "./geometry";

/** What each label is called, in the details panel and on the printed key. */
export const FIELD_NAMES: Record<LabelSlot["field"], string> = {
  unit: "Unit",
  channel: "Channel",
  dimmer: "Dimmer",
  address: "Address",
  circuit: "Circuit",
  colour: "Colour",
  frost: "Frost",
  gobo: "Gobo",
  purpose: "Purpose",
  notes: "Notes",
  height: "Height",
};

export type Place = "inside" | "front" | "behind" | "left" | "right";

export const PLACES: { value: Place; label: string }[] = [
  { value: "inside", label: "Inside" },
  { value: "front", label: "In front" },
  { value: "behind", label: "Behind" },
  { value: "left", label: "To the left" },
  { value: "right", label: "To the right" },
];

/** How far a symbol reaches from its hanging point: to its front, its back and each side. */
export function symbolReach(type: FixtureType) {
  const box = pathBounds(type.symbol.path);
  if (!box) return { front: 200, back: 200, side: 150 };
  // A symbol's path is in the plan's frame, with its front towards +y.
  return {
    front: Math.max(0, box.y1),
    back: Math.max(0, -box.y0),
    side: Math.max(Math.abs(box.x0), Math.abs(box.x1)),
  };
}

/** Which side of its symbol a label sits on, from its offset. */
export function placeOf(type: FixtureType, slot: LabelSlot): Place {
  const { front, back, side } = symbolReach(type);
  const { x, y } = slot.offset;
  if (y > front) return "front";
  if (y < -back) return "behind";
  if (x < -side) return "left";
  if (x > side) return "right";
  return "inside";
}

/**
 * The type's labels with one field put at `place`, or taken off with null. Labels that share a
 * place stack outwards from the symbol in the order they were added. `scale` is the sheet's, so
 * the gaps suit the size the labels print at.
 */
export function placeLabel(
  type: FixtureType,
  field: LabelSlot["field"],
  place: Place | null,
  scale: number,
): LabelSlot[] {
  const placed = type.labels
    .filter((slot) => slot.field !== field)
    .map((slot) => ({ slot, place: placeOf(type, slot) }));
  if (place) {
    const old = type.labels.find((slot) => slot.field === field);
    placed.push({
      place,
      slot: old ?? {
        field,
        offset: { x: 0, y: 0 },
        frame: field === "channel" ? "circle" : "none",
        sizePaperMm: 2.5,
        bold: false,
        italic: false,
      },
    });
  }
  const { front, back, side } = symbolReach(type);
  const stacked: Record<Place, number> = {
    inside: 0,
    front: 0,
    behind: 0,
    left: 0,
    right: 0,
  };
  const inside = placed.filter((p) => p.place === "inside").length;
  return placed.map(({ slot, place: where }) => {
    const line = slot.sizePaperMm * scale * 1.7;
    const n = stacked[where]++;
    const out = line * (n + 0.75);
    const width = line * 1.2;
    const offset =
      where === "front"
        ? { x: 0, y: front + out }
        : where === "behind"
          ? { x: 0, y: -back - out }
          : where === "left"
            ? { x: -side - width * (n + 0.75), y: 0 }
            : where === "right"
              ? { x: side + width * (n + 0.75), y: 0 }
              : { x: 0, y: ((inside - 1) / 2 - n) * line };
    return { ...slot, offset };
  });
}

/**
 * Whether a plain label set inside a symbol hides it: the label would cover nearly half of
 * the symbol's box or more. A bracketed number on a long profile doesn't, and one on a small LED
 * unit does.
 */
export function hidesSymbol(
  type: FixtureType,
  textWidthMm: number,
  sizeMm: number,
): boolean {
  const { front, back, side } = symbolReach(type);
  return textWidthMm * sizeMm > 0.45 * (side * 2) * (front + back);
}

/**
 * Where else a label that hides its symbol could be written, nearest choice first: behind the
 * symbol, in front of it, then to either side. Sides another of the type's labels already
 * uses are left out.
 */
export function besideSymbol(
  type: FixtureType,
  slot: LabelSlot,
  textWidthMm: number,
  sizeMm: number,
): Point[] {
  const { front, back, side } = symbolReach(type);
  const taken = new Set(
    type.labels
      .filter((other) => other !== slot)
      .map((other) => placeOf(type, other)),
  );
  const across = side + textWidthMm / 2 + sizeMm * 0.4;
  const places: [Place, Point][] = [
    ["behind", { x: 0, y: -(back + sizeMm * 0.8) }],
    ["front", { x: 0, y: front + sizeMm * 0.8 }],
    ["right", { x: across, y: 0 }],
    ["left", { x: -across, y: 0 }],
  ];
  return places.filter(([place]) => !taken.has(place)).map(([, at]) => at);
}
