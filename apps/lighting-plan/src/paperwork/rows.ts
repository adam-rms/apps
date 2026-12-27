// The plan's fixtures as rows: each fixture with its type and position looked up, and the
// columns paperwork can show for it. Everything here reads the plan document and nothing else.
import type {
  Fixture,
  FixtureType,
  PlanDocument,
  Point,
  Position,
} from "../model";

export interface Row {
  fixture: Fixture;
  /** Undefined if the document has lost the fixture's type. */
  type: FixtureType | undefined;
  position: Position | undefined;
  /** Where its position comes in the plan's list, for sorting. After every position if it has none. */
  positionIndex: number;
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
    };
  });
}

/** How many DMX addresses a fixture takes: its mode's count, or 1 for a dimmed lantern. */
export function footprint({ fixture, type }: Row): number {
  const modes = type?.modes ?? [];
  const mode =
    modes.find((mode) => mode.name === fixture.mode) ??
    (modes.length === 1 ? modes[0] : undefined);
  return mode?.addresses ?? 1;
}

/** A fixture with an address and no universe is in universe 1. */
export const universeOf = (fixture: Fixture) => fixture.universe ?? 1;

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
  /** A number to total, such as wattage. */
  total?: (row: Row) => number;
}

const column = (
  key: string,
  label: string,
  value: (row: Row) => string,
  editable = true,
): Column => ({ key, label, value, editable });

const number = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : String(value);

export const COLUMNS: Column[] = [
  column("position", "Position", (row) => row.position?.name ?? ""),
  column("unit", "Unit", (row) => row.fixture.unit),
  column("type", "Type", (row) => row.type?.name ?? ""),
  column("purpose", "Purpose", (row) => row.fixture.purpose),
  column("channel", "Channel", (row) => row.fixture.channel),
  column("dimmer", "Dimmer", (row) => row.fixture.dimmer),
  column("address", "Address", (row) => addressText(row.fixture)),
  column("mode", "Mode", (row) => row.fixture.mode),
  column("addresses", "Addresses", (row) => String(footprint(row)), false),
  column("circuit", "Circuit", (row) => row.fixture.circuit),
  column("colour", "Colour", (row) => row.fixture.colour),
  column("frost", "Frost", (row) => row.fixture.frost),
  column("gobo", "Gobo", (row) => row.fixture.gobo),
  column("accessories", "Accessories", (row) =>
    row.fixture.accessories.join(", "),
  ),
  column("focusNote", "Focus note", (row) => row.fixture.focusNote),
  column("notes", "Notes", (row) => row.fixture.notes),
  column("inUse", "In use", (row) => (row.fixture.inUse ? "Yes" : "Spare")),
  {
    ...column("wattage", "Wattage", (row) => number(row.type?.wattage), false),
    total: (row) => row.type?.wattage ?? 0,
  },
  {
    ...column(
      "weight",
      "Weight (kg)",
      (row) => number(row.type?.weightKg),
      false,
    ),
    total: (row) => row.type?.weightKg ?? 0,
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
  if (total) return (a: Row, b: Row) => total(a) - total(b);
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
