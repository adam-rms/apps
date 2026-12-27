import type { Cell, Fixture, LabelSlot } from "../model/schema";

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

/**
 * The fixture with its later cells' channels and addresses counted on from the first's, where
 * those are numbers. `footprint` is how many addresses each cell takes.
 */
export function numberCells(
  fixture: Fixture,
  count: number,
  footprint = 1,
): Fixture {
  const channel = /^\d+$/.test(fixture.channel)
    ? Number(fixture.channel)
    : null;
  let next = fixture;
  for (let i = 1; i < count; i++) {
    const address =
      fixture.address === null ? null : fixture.address + i * footprint;
    next = withCell(next, i, {
      ...(channel === null ? {} : { channel: String(channel + i) }),
      ...(address === null || address > 512
        ? {}
        : { address, universe: fixture.universe }),
    });
  }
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
export function labelText(fixture: Fixture, field: LabelSlot["field"]): string {
  const cells = cellsOf(fixture, fixture.otherCells.length + 1);
  switch (field) {
    case "address": {
      // A run in one universe reads "2/101-104".
      const all = cells.filter((cell) => cell.address !== null);
      const universes = new Set(all.map((cell) => cell.universe));
      if (all.length > 1 && universes.size === 1) {
        const numbers = joined(all.map((cell) => String(cell.address)));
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
