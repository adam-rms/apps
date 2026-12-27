// How the plan tools name things: positions and fixture types by name, and fixtures by a
// description such as "everything on LX 1 with no colour", so nobody has to copy ids about.
import { z } from "zod";
import type { Fixture, FixtureType, PlanDocument, Position } from "../model";
import {
  distanceAlong,
  planColumns,
  planRows,
  type Column,
  type Row,
} from "../paperwork/rows";

/**
 * Something wrong with what was asked, said so the caller can put it right: what was wrong,
 * and what to do instead. Anything else thrown is a fault in the App.
 */
export class ToolError extends Error {}

/** Lower case with spaces and punctuation off, so "LX1", "lx 1" and "LX-1" are one name. */
export const squash = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "");

const list = (names: string[], most = 12) =>
  names.length
    ? names.slice(0, most).join(", ") +
      (names.length > most ? ` and ${names.length - most} more` : "")
    : "none yet";

/** A position by its id or its name. */
export function findPosition(plan: PlanDocument, ref: string): Position {
  const wanted = squash(ref);
  const found =
    plan.positions.find((position) => position.id === ref) ??
    plan.positions.find((position) => squash(position.name) === wanted);
  if (!found)
    throw new ToolError(
      `There is no position called "${ref}". The plan's positions are: ${list(plan.positions.map((p) => p.name))}. Add one with an add-position step first.`,
    );
  return found;
}

/** One of the plan's own fixture types by its id, name, short name or symbol key. */
export function findPlanType(
  plan: PlanDocument,
  ref: string,
): FixtureType | undefined {
  const wanted = squash(ref);
  return (
    plan.fixtureTypes.find((type) => type.id === ref) ??
    plan.fixtureTypes.find((type) => type.symbol.key === ref) ??
    plan.fixtureTypes.find((type) => squash(type.name) === wanted) ??
    plan.fixtureTypes.find(
      (type) => type.shortName && squash(type.shortName) === wanted,
    )
  );
}

const condition = z.strictObject({
  field: z
    .string()
    .describe(
      "A column: position, unit, type, purpose, channel, dimmer, address, mode, circuit, colour, frost, gobo, accessories, focusNote, notes, inUse, wattage, weight, layer, heightMm, x, y, alongMm, or custom:<name>",
    ),
  is: z
    .enum(["empty", "set", "equals", "not-equals", "contains"])
    .describe("The test. equals, not-equals and contains need `value`"),
  value: z.string().optional().describe("What to compare with, ignoring case"),
});

/** Which fixtures a step or a question is about. */
export const fixtureSelectorSchema = z.union([
  z.literal("all").describe("Every fixture on the plan"),
  z
    .string()
    .describe(
      'A fixture\'s id, or "$2" for everything the second step of this edit made',
    ),
  z.array(z.string()).describe("Fixture ids"),
  z
    .strictObject({
      ids: z.array(z.string()).optional().describe("Fixture ids"),
      position: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .describe("On one of these positions, by name or id, such as LX 1"),
      type: z
        .string()
        .optional()
        .describe("Of the fixture type with this name, id or symbol key"),
      channel: z
        .string()
        .optional()
        .describe("With one of these channels, such as 1-12, 15, 21-24"),
      layer: z.string().optional().describe("On the layer with this name"),
      where: z
        .array(condition)
        .optional()
        .describe("Every one of these tests must hold"),
    })
    .describe("Every fixture that fits all of the parts given"),
]);
export type FixtureSelector = z.infer<typeof fixtureSelectorSchema>;

/** The ids each earlier step of an edit made, for "$1", "$2" and so on. */
export type Made = string[][];

function madeBy(ref: string, made: Made): string[] | null {
  const match = /^\$(\d+)$/.exec(ref);
  if (!match) return null;
  const ids = made[Number(match[1]) - 1];
  if (!ids)
    throw new ToolError(
      `${ref} means what step ${match[1]} of this edit made, but there is no earlier step ${match[1]}. Steps count from 1.`,
    );
  return ids;
}

/** "1-12, 15" as a test of a channel. */
function channelTest(spec: string): (channel: string) => boolean {
  const ranges = spec
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const range = /^(\d+)\s*-\s*(\d+)$/.exec(part);
      return range
        ? { from: Number(range[1]), to: Number(range[2]), text: null }
        : { from: NaN, to: NaN, text: part.toLowerCase() };
    });
  return (channel) => {
    const value = channel.trim().toLowerCase();
    if (!value) return false;
    const n = /^\d+$/.test(value) ? Number(value) : NaN;
    return ranges.some((range) =>
      range.text !== null
        ? range.text === value
        : n >= range.from && n <= range.to,
    );
  };
}

/** The plan's fixtures that a selector picks, as paperwork rows, in the plan's order. */
export function selectRows(
  plan: PlanDocument,
  selector: FixtureSelector,
  made: Made = [],
): Row[] {
  const rows = planRows(plan);
  if (selector === "all") return rows;
  const byIds = (ids: string[]) => {
    const chosen = new Set(ids.flatMap((id) => madeBy(id, made) ?? [id]));
    const known = new Set(plan.fixtures.map((fixture) => fixture.id));
    const unknown = [...chosen].filter((id) => !known.has(id));
    // What a step made can hold positions and shapes too: only an id given outright must be a fixture.
    const given = unknown.filter((id) => ids.includes(id));
    if (given.length)
      throw new ToolError(
        `No fixture has the id ${given.slice(0, 3).join(", ")}. Read the plan's fixtures again for their ids, or pick them by position, type or channel instead.`,
      );
    return rows.filter((row) => chosen.has(row.fixture.id));
  };
  if (typeof selector === "string") return byIds([selector]);
  if (Array.isArray(selector)) return byIds(selector);

  let chosen = selector.ids ? byIds(selector.ids) : rows;
  if (selector.position !== undefined) {
    const positions = new Set(
      [selector.position].flat().map((ref) => findPosition(plan, ref).id),
    );
    chosen = chosen.filter(
      (row) => row.position && positions.has(row.position.id),
    );
  }
  if (selector.type !== undefined) {
    const type = findPlanType(plan, selector.type);
    if (!type)
      throw new ToolError(
        `The plan has no fixture type "${selector.type}". Its types are: ${list(plan.fixtureTypes.map((t) => t.name))}.`,
      );
    chosen = chosen.filter((row) => row.fixture.typeId === type.id);
  }
  if (selector.channel !== undefined) {
    const test = channelTest(selector.channel);
    chosen = chosen.filter((row) => test(row.fixture.channel));
  }
  if (selector.layer !== undefined) {
    const wanted = squash(selector.layer);
    const layer = plan.layers.find((layer) => squash(layer.name) === wanted);
    if (!layer)
      throw new ToolError(
        `The plan has no layer "${selector.layer}". Its layers are: ${list(plan.layers.map((l) => l.name))}.`,
      );
    chosen = chosen.filter((row) => row.fixture.layerId === layer.id);
  }
  if (selector.where?.length) {
    const columns = toolColumns(plan);
    for (const test of selector.where) {
      const column =
        columns.find((column) => column.key === test.field) ??
        columns.find((column) => squash(column.label) === squash(test.field));
      if (!column)
        throw new ToolError(
          `"${test.field}" isn't a column. Use one of: ${columns.map((c) => c.key).join(", ")}.`,
        );
      const value = (test.value ?? "").trim().toLowerCase();
      if (!value && test.is !== "empty" && test.is !== "set")
        throw new ToolError(
          `A "${test.is}" test on ${test.field} needs a value. To find fixtures without one, use is: "empty".`,
        );
      chosen = chosen.filter((row) => {
        const have = column.value(row).trim().toLowerCase();
        switch (test.is) {
          case "empty":
            return have === "";
          case "set":
            return have !== "";
          case "equals":
            return have === value;
          case "not-equals":
            return have !== value;
          case "contains":
            return have.includes(value);
        }
      });
    }
  }
  return chosen;
}

export const selectFixtures = (
  plan: PlanDocument,
  selector: FixtureSelector,
  made?: Made,
): Fixture[] => selectRows(plan, selector, made).map((row) => row.fixture);

/** Which things of any kind a step is about: fixtures as above, or anything by id. */
export const itemSelectorSchema = z.union([
  fixtureSelectorSchema,
  z
    .strictObject({
      positions: z
        .array(z.string())
        .describe("Positions by name or id. Their fixtures go with them"),
    })
    .describe("Whole positions"),
]);
export type ItemSelector = z.infer<typeof itemSelectorSchema>;

/** The ids a selector picks among everything on the plan. */
export function selectItems(
  plan: PlanDocument,
  selector: ItemSelector,
  made: Made = [],
): string[] {
  if (
    typeof selector === "object" &&
    !Array.isArray(selector) &&
    "positions" in selector
  )
    return selector.positions.map((ref) => findPosition(plan, ref).id);
  const everything = new Set(
    [
      ...plan.positions,
      ...plan.fixtures,
      ...plan.shapes,
      ...plan.notes,
      ...plan.backdrops,
    ].map((item) => item.id),
  );
  const direct = (refs: string[]) => {
    const ids = refs.flatMap((ref) => madeBy(ref, made) ?? [ref]);
    const unknown = ids.filter((id) => !everything.has(id));
    if (unknown.length)
      throw new ToolError(
        `Nothing on the plan has the id ${unknown.slice(0, 3).join(", ")}. Read the plan again for the ids of what is on it.`,
      );
    return ids;
  };
  if (selector !== "all" && typeof selector === "string")
    return direct([selector]);
  if (Array.isArray(selector)) return direct(selector);
  return selectFixtures(plan, selector, made).map((fixture) => fixture.id);
}

const number = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : String(Math.round(value));

/** Columns about where a fixture is, which the paperwork has no need of. */
export const PLACE_COLUMNS = [
  { key: "layer", label: "Layer" },
  { key: "heightMm", label: "Height above the stage, in mm" },
  { key: "x", label: "From the centre line, in mm" },
  { key: "y", label: "From the setting line, in mm" },
  { key: "alongMm", label: "Along its position from the start, in mm" },
];

/** Every column the functions can show, sort, count and choose fixtures by. */
export function toolColumns(plan: PlanDocument): Column[] {
  const layers = new Map(plan.layers.map((layer) => [layer.id, layer.name]));
  const values: Record<string, (row: Row) => string> = {
    layer: (row) => layers.get(row.fixture.layerId) ?? "",
    // A fixture with no height of its own is at its position's.
    heightMm: (row) => number(row.fixture.z ?? row.position?.z),
    x: (row) => number(row.fixture.at.x),
    y: (row) => number(row.fixture.at.y),
    alongMm: (row) =>
      row.position && row.position.path.length > 1
        ? number(distanceAlong(row.position, row.fixture))
        : "",
  };
  return [
    ...planColumns(plan),
    ...PLACE_COLUMNS.map(({ key, label }) => ({
      key,
      label,
      value: values[key],
      editable: false,
    })),
  ];
}
