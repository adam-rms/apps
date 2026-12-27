// Every piece of text on the plan as it's drawn in a layout: where, how big and at what angle.
// It's worked out here, away from the drawing itself, so that checks on the printed sheet read
// the same places the drawing uses.
import { labelText } from "./cells";
import { labelOffset, movedLabels } from "./labelPlaces";
import type { LabelSlot, Note, PlanDocument, Point, Position } from "../model";
import { add, angleOf, rotate } from "./geometry";
import {
  fixturePlace,
  positionPath,
  positionsById,
  sheet,
  shownIn,
  type Layout,
} from "./layout";
import { positionNameText, type Units } from "./units";

export interface PlanTextItem {
  /** The fixture, position or note it belongs to. */
  ownerId: string;
  kind: "label" | "position-name" | "note";
  /** For a label, the field it shows. */
  field?: LabelSlot["field"];
  /** What's written. A note can have several lines. */
  text: string;
  /** The point it's written at, in the plan's millimetres. */
  at: Point;
  /** Degrees anticlockwise. Labels and position names read upright, so theirs is 0. */
  rotation: number;
  /** Its height in the plan's millimetres: its size on paper times the sheet's scale. */
  size: number;
  sizePaperMm: number;
  /** Which part of each line sits on `at`. */
  anchor: "start" | "middle" | "end";
  bold: boolean;
  italic: boolean;
}

/** A position's name as it's written at one or both ends, where its `nameOffset` puts it. */
export function positionNames(
  position: Position,
  layout: Layout,
  units: Units,
  scale: number,
): PlanTextItem[] {
  const path = positionPath(position, layout);
  const size = position.nameSizePaperMm * scale;
  const style = {
    ownerId: position.id,
    kind: "position-name" as const,
    text: positionNameText(position, units),
    rotation: 0,
    size,
    sizePaperMm: position.nameSizePaperMm,
    bold: position.nameBold,
    italic: position.nameItalic,
  };
  const nameAt = (end: "start" | "end"): PlanTextItem => {
    const first = end === "start";
    const tip = first ? path[0] : path[path.length - 1];
    const moved = position.nameOffset;
    if (moved)
      return {
        ...style,
        at: add(tip, { x: first ? moved.x : -moved.x, y: moved.y }),
        anchor: "middle",
      };
    const inner = first ? path[1] : path[path.length - 2];
    // Written just beyond the end, away from the bar. A boom's name is written on its side
    // nearer the centre line, clear of the wings, where its fixtures are drawn.
    const out = inner ? angleOf(inner, tip) : tip.x < 0 ? 0 : 180;
    const direction = rotate({ x: 1, y: 0 }, out);
    const sideways = Math.abs(direction.x) < 0.3;
    return {
      ...style,
      at: add(tip, {
        x: direction.x * size,
        y: direction.y * size * (sideways ? 1.2 : 1),
      }),
      anchor: sideways ? "middle" : direction.x > 0 ? "start" : "end",
    };
  };
  const names: PlanTextItem[] = [];
  if (position.nameShown === "start" || position.nameShown === "both")
    names.push(nameAt("start"));
  if (
    path.length > 1 &&
    (position.nameShown === "end" || position.nameShown === "both")
  )
    names.push(nameAt("end"));
  return names;
}

/**
 * The text drawn in a layout, in drawing order. With `print`, layers that aren't printed are
 * left out, as they are from the printed sheet.
 */
export function planTexts(
  plan: PlanDocument,
  layout: Layout,
  { print = false }: { print?: boolean } = {},
): PlanTextItem[] {
  const { scale } = sheet(plan, layout);
  const positions = positionsById(plan);
  const types = new Map(plan.fixtureTypes.map((type) => [type.id, type]));
  const texts: PlanTextItem[] = [];
  const moved = movedLabels(plan, layout);

  for (const layer of plan.layers) {
    if (!layer.visible || (print && !layer.printed)) continue;
    const on = <T extends { layerId: string }>(list: T[]) =>
      list.filter((item) => item.layerId === layer.id);

    for (const position of on(plan.positions))
      texts.push(...positionNames(position, layout, plan.page.units, scale));

    for (const fixture of on(plan.fixtures)) {
      const drawn = fixturePlace(fixture, layout, positions);
      for (const slot of types.get(fixture.typeId)?.labels ?? []) {
        const text = labelText(fixture, slot.field, plan);
        if (!text || fixture.hiddenLabels.includes(slot.field)) continue;
        const size = slot.sizePaperMm * scale;
        const offset = labelOffset(moved, fixture, slot);
        texts.push({
          ownerId: fixture.id,
          kind: "label",
          field: slot.field,
          text,
          at: add(drawn.at, rotate(offset, drawn.rotation)),
          rotation: 0,
          size,
          sizePaperMm: slot.sizePaperMm,
          anchor: "middle",
          bold: slot.bold,
          italic: slot.italic,
        });
      }
    }

    for (const note of on(plan.notes)) {
      if (!shownIn(note, layout) || !note.text.trim()) continue;
      texts.push({
        ownerId: note.id,
        kind: "note",
        text: note.text,
        at: note.at,
        rotation: note.rotation,
        size: note.sizePaperMm * scale,
        sizePaperMm: note.sizePaperMm,
        anchor:
          note.align === "left"
            ? "start"
            : note.align === "right"
              ? "end"
              : "middle",
        bold: note.bold,
        italic: note.italic,
      });
    }
  }
  return texts;
}

/** A text's lines. Text brought in from elsewhere can break its lines with other characters than "\n". */
export const textLines = (text: string) =>
  text.split(/\r\n|[\n\r\u2028\u2029]/);

/**
 * The four corners of the box a note's background fills, in the plan's millimetres: its lines
 * at their full height, and a little more all round.
 */
export function noteBox(
  note: Pick<
    Note,
    "at" | "text" | "sizePaperMm" | "bold" | "rotation" | "align"
  >,
  scale: number,
): Point[] {
  const size = note.sizePaperMm * scale;
  const lines = textLines(note.text);
  const pad = size * 0.15;
  const width =
    Math.max(...lines.map((line) => textWidth(line, size, note.bold))) +
    pad * 2;
  const half = (size * 1.2 * lines.length) / 2 + pad;
  const left =
    note.align === "left"
      ? -pad
      : note.align === "right"
        ? pad - width
        : -width / 2;
  return [
    { x: left, y: -half },
    { x: left + width, y: -half },
    { x: left + width, y: half },
    { x: left, y: half },
  ].map((corner) => add(note.at, rotate(corner, note.rotation)));
}

// Helvetica's own widths for the characters from space to "~", in thousandths of the text's
// size. The drawing's font and the PDF's are both Helvetica, or a font made to the same widths.
const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584,
  584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278,
  278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
  500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584,
];

/** How wide a line of Helvetica is. Bold runs a little wider, and other characters count as a digit. */
export function textWidth(line: string, size: number, bold = false): number {
  let width = 0;
  for (const character of line)
    width += WIDTHS[character.charCodeAt(0) - 32] ?? 556;
  return (width / 1000) * size * (bold ? 1.06 : 1);
}

/**
 * The four corners of the box a text fills, in the plan's millimetres. Lines are 1.2 of the size
 * apart and spread evenly about `at`, as they're drawn.
 */
export function textCorners(item: PlanTextItem): Point[] {
  const lines = textLines(item.text);
  const width = Math.max(
    ...lines.map((line) => textWidth(line, item.size, item.bold)),
  );
  // Capitals and digits stand about 0.72 of the size tall, centred on each line's point.
  const half = (item.size * (0.72 + (lines.length - 1) * 1.2)) / 2;
  const left =
    item.anchor === "start" ? 0 : item.anchor === "end" ? -width : -width / 2;
  return [
    { x: left, y: -half },
    { x: left + width, y: -half },
    { x: left + width, y: half },
    { x: left, y: half },
  ].map((corner) => add(item.at, rotate(corner, item.rotation)));
}
