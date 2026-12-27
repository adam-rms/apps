// The plan's fixtures as rows: each fixture with its type and position looked up, and the
// columns paperwork can show for it. Everything here reads the plan document and nothing else.
import type {
  Fixture,
  FixtureType,
  PlanDocument,
  Point,
  Position,
} from "../model";
import {
  addressesTaken,
  cellAddresses,
  cellsOf,
  joined,
} from "../canvas/cells";

export interface Row {
  fixture: Fixture;
  /** Undefined if the document has lost the fixture's type. */
  type: FixtureType | undefined;
  position: Position | undefined;
  /** Where its position comes in the plan's list, for sorting. After every position if it has none. */
  positionIndex: number;
  /**
   * Which cell of its fixture this row is, from 1, when the fixture's type has several cells and
   * the rows are one for each (`cellRows`). Null for a row that stands for the whole fixture.
   */
  cell: number | null;
  /** The share of the fixture's wattage and weight this row carries: a quarter for one cell of four. */
  share: number;
}

export function planRows(plan: PlanDocument): Row[] {
  const types = new Map(plan.fixtureTypes.map((type) => [type.id, type]));
  const positions = new Map(
    plan.positions.map((position, index) => [position.id, { position, index }]),
  );
  return plan.fixtures.map((fixture) => {
    const found = fixture.positionId
      ? positions.get(fixture.positionId)
      : undefined;
    return {
      fixture,
      type: types.get(fixture.typeId),
      position: found?.position,
      positionIndex: found?.index ?? plan.positions.length,
      cell: null,
      share: 1,
    };
  });
}

/** How many separately controlled cells a row's fixture has. */
export const cellCount = (row: Row) => row.type?.cells ?? 1;

/**
 * One row for each thing a channel controls: a fixture, or each cell of a fixture with several,
 * such as each circuit of a batten. A cell's row carries that cell's channel, dimmer, circuit,
 * address and colour in place of the fixture's own, so a report reads either the same way.
 */
export function cellRows(plan: PlanDocument): Row[] {
  return planRows(plan).flatMap((row) => {
    const count = cellCount(row);
    if (count === 1) return [row];
    return cellsOf(row.fixture, count).map((cell, index) => ({
      ...row,
      fixture: { ...row.fixture, ...cell },
      cell: index + 1,
      share: 1 / count,
    }));
  });
}

/**
 * How many DMX addresses a row takes: its fixture's mode's count, or 1 for a dimmed lantern. A row
 * for one cell of a fixture with several takes that cell's share of them.
 */
export function footprint(row: Row): number {
  const { fixture, type } = row;
  return row.cell === null
    ? addressesTaken(type, fixture.mode).all
    : cellAddresses(type, fixture.mode, row.cell - 1);
}

/** A fixture with an address and no universe is in universe 1. */
export const universeOf = (fixture: Fixture) => fixture.universe ?? 1;

/**
 * What a row shows for a field each cell has its own of. A row for a whole fixture with several
 * cells shows them all, a run of numbers as "11-14".
 */
function cellValue(
  row: Row,
  field: "channel" | "dimmer" | "circuit" | "colour",
) {
  if (row.cell !== null || cellCount(row) === 1) return row.fixture[field];
  return joined(
    cellsOf(row.fixture, cellCount(row)).map((cell) => cell[field]),
  );
}

function rowAddress(row: Row): string {
  if (row.cell !== null || cellCount(row) === 1)
    return addressText(row.fixture);
  const cells = cellsOf(row.fixture, cellCount(row)).filter(
    (cell) => cell.address !== null,
  );
  const universes = new Set(cells.map((cell) => cell.universe ?? 1));
  return universes.size === 1
    ? `${[...universes][0]}/${joined(cells.map((cell) => String(cell.address)))}`
    : joined(cells.map((cell) => `${cell.universe ?? 1}/${cell.address}`));
}

/** The fields each cell of a fixture has its own of. */
export const CELL_COLUMNS: ColumnKey[] = [
  "channel",
  "dimmer",
  "circuit",
  "address",
  "colour",
];

/** "2/101", the way an address is written with its universe. */
export function addressText(fixture: Fixture): string {
  return fixture.address === null
    ? ""
    : `${universeOf(fixture)}/${fixture.address}`;
}

/**
 * How far along its position a fixture hangs, for numbering units. A position with one point,
 * such as a boom, counts down from the top.
 */
export function distanceAlong(position: Position, fixture: Fixture): number {
  const path = position.path;
  if (path.length === 1) return -(fixture.z ?? 0);
  let best = { distance: Infinity, along: 0 };
  let travelled = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i];
    const b = path[i + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const t =
      length === 0
        ? 0
        : Math.min(
            1,
            Math.max(
              0,
              ((fixture.at.x - a.x) * (b.x - a.x) +
                (fixture.at.y - a.y) * (b.y - a.y)) /
                length ** 2,
            ),
          );
    const nearest: Point = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    };
    const distance = Math.hypot(
      fixture.at.x - nearest.x,
      fixture.at.y - nearest.y,
    );
    if (distance < best.distance)
      best = { distance, along: travelled + length * t };
    travelled += length;
  }
  return best.along;
}

// --- Columns ---

/** A column's key: a built-in one, or `custom:<name>` for one of the organisation's own. */
export type ColumnKey = string;

export interface Column {
  key: ColumnKey;
  label: string;
  value: (row: Row) => string;
  /** Whether the fixture table can change it. Wattage and weight belong to the type. */
  editable: boolean;
  /** A number to total, such as wattage. Null where it isn't known, which is never taken as 0. */
  total?: (row: Row) => number | null;
}

/** A total of weights or wattages, some of which may not be known. */
export interface Tally {
  /** The sum of the ones that are known. The least the whole can be. */
  known: number;
  /** How many fixtures have none, because their type has none or the type itself is lost. */
  unknown: number;
}

export function tally(rows: Row[], of: (row: Row) => number | null): Tally {
  let known = 0;
  const unknown = new Set<string>();
  for (const row of rows) {
    const value = of(row);
    if (value === null) unknown.add(row.fixture.id);
    else known += value;
  }
  return { known: Math.round(known * 10) / 10, unknown: unknown.size };
}

/** A row's weight, or for one cell of several its share. Null if its type has none. */
export const rowWeight = (row: Row) =>
  row.type?.weightKg == null ? null : row.type.weightKg * row.share;
export const rowWattage = (row: Row) =>
  row.type?.wattage == null ? null : row.type.wattage * row.share;

/**
 * A total as a report writes it. A fixture with no figure is never counted as nothing: the total
 * is then the least it can be, and says how many fixtures it leaves out.
 */
export const tallyText = ({ known, unknown }: Tally) =>
  !unknown
    ? String(known)
    : known
      ? `At least ${known} (${unknown} not known)`
      : "Not known";

const column = (
  key: string,
  label: string,
  value: (row: Row) => string,
  editable = true,
): Column => ({ key, label, value, editable });

const number = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : String(value);

/** A fixture's wattage or weight, or for one cell of several its share, so a column adds up to its total. */
const shared = (row: Row, value: number | null | undefined) =>
  number(
    value === null || value === undefined
      ? value
      : Math.round(value * row.share * 10) / 10,
  );

export const COLUMNS: Column[] = [
  column("position", "Position", (row) => row.position?.name ?? ""),
  column("unit", "Unit", (row) =>
    (row.fixture.unit + (row.cell === null ? "" : ` cell ${row.cell}`)).trim(),
  ),
  column("type", "Type", (row) => row.type?.name ?? ""),
  column("purpose", "Purpose", (row) => row.fixture.purpose),
  column("channel", "Channel", (row) => cellValue(row, "channel")),
  column("dimmer", "Dimmer", (row) => cellValue(row, "dimmer")),
  column("address", "Address", rowAddress),
  column("mode", "Mode", (row) => row.fixture.mode),
  column("addresses", "Addresses", (row) => String(footprint(row)), false),
  column("circuit", "Circuit", (row) => cellValue(row, "circuit")),
  column("colour", "Colour", (row) => cellValue(row, "colour")),
  column("frost", "Frost", (row) => row.fixture.frost),
  column("gobo", "Gobo", (row) => row.fixture.gobo),
  column("accessories", "Accessories", (row) =>
    row.fixture.accessories.join(", "),
  ),
  column("focusNote", "Focus note", (row) => row.fixture.focusNote),
  column("notes", "Notes", (row) => row.fixture.notes),
  column("inUse", "In use", (row) => (row.fixture.inUse ? "Yes" : "Spare")),
  {
    ...column(
      "wattage",
      "Wattage",
      (row) => shared(row, row.type?.wattage),
      false,
    ),
    total: rowWattage,
  },
  {
    ...column(
      "weight",
      "Weight (kg)",
      (row) => shared(row, row.type?.weightKg),
      false,
    ),
    total: rowWeight,
  },
];

const CUSTOM = "custom:";

/** The built-in columns, then one for each custom field any fixture has. */
export function planColumns(plan: PlanDocument): Column[] {
  const names = new Set<string>();
  for (const fixture of plan.fixtures)
    for (const name of Object.keys(fixture.custom)) names.add(name);
  return [...COLUMNS, ...[...names].sort().map(customColumn)];
}

export const customColumn = (name: string): Column =>
  column(CUSTOM + name, name, (row) => row.fixture.custom[name] ?? "");

/** The name of the custom field a column key is for, or null for a built-in column. */
export const customName = (key: ColumnKey) =>
  key.startsWith(CUSTOM) ? key.slice(CUSTOM.length) : null;

// --- Sorting ---

const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

/**
 * Orders text the way paperwork reads: 2 before 10, "12a" after 12, "(45)" with 45, and blanks
 * last.
 */
export function compareText(a: string, b: string): number {
  const [x, y] = [a, b].map((value) => value.replace(/[()[\]\s]/g, ""));
  if (!x || !y) return x ? -1 : y ? 1 : 0;
  return collator.compare(x, y);
}

/** Compares rows by a column. Position follows the plan's own order, and address its universe. */
export function compareBy(key: ColumnKey, columns = COLUMNS) {
  if (key === "position")
    return (a: Row, b: Row) => a.positionIndex - b.positionIndex;
  if (key === "address")
    return (a: Row, b: Row) =>
      Number(a.fixture.address === null) - Number(b.fixture.address === null) ||
      universeOf(a.fixture) - universeOf(b.fixture) ||
      (a.fixture.address ?? 0) - (b.fixture.address ?? 0);
  const found = columns.find((column) => column.key === key);
  const value = found?.value ?? customColumn(customName(key) ?? key).value;
  const total = found?.total;
  if (total) return (a: Row, b: Row) => (total(a) ?? 0) - (total(b) ?? 0);
  return (a: Row, b: Row) => compareText(value(a), value(b));
}

/** Sorts by each key in turn. The sort is stable, so equal rows keep the plan's order. */
export function sortRows(
  rows: Row[],
  keys: ColumnKey[],
  columns = COLUMNS,
): Row[] {
  const compares = keys.map((key) => compareBy(key, columns));
  return [...rows].sort((a, b) => {
    for (const compare of compares) {
      const result = compare(a, b);
      if (result) return result;
    }
    return 0;
  });
}
