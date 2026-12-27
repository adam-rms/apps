// Where each fixture's labels are drawn in a layout. A label is drawn where its type puts it,
// or where it was dragged to on that fixture. The one exception is worked out here, as it
// depends on what's hung round the fixture: a plain number that would hide a small symbol is
// written beside it, but only where nothing else is.
import type { LabelSlot, PlanDocument, Point } from "../model";
import { labelText } from "./cells";
import { add, rotate, sub } from "./geometry";
import { besideSymbol, hidesSymbol, placeOf, symbolReach } from "./labels";
import { fixturePlace, positionsById, sheet, type Layout } from "./layout";
import { textWidth } from "./texts";

type Field = LabelSlot["field"];
type Moved = Map<string, Partial<Record<Field, Point>>>;

const cache = new WeakMap<PlanDocument, Partial<Record<Layout, Moved>>>();

/**
 * The labels written beside their symbols in a layout, by fixture and field, as offsets from
 * the fixture's hanging point in its symbol's frame. Every other label is where its fixture's
 * `labelOffsets` or its type's slot puts it. A label is never moved onto or behind another
 * fixture: with no clear side it stays on its own symbol.
 */
export function movedLabels(plan: PlanDocument, layout: Layout): Moved {
  const known = cache.get(plan)?.[layout];
  if (known) return known;
  const { scale } = sheet(plan, layout);
  const positions = positionsById(plan);
  const types = new Map(plan.fixtureTypes.map((type) => [type.id, type]));
  const drawn = plan.fixtures.flatMap((fixture) => {
    const type = types.get(fixture.typeId);
    return type
      ? [
          {
            fixture,
            type,
            reach: symbolReach(type),
            ...fixturePlace(fixture, layout, positions),
          },
        ]
      : [];
  });
  /** Whether a label of this size, centred on a point of the plan, would touch a symbol. */
  const touches = (point: Point, half: number, not: string) =>
    drawn.some((other) => {
      if (other.fixture.id === not) return false;
      const local = rotate(sub(point, other.at), -other.rotation);
      return (
        Math.abs(local.x) < other.reach.side + half &&
        local.y < other.reach.front + half &&
        local.y > -other.reach.back - half
      );
    });

  const moved: Moved = new Map();
  for (const { fixture, type, at, rotation } of drawn)
    for (const slot of type.labels) {
      if (
        slot.frame !== "none" ||
        fixture.labelOffsets[slot.field] ||
        fixture.hiddenLabels.includes(slot.field) ||
        placeOf(type, slot) !== "inside"
      )
        continue;
      const text = labelText(fixture, slot.field, plan);
      if (!text) continue;
      const size = slot.sizePaperMm * scale;
      const width = textWidth(text, size, slot.bold);
      if (!hidesSymbol(type, width, size)) continue;
      const clear = besideSymbol(type, slot, width, size).find(
        (offset) =>
          !touches(add(at, rotate(offset, rotation)), width / 2, fixture.id),
      );
      if (clear)
        moved.set(fixture.id, {
          ...moved.get(fixture.id),
          [slot.field]: clear,
        });
    }
  cache.set(plan, { ...cache.get(plan), [layout]: moved });
  return moved;
}

/** Where one of a fixture's labels is drawn, from its hanging point in its symbol's frame. */
export function labelOffset(
  moved: Moved,
  fixture: PlanDocument["fixtures"][number],
  slot: LabelSlot,
): Point {
  return (
    fixture.labelOffsets[slot.field] ??
    moved.get(fixture.id)?.[slot.field] ??
    slot.offset
  );
}
