// Changes to a plan from the paperwork. Each returns a new document and leaves the one it was
// given alone, so whatever holds the open plan can keep the old one as an undo step.
import { numberCells, spaceCells } from "../canvas/cells";
import type { Fixture, PlanDocument } from "../model";
import {
  cellCount,
  customName,
  distanceAlong,
  footprint,
  planRows,
  sortRows,
  type ColumnKey,
  type Row,
} from "./rows";

export type EditResult =
  { ok: true; plan: PlanDocument } | { ok: false; message: string };

/** The longest text each field holds, as the plan document allows. */
export const TEXT_FIELDS = {
  unit: 100,
  channel: 100,
  dimmer: 100,
  circuit: 100,
  mode: 100,
  colour: 100,
  frost: 100,
  gobo: 100,
  purpose: 200,
  focusNote: 2000,
  notes: 2000,
} as const;

const fail = (message: string): EditResult => ({ ok: false, message });

/** Reads "101" or "2/101" as an address, with its universe if one is given. */
export function parseAddress(
  value: string,
): { universe: number | null; address: number | null } | null {
  const text = value.trim();
  if (!text) return { universe: null, address: null };
  const match = /^(?:(\d+)\s*[/.:]\s*)?(\d+)$/.exec(text);
  if (!match) return null;
  const universe = match[1] ? Number(match[1]) : null;
  const address = Number(match[2]);
  if (address < 1 || address > 512) return null;
  if (universe !== null && (universe < 1 || universe > 32_768)) return null;
  return { universe, address };
}

/** What typing `value` into a column means for a fixture, or a message saying why it can't be. */
function patchFor(
  plan: PlanDocument,
  key: ColumnKey,
  value: string,
): { patch: (fixture: Fixture) => Partial<Fixture> } | { message: string } {
  const text = value.trim();
  if (key in TEXT_FIELDS) {
    const field = key as keyof typeof TEXT_FIELDS;
    if (text.length > TEXT_FIELDS[field])
      return {
        message: `Too long. Use ${TEXT_FIELDS[field]} characters or fewer.`,
      };
    // A colour set from the table goes in every cell of a fixture with several.
    if (field === "colour")
      return {
        patch: (fixture) => ({
          colour: text,
          otherCells: fixture.otherCells.map((cell) => ({
            ...cell,
            colour: text,
          })),
        }),
      };
    return { patch: () => ({ [field]: text }) };
  }
  const custom = customName(key);
  if (custom !== null) {
    if (text.length > 500)
      return { message: "Too long. Use 500 characters or fewer." };
    return {
      patch: (fixture) => {
        const { [custom]: _, ...rest } = fixture.custom;
        return { custom: text ? { ...rest, [custom]: text } : rest };
      },
    };
  }
  switch (key) {
    case "address": {
      const parsed = parseAddress(text);
      if (!parsed)
        return {
          message:
            "Enter an address from 1 to 512, with its universe first if it isn't 1, such as 2/101.",
        };
      return {
        patch: (fixture) => ({
          address: parsed.address,
          universe:
            parsed.address === null
              ? null
              : (parsed.universe ?? fixture.universe),
        }),
      };
    }
    case "inUse":
      return { patch: () => ({ inUse: !/^(spare|no|false|0|)$/i.test(text) }) };
    case "accessories": {
      const accessories = text
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      if (accessories.length > 20 || accessories.some((a) => a.length > 100))
        return { message: "Too many accessories, or one is too long." };
      return { patch: () => ({ accessories }) };
    }
    case "position": {
      // By id from the table's picker, or by name when typed.
      const position = plan.positions.find(
        (position) => position.id === value || position.name === text,
      );
      if (text && !position)
        return { message: `There's no position called "${text}".` };
      return { patch: () => ({ positionId: position?.id ?? null }) };
    }
    case "type": {
      const type = plan.fixtureTypes.find(
        (type) => type.id === value || type.name === text,
      );
      if (!type) return { message: `There's no fixture type "${text}".` };
      return { patch: () => ({ typeId: type.id }) };
    }
  }
  return { message: "This column can't be changed here." };
}

/** Sets one column on every fixture in `ids`, as typed. */
export function setFixtureField(
  plan: PlanDocument,
  ids: string[],
  key: ColumnKey,
  value: string,
): EditResult {
  const result = patchFor(plan, key, value);
  if ("message" in result) return fail(result.message);
  const chosen = new Set(ids);
  return {
    ok: true,
    plan: {
      ...plan,
      fixtures: plan.fixtures.map((fixture) => {
        if (!chosen.has(fixture.id)) return fixture;
        const changed = { ...fixture, ...result.patch(fixture) };
        // What lays a fixture's cells out across its addresses has changed, so they move too.
        return key === "address" || key === "mode" || key === "type"
          ? spaceCells(
              changed,
              plan.fixtureTypes.find((type) => type.id === changed.typeId),
            )
          : changed;
      }),
    },
  };
}

// --- Numbering ---

export type SequenceOrder = "position" | "channel" | "plan";

/** The fixtures in `ids`, in the order a sequence should run through them. */
export function orderForSequence(
  plan: PlanDocument,
  ids: string[],
  order: SequenceOrder,
): Row[] {
  const chosen = new Set(ids);
  const rows = planRows(plan).filter((row) => chosen.has(row.fixture.id));
  if (order === "plan") return rows;
  return sortRows(
    rows,
    order === "channel" ? ["channel"] : ["position", "unit"],
  );
}

export type Sequence =
  | {
      field: "unit" | "channel" | "dimmer" | "circuit";
      start: number;
      /** How much each fixture's number is above the last. */
      step: number;
    }
  | {
      /**
       * Each fixture starts where the last one's addresses end. One that wouldn't fit below 512
       * starts the next universe.
       */
      field: "address";
      universe: number;
      start: number;
    };

/** Numbers a field across fixtures, in the order given. */
export function fillSequence(
  plan: PlanDocument,
  rows: Row[],
  sequence: Sequence,
): EditResult {
  // A fixture with several cells is numbered cell by cell: its first cell takes the next number
  // and the rest count on from it, so the fixture after it starts clear of them all.
  const patches = new Map<string, (fixture: Fixture) => Fixture>();
  if (sequence.field === "address") {
    let { universe, start: address } = sequence;
    if (!(address >= 1 && address <= 512) || !(universe >= 1))
      return fail("Start from an address between 1 and 512.");
    for (const row of rows) {
      const size = footprint(row);
      if (address + size - 1 > 512) {
        universe += 1;
        address = 1;
      }
      const first = { universe, address };
      patches.set(row.fixture.id, (fixture) =>
        numberCells({ ...fixture, ...first }, row.type),
      );
      address += size;
    }
  } else {
    const { field, start, step } = sequence;
    if (!Number.isInteger(start) || !Number.isInteger(step))
      return fail("Enter whole numbers to start from and to step by.");
    let next = start;
    for (const row of rows) {
      const value = String(next);
      const cells = field === "channel" ? cellCount(row) : 1;
      patches.set(row.fixture.id, (fixture) =>
        field === "channel"
          ? numberCells({ ...fixture, channel: value }, row.type)
          : { ...fixture, [field]: value },
      );
      next += step * cells;
    }
  }
  return {
    ok: true,
    plan: {
      ...plan,
      fixtures: plan.fixtures.map(
        (fixture) => patches.get(fixture.id)?.(fixture) ?? fixture,
      ),
    },
  };
}

/**
 * Numbers the units on each position in `positionIds` from 1, in the order they hang along it,
 * from the end the position numbers from. With `continuous`, the count carries on from one
 * position to the next, in the order given.
 */
export function renumberUnits(
  plan: PlanDocument,
  positionIds: string[],
  continuous = false,
): PlanDocument {
  const units = new Map<string, string>();
  let next = 1;
  for (const positionId of positionIds) {
    const position = plan.positions.find(({ id }) => id === positionId);
    if (!position) continue;
    if (!continuous) next = 1;
    const direction = position.numberedFrom === "end" ? -1 : 1;
    const hung = plan.fixtures
      .filter((fixture) => fixture.positionId === positionId)
      .map((fixture) => ({ fixture, along: distanceAlong(position, fixture) }))
      .sort((a, b) => direction * (a.along - b.along));
    for (const { fixture } of hung) units.set(fixture.id, String(next++));
  }
  return {
    ...plan,
    fixtures: plan.fixtures.map((fixture) =>
      units.has(fixture.id)
        ? { ...fixture, unit: units.get(fixture.id)! }
        : fixture,
    ),
  };
}
