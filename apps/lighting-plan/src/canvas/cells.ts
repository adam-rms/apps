import type {
  Cell,
  Fixture,
  FixtureField,
  FixtureType,
  LabelSlot,
  PlanDocument,
} from "../model/schema";
import { formatHeight } from "./units";

/**
 * A fixture with several cells, such as a batten with four circuits, keeps paperwork for each.
 * Its own fields are its first cell's, and `otherCells` hold the rest in order.
 */

const EMPTY: Cell = {
  channel: "",
  dimmer: "",
  circuit: "",
  universe: null,
  address: null,
  colour: "",
};

/** Every cell of a fixture whose type has `count` of them, the first from its own fields. */
export function cellsOf(fixture: Fixture, count: number): Cell[] {
  const first: Cell = {
    channel: fixture.channel,
    dimmer: fixture.dimmer,
    circuit: fixture.circuit,
    universe: fixture.universe,
    address: fixture.address,
    colour: fixture.colour,
  };
  const cells = [first];
  for (let i = 1; i < Math.max(1, count); i++)
    cells.push(fixture.otherCells[i - 1] ?? EMPTY);
  return cells;
}

/** The fixture with cell `index` (0 is its first) changed. */
export function withCell(
  fixture: Fixture,
  index: number,
  patch: Partial<Cell>,
): Fixture {
  if (index === 0) return { ...fixture, ...patch };
  const otherCells = [...fixture.otherCells];
  while (otherCells.length < index) otherCells.push(EMPTY);
  otherCells[index - 1] = { ...otherCells[index - 1], ...patch };
  return { ...fixture, otherCells };
}

/** The mode a fixture is in: the one named, or its type's only one. */
export function modeOf(type: FixtureType | undefined, name: string) {
  const modes = type?.modes ?? [];
  return (
    modes.find((mode) => mode.name === name) ??
    (modes.length === 1 ? modes[0] : undefined)
  );
}

/**
 * The DMX addresses a fixture takes in a mode. `all` is the whole fixture's, `each` is one
 * cell's, and `stride` is how far each cell's first address is from the last cell's.
 *
 * A dimmed fixture takes one for each cell. In a mode, the cells share the mode's addresses
 * equally and any left over go with the last cell, so a four-cell batten in a 12-address mode
 * has cells at 1, 4, 7 and 10. A mode with fewer addresses than cells runs them as one, so
 * every cell has the fixture's own address.
 */
export function addressesTaken(type: FixtureType | undefined, mode: string) {
  const cells = Math.max(1, type?.cells ?? 1);
  const all = modeOf(type, mode)?.addresses;
  if (all === undefined) return { all: cells, each: 1, stride: 1 };
  if (all < cells) return { all, each: all, stride: 0 };
  const each = Math.floor(all / cells);
  return { all, each, stride: each };
}

/** How many addresses cell `index` (0 is the first) takes. The last has any left over. */
export function cellAddresses(
  type: FixtureType | undefined,
  mode: string,
  index: number,
) {
  const { all, each, stride } = addressesTaken(type, mode);
  const cells = Math.max(1, type?.cells ?? 1);
  return stride > 0 && index === cells - 1 ? all - each * (cells - 1) : each;
}

/** The fixture with its later cells' addresses set from its own, as its type and mode lay out. */
export function spaceCells(
  fixture: Fixture,
  type: FixtureType | undefined,
): Fixture {
  const cells = type?.cells ?? 1;
  if (cells < 2 || fixture.address === null) return fixture;
  const { stride } = addressesTaken(type, fixture.mode);
  let next = fixture;
  for (let i = 1; i < cells; i++) {
    const address = fixture.address + i * stride;
    next = withCell(
      next,
      i,
      address > 512
        ? { address: null, universe: null }
        : { address, universe: fixture.universe },
    );
  }
  return next;
}

/**
 * The fixture with its later cells' channels counted on from the first's, where that's a
 * number, and their addresses set as `spaceCells` does.
 */
export function numberCells(
  fixture: Fixture,
  type: FixtureType | undefined,
): Fixture {
  const count = type?.cells ?? 1;
  const channel = /^\d+$/.test(fixture.channel)
    ? Number(fixture.channel)
    : null;
  let next = spaceCells(fixture, type);
  if (channel !== null)
    for (let i = 1; i < count; i++)
      next = withCell(next, i, { channel: String(channel + i) });
  return next;
}

/** Values written as one: a run of whole numbers as "11-14", anything else listed once each. */
export function joined(values: string[]): string {
  const written = values.filter((value) => value !== "");
  if (written.length < 2) return written[0] ?? "";
  const run =
    written.every((value) => /^\d+$/.test(value)) &&
    written.every(
      (value, i) => i === 0 || Number(value) === Number(written[i - 1]) + 1,
    );
  if (run) return `${written[0]}-${written[written.length - 1]}`;
  return [...new Set(written)].join(", ");
}

const address = (cell: Cell) =>
  cell.address === null
    ? ""
    : cell.universe === null
      ? String(cell.address)
      : `${cell.universe}/${cell.address}`;

/** What a label shows for a fixture, covering every cell it has paperwork for. */
export function labelText(
  fixture: Fixture,
  field: LabelSlot["field"],
  plan: Pick<PlanDocument, "positions" | "page">,
): string {
  return field === "height"
    ? heightText(fixture, plan)
    : fieldText(fixture, field);
}

/**
 * A fixture's height as its label writes it, in the plan's units: its own height, or its
 * position's where it has none. Empty where neither is known.
 */
export function heightText(
  fixture: Fixture,
  plan: Pick<PlanDocument, "positions" | "page">,
): string {
  const z =
    fixture.z ??
    (fixture.positionId === null
      ? null
      : (plan.positions.find((p) => p.id === fixture.positionId)?.z ?? null));
  return z === null ? "" : formatHeight(z, plan.page.units);
}

/** One paperwork field of a fixture as its label writes it, for all its cells. */
export function fieldText(fixture: Fixture, field: FixtureField): string {
  const cells = cellsOf(fixture, fixture.otherCells.length + 1);
  switch (field) {
    case "address": {
      // A run in one universe reads "2/101-104".
      const all = cells.filter((cell) => cell.address !== null);
      const universes = new Set(all.map((cell) => cell.universe));
      if (all.length > 1 && universes.size === 1) {
        // Cells evenly spaced by more than one address are patched by the first alone.
        const gap = all[1].address! - all[0].address!;
        const even = all.every(
          (cell, i) => i === 0 || cell.address! - all[i - 1].address! === gap,
        );
        const numbers =
          even && gap !== 1
            ? String(all[0].address)
            : joined(all.map((cell) => String(cell.address)));
        const universe = all[0].universe;
        return universe === null ? numbers : `${universe}/${numbers}`;
      }
      return joined(cells.map(address));
    }
    case "channel":
    case "dimmer":
    case "circuit":
    case "colour":
      return joined(cells.map((cell) => cell[field]));
    default:
      return fixture[field];
  }
}
