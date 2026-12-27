// Changes to a plan, as steps a designer would name: "add a bar", "hang eight of these evenly
// on LX 1", "number the channels from 101". An edit is a list of steps applied in order to one
// copy of the plan, so it either all happens or none of it does.
//
// Each step is worked out with the editor's own functions (../canvas, ../paperwork), so a plan
// changed here is exactly what the editor would have made.
import { z } from "zod";
import {
  LABEL_FIELDS,
  backdropSchema,
  fixtureSchema,
  fixtureTypeSchema,
  layerSchema,
  noteSchema,
  planDocumentSchema,
  positionSchema,
  shapeSchema,
  uid,
  type Fixture,
  type FixtureType,
  type PlanDocument,
  type Point,
  type Position,
} from "../model";
import {
  alignItems,
  distributeItems,
  groupItems,
  mirrorItems,
  ungroupItems,
} from "../canvas/arrange";
import { numberCells } from "../canvas/cells";
import {
  copyItems,
  deleteItems,
  moveItems,
  nextPositionName,
  pasteClip,
  rotateItems,
} from "../canvas/edit";
import {
  boxOf,
  pathBounds,
  pathLength,
  place,
  project,
} from "../canvas/geometry";
import { PLACES, placeLabel, placeOf } from "../canvas/labels";
import { planPoints } from "../canvas/layout";
import { itemPoints } from "../canvas/arrange";
import {
  fillSequence,
  orderForSequence,
  renumberUnits,
  setFixtureField,
} from "../paperwork/edits";
import { planRows } from "../paperwork/rows";
import {
  SYMBOL_LIBRARY,
  fixtureTypeFromLibrary,
  libraryFixture,
  searchLibrary,
} from "../symbols";
import {
  ToolError,
  findPlanType,
  findPosition,
  fixtureSelectorSchema,
  itemSelectorSchema,
  selectFixtures,
  selectItems,
  squash,
  type Made,
} from "./select";

const point = z
  .strictObject({ x: z.number(), y: z.number() })
  .describe(
    "A point in millimetres: x from the centre line towards stage left, y from the setting line upstage",
  );
const layerName = z
  .string()
  .min(1)
  .max(100)
  .describe("The layer's name. A layer that isn't there yet is added");

const pointing = z
  .union([
    z.enum(["upstage", "downstage", "stage-left", "stage-right"]),
    z.number(),
  ])
  .describe(
    "Which way its front faces: a direction, or degrees anticlockwise seen from above, where 0 is upstage and 90 is stage right",
  );

/** What can be set on fixtures. */
const fixtureSet = z
  .strictObject({
    unit: z.string(),
    channel: z.union([z.string(), z.number()]),
    dimmer: z.union([z.string(), z.number()]),
    address: z
      .union([z.string(), z.number()])
      .describe('The first DMX address, as 101 or "2/101" with its universe'),
    universe: z.number().int().min(1),
    mode: z.string().describe("The name of one of its type's modes"),
    circuit: z.union([z.string(), z.number()]),
    colour: z
      .string()
      .describe(
        "The gel or colour, such as L201. Known gel numbers colour the symbol",
      ),
    frost: z.string(),
    gobo: z.string(),
    purpose: z.string().describe("What it's for, such as Front wash SL"),
    focusNote: z.string(),
    notes: z.string(),
    accessories: z.array(z.string()).describe("Such as barn door or iris"),
    custom: z
      .record(z.string(), z.string())
      .describe(
        "The organisation's own columns, by name. An empty value clears one",
      ),
    inUse: z.boolean().describe("false for a spare, rigged but not used"),
    fill: z
      .string()
      .nullable()
      .describe("A CSS colour to fill its symbol with, or null for the usual"),
    heightMm: z
      .number()
      .nullable()
      .describe("Its height above the stage, if that isn't its position's"),
    pointing,
    focusAt: point
      .nullable()
      .describe(
        "Where it's focused. Each fixture is turned to face the point, and keeps it as its focus",
      ),
    type: z
      .string()
      .describe(
        "Changes what kind of fixture it is, as add-fixtures names a type",
      ),
    layer: layerName.describe(
      "Moves it to this layer, which is made if the plan has none of that name. It keeps its id and everything else",
    ),
    position: z
      .string()
      .nullable()
      .describe(
        "Hangs it on this position, by name or id, without moving it, or null to take it off its position. A fixture on a bar belongs at a point on the bar, so move it there too",
      ),
    venueOwned: z
      .boolean()
      .describe(
        "true if it belongs to the venue, so the project needn't bring it",
      ),
    assetUuid: z
      .string()
      .nullable()
      .describe("The AdamRMS asset this one fixture is"),
  })
  .partial();
type FixtureSet = z.infer<typeof fixtureSet>;

const stroke = z
  .strictObject({
    colour: z.string(),
    widthPaperMm: z.number(),
    dashPaperMm: z.array(z.number()),
  })
  .partial()
  .describe(
    "How its line is drawn: a CSS colour, its width on paper in mm (0.25 is usual, 0.5 heavy), and dash and gap lengths on paper such as [2, 1]",
  );

const positionFields = {
  kind: z
    .enum(["bar", "truss", "boom", "ladder", "floor", "other"])
    .describe("A boom or a floor position has one point; the rest are lines"),
  heightMm: z
    .number()
    .nullable()
    .describe(
      "Height above the stage floor. For a boom, the height of its top",
    ),
  bottomHeightMm: z
    .number()
    .nullable()
    .describe(
      "For a boom, ladder or drop bar: the height of its lower end, written with its name, such as (1.2 m to 3 m)",
    ),
  widthMm: z
    .number()
    .describe("Outside diameter of a bar (48 is usual), or width of a truss"),
  safeWorkingLoadKg: z.number().nullable(),
  numberedFrom: z
    .enum(["start", "end"])
    .describe("Which end unit numbers count from"),
  rulerEveryMm: z
    .number()
    .nullable()
    .describe("Marks along it this far apart, measured from the centre line"),
  nameShown: z.enum(["none", "start", "end", "both"]),
  notes: z.string(),
  layer: layerName,
};

const STEPS = {
  "add-position": z
    .strictObject({
      do: z.literal("add-position"),
      name: z
        .string()
        .max(100)
        .optional()
        .describe("Such as LX 1 or FOH bar. Left out, the next free LX number"),
      from: point.optional().describe("One end of a bar or truss. With `to`"),
      to: point.optional(),
      y: z
        .number()
        .optional()
        .describe(
          "For a bar straight across the stage: how far upstage of the setting line it hangs. With `length`",
        ),
      length: z
        .number()
        .positive()
        .optional()
        .describe("The bar's length in mm"),
      centreX: z
        .number()
        .optional()
        .describe(
          "Where the middle of a `y` and `length` bar is. 0, the centre line, if left out",
        ),
      at: point.optional().describe("Where a boom or a floor position stands"),
      path: z
        .array(point)
        .min(2)
        .max(200)
        .optional()
        .describe("Every corner of a truss that isn't one straight line"),
      ...z.strictObject(positionFields).partial().shape,
    })
    .describe(
      "Adds somewhere fixtures hang or stand. Give `y` and `length`, or `from` and `to`, or `at`, or `path`. A bar's start is its stage right end when given by `y` and `length`",
    ),
  "update-position": z
    .strictObject({
      do: z.literal("update-position"),
      position: z.string().describe("Its name or id"),
      set: z
        .strictObject({
          name: z.string().max(100),
          from: point,
          to: point,
          ...positionFields,
        })
        .partial()
        .describe(
          "What to change. New ends (`from` and `to`) move the bar, and its fixtures keep their distance along it",
        ),
    })
    .describe("Changes a position"),
  "add-fixtures": z
    .strictObject({
      do: z.literal("add-fixtures"),
      type: z
        .string()
        .describe(
          "The kind of fixture: a symbol key from the symbols function (such as etc-source-four-26), or the name or id of a type already on the plan",
        ),
      position: z
        .string()
        .optional()
        .describe(
          "The position they hang on, by name or id. Left out, they stand free",
        ),
      count: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe(
          "How many, spaced evenly along the position, `margin` in from each end, or between `betweenX`",
        ),
      margin: z
        .number()
        .min(0)
        .optional()
        .describe(
          "With `count`: how far in from each end the first and last hang. 500 if left out",
        ),
      betweenX: z
        .tuple([z.number(), z.number()])
        .optional()
        .describe(
          "With `count`: the x of the first and of the last, in place of the whole bar",
        ),
      betweenFixtures: fixtureSelectorSchema
        .optional()
        .describe(
          'One fixture midway between each neighbouring pair of these fixtures on the position, such as { "type": "strand-cantata-f" } to put one in every gap between the fresnels',
        ),
      x: z
        .array(z.number())
        .max(500)
        .optional()
        .describe(
          "One fixture at each of these x coordinates along the position, such as [-3000, -1000, 1000, 3000]",
        ),
      y: z
        .array(z.number())
        .max(500)
        .optional()
        .describe(
          "One fixture at each of these y coordinates, for a position that runs up and down stage",
        ),
      along: z
        .array(z.number())
        .max(500)
        .optional()
        .describe(
          "One fixture at each of these distances from the position's start, measured along it",
        ),
      points: z
        .array(point)
        .max(500)
        .optional()
        .describe(
          "One fixture at each of these points exactly, such as floor cans",
        ),
      heightsMm: z
        .array(z.number())
        .max(500)
        .optional()
        .describe(
          "For a boom or ladder: one fixture at each of these heights. They hang at one point seen from above, so they are drawn in a row beside it, away from the centre line, the lowest nearest",
        ),
      pointing: pointing.optional(),
      focusAt: point
        .optional()
        .describe("A point every one of them is turned to face"),
      channelFrom: z
        .number()
        .int()
        .optional()
        .describe(
          "Numbers their channels from this, in the order they hang from the position's start",
        ),
      channelStep: z.number().int().optional().describe("1 if left out"),
      addressFrom: z
        .union([z.string(), z.number()])
        .optional()
        .describe(
          'Patches them one after another from this address, such as 101 or "2/1", each taking what its mode needs',
        ),
      numberUnits: z
        .boolean()
        .optional()
        .describe(
          "true numbers every unit on the position again afterwards, from the end it numbers from, which changes the unit numbers of fixtures already there. false leaves every unit alone, and the new fixtures have none. If left out, units are numbered only when the position was empty before, so fixtures already hanging always keep theirs",
        ),
      set: fixtureSet
        .optional()
        .describe(
          "Anything to set on all of them, such as their colour, purpose or mode",
        ),
      layer: layerName.optional().describe("Rig if left out"),
    })
    .describe(
      "Hangs fixtures of one type. Say where with one of `count`, `betweenFixtures`, `x`, `y`, `along`, `points` or `heightsMm`. The checks returned with the edit say if any overlap",
    ),
  "set-fixtures": z
    .strictObject({
      do: z.literal("set-fixtures"),
      fixtures: fixtureSelectorSchema,
      set: fixtureSet,
    })
    .describe(
      "Sets the same things on every fixture chosen. An empty string clears a field",
    ),
  number: z
    .strictObject({
      do: z.literal("number"),
      fixtures: fixtureSelectorSchema,
      field: z.enum(["channel", "unit", "dimmer", "circuit", "address"]),
      from: z.number().int().describe("The first number, or the first address"),
      step: z
        .number()
        .int()
        .optional()
        .describe("1 if left out. Not for addresses"),
      universe: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("For addresses. 1 if left out"),
      order: z
        .enum(["position", "channel", "plan", "x", "-x", "y", "-y"])
        .optional()
        .describe(
          "The order to count them in. position: by position, then unit (the default). channel: by channel. plan: as listed. x: stage right to stage left. -x: stage left to stage right. y: downstage to upstage. -y: upstage to downstage",
        ),
    })
    .describe(
      "Numbers a field across fixtures in order. Addresses run on, each fixture taking what its mode needs, into the next universe when one is full",
    ),
  "renumber-units": z
    .strictObject({
      do: z.literal("renumber-units"),
      positions: z
        .union([z.literal("all"), z.array(z.string())])
        .describe("Positions by name or id, or all"),
      continuous: z
        .boolean()
        .optional()
        .describe("true to carry the count on from one position to the next"),
    })
    .describe("Numbers each position's units from 1 in the order they hang"),
  move: z
    .strictObject({
      do: z.literal("move"),
      items: itemSelectorSchema,
      by: point.optional().describe("How far to move everything chosen"),
      to: point
        .optional()
        .describe(
          "Where to put it, for one thing: a fixture, a note, or a shape's first point",
        ),
      x: z
        .array(z.number())
        .max(500)
        .optional()
        .describe(
          "For fixtures on one bar: the new x of each, in the order they hang from stage right to stage left, such as [-4000, -2000, 2000, 4000] to respace four. They stay on the bar and keep their channels",
        ),
      layout: z.enum(["scaled", "schematic"]).optional(),
    })
    .describe(
      "Moves things. A fixture moved onto a bar hangs on it, and one moved off a bar hangs on none. A fixture on a boom or a floor position is drawn beside it, so it stays on it wherever it is moved, unless it lands on a bar: set-fixtures with `position` changes that. A moved position takes its fixtures with it. In the schematic layout only the drawing changes",
    ),
  rotate: z
    .strictObject({
      do: z.literal("rotate"),
      items: itemSelectorSchema,
      by: z.number().describe("Degrees anticlockwise"),
    })
    .describe(
      "Turns each thing about its own centre. To face fixtures a given way, use set-fixtures with `pointing` or `focusAt`",
    ),
  delete: z
    .strictObject({ do: z.literal("delete"), items: itemSelectorSchema })
    .describe(
      "Deletes things. Fixtures on a deleted position stay, on no position",
    ),
  duplicate: z
    .strictObject({
      do: z.literal("duplicate"),
      items: itemSelectorSchema,
      by: point.optional().describe("How far from the originals the copies go"),
      mirror: z
        .boolean()
        .optional()
        .describe(
          "true to put the copies on the other side of the centre line, facing the other way",
        ),
      names: z
        .array(z.string().max(100))
        .optional()
        .describe("New names for the copied positions, in order"),
    })
    .describe("Copies things. A position is copied with its fixtures"),
  mirror: z
    .strictObject({ do: z.literal("mirror"), items: itemSelectorSchema })
    .describe("Flips things across the centre line"),
  arrange: z
    .strictObject({
      do: z.literal("arrange"),
      items: itemSelectorSchema,
      align: z
        .enum(["left", "centre", "right", "top", "middle", "bottom"])
        .optional(),
      distribute: z
        .enum(["x", "y"])
        .optional()
        .describe("Spaces their middles evenly between the first and the last"),
      group: z
        .boolean()
        .optional()
        .describe("true to group them, false to ungroup"),
    })
    .describe("Lines things up, spaces them out, or groups them"),
  "add-shape": z
    .strictObject({
      do: z.literal("add-shape"),
      kind: z.enum(["rectangle", "ellipse", "polyline", "dimension", "path"]),
      at: point.optional().describe("The centre of a rectangle or ellipse"),
      widthMm: z.number().optional(),
      heightMm: z
        .number()
        .optional()
        .describe("How far a rectangle runs up and down stage"),
      radiusXMm: z.number().optional(),
      radiusYMm: z.number().optional(),
      rotation: z.number().optional(),
      points: z.array(point).optional().describe("A polyline's points"),
      closed: z
        .boolean()
        .optional()
        .describe("Whether a polyline's last point joins its first"),
      arrows: z.enum(["none", "start", "end", "both"]).optional(),
      from: point.optional().describe("One end of a dimension"),
      to: point.optional(),
      offsetMm: z
        .number()
        .optional()
        .describe("How far a dimension's line sits from its two points"),
      d: z
        .string()
        .optional()
        .describe("SVG path data in mm, y upstage, for kind path"),
      stroke: stroke.optional(),
      fill: z
        .string()
        .nullable()
        .optional()
        .describe("A CSS colour, or null for none"),
      opacity: z.number().min(0).max(1).optional(),
      shownIn: z.enum(["both", "scaled", "schematic"]).optional(),
      layer: layerName.optional().describe("Set if left out"),
    })
    .describe(
      "Draws part of the set or venue: the stage edge, a rostrum, the proscenium, a wall. A dimension measures between two points and writes the length",
    ),
  "add-note": z
    .strictObject({
      do: z.literal("add-note"),
      at: point,
      text: z.string().min(1).max(2000),
      sizePaperMm: z
        .number()
        .optional()
        .describe("Its height on paper. 3 if left out"),
      bold: z.boolean().optional(),
      italic: z.boolean().optional(),
      rotation: z.number().optional(),
      align: z.enum(["left", "centre", "right"]).optional(),
      colour: z.string().optional(),
      shownIn: z.enum(["both", "scaled", "schematic"]).optional(),
      layer: layerName.optional().describe("Set if left out"),
    })
    .describe("Writes text on the plan"),
  "set-type": z
    .strictObject({
      do: z.literal("set-type"),
      type: z
        .string()
        .describe(
          "A type on the plan by name or id, or a symbol key to add it to the plan",
        ),
      set: fixtureTypeSchema
        .pick({
          name: true,
          shortName: true,
          manufacturer: true,
          wattage: true,
          weightKg: true,
          lamp: true,
          frameSize: true,
          beamAngle: true,
          fieldAngle: true,
          modes: true,
          cells: true,
          assetTypeUuid: true,
        })
        .partial()
        .strict()
        .optional()
        .describe(
          "What to change about the type. `assetTypeUuid` links it to an AdamRMS asset type",
        ),
      labels: z
        .partialRecord(
          z.enum(LABEL_FIELDS),
          z.enum(["inside", "front", "behind", "left", "right", "none"]),
        )
        .optional()
        .describe(
          'Where each field is written beside every fixture of the type, such as { "channel": "inside", "colour": "front", "unit": "behind" }. `height` writes each fixture\'s own height, which suits booms and drop bars, and follows it when the height changes. Fixtures on a boom are drawn in a row, so put it to the left or right of them, where it can\'t run under the next one. none takes a label off',
        ),
      labelSizePaperMm: z
        .number()
        .min(0.5)
        .max(50)
        .optional()
        .describe("The height of its labels on paper"),
    })
    .describe(
      "Changes a fixture type, and which labels are drawn beside its fixtures",
    ),
  "set-layer": z
    .strictObject({
      do: z.literal("set-layer"),
      layer: layerName,
      set: layerSchema
        .pick({
          name: true,
          visible: true,
          locked: true,
          printed: true,
          greyed: true,
        })
        .partial()
        .strict()
        .optional(),
    })
    .describe(
      "Adds a layer, or changes one: its name, and whether it's shown, locked, printed or drawn in grey",
    ),
  "set-info": z
    .strictObject({
      do: z.literal("set-info"),
      name: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("The plan's own name"),
      show: z.string().optional(),
      venue: z.string().optional(),
      designer: z.string().optional(),
      revision: z.string().optional().describe("Such as Rev C"),
      date: z.string().optional(),
      notes: z.string().optional(),
    })
    .describe("Sets what the title block says"),
  "set-page": z
    .strictObject({
      do: z.literal("set-page"),
      paper: z.enum(["A0", "A1", "A2", "A3", "A4"]).optional(),
      orientation: z.enum(["landscape", "portrait"]).optional(),
      scale: z.number().min(1).max(1000).optional().describe("50 for 1:50"),
      centre: point
        .optional()
        .describe("The point of the plan at the middle of the sheet"),
      fit: z
        .boolean()
        .optional()
        .describe(
          "true to choose the scale and centre that fit everything on the sheet, clear of the title block",
        ),
      layout: z
        .enum(["scaled", "schematic"])
        .optional()
        .describe("The layout that's printed"),
      units: z.enum(["metric", "imperial"]).optional(),
      keyShown: z.boolean().optional(),
      colourFill: z
        .boolean()
        .optional()
        .describe("Whether fixtures are filled with their gel's colour"),
      minFixtureSpacingMm: z
        .number()
        .min(0)
        .max(5000)
        .optional()
        .describe(
          "The check warns when fixtures on one position hang closer than this. 0 warns only when they overlap",
        ),
      minTextPaperMm: z
        .number()
        .min(0.5)
        .max(20)
        .optional()
        .describe("The check warns about text smaller than this on paper"),
      titleBlock: z
        .strictObject({
          shown: z.boolean(),
          corner: z.enum([
            "bottom-right",
            "bottom-left",
            "top-right",
            "top-left",
          ]),
        })
        .partial()
        .optional(),
    })
    .describe(
      "Sets the sheet: its paper, scale and what part of the plan it shows",
    ),
  update: z
    .strictObject({
      do: z.literal("update"),
      id: z
        .string()
        .describe(
          "The id of a position, fixture, shape, note, picture, layer or fixture type",
        ),
      set: z
        .record(z.string(), z.unknown())
        .describe(
          "Fields of the plan document to replace on it, as the read function's `document` shows them",
        ),
    })
    .describe(
      "Sets any field of one thing directly, for what no other step does, such as a shape's points or a label's offset. The result is checked against the plan's format",
    ),
} as const;

export type StepName = keyof typeof STEPS;
export const STEP_NAMES = Object.keys(STEPS) as StepName[];
type StepOf<K extends StepName> = z.infer<(typeof STEPS)[K]>;
export type Step = { [K in StepName]: StepOf<K> }[StepName];

/** Each step's input as JSON Schema, for the guide. */
export const stepSchemas = () =>
  Object.fromEntries(
    STEP_NAMES.map((name) => [
      name,
      z.toJSONSchema(STEPS[name], { io: "input", unrepresentable: "any" }),
    ]),
  );

/** One line on each step, for the guide. */
export const stepSummaries = () =>
  STEP_NAMES.map((name) => `${name}: ${STEPS[name].description}`);

interface Done {
  plan: PlanDocument;
  /** What the step made, for later steps to name as "$n". */
  ids: string[];
  /** One sentence on what it did. */
  say: string;
}

// --- Helpers ---

const metres = (mm: number) => `${Number((mm / 1000).toFixed(2))} m`;
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** The layer with a name, added to the plan if it isn't there. */
function layerOf(
  plan: PlanDocument,
  name: string,
): { plan: PlanDocument; layerId: string } {
  const found = plan.layers.find(
    (layer) => squash(layer.name) === squash(name),
  );
  if (found) return { plan, layerId: found.id };
  const layer = layerSchema.parse({ id: uid(), name });
  return {
    plan: { ...plan, layers: [...plan.layers, layer] },
    layerId: layer.id,
  };
}

const DIRECTIONS = {
  upstage: 0,
  "stage-right": 90,
  downstage: 180,
  "stage-left": 270,
} as const;
const degreesOf = (way: z.infer<typeof pointing>) =>
  typeof way === "number" ? way : DIRECTIONS[way];
/** The rotation that turns a fixture at `at`, whose front is towards +y, to face `target`. */
const facing = (at: Point, target: Point) =>
  Math.round(
    ((Math.atan2(target.y - at.y, target.x - at.x) * 180) / Math.PI - 90) * 10,
  ) / 10;

/**
 * The plan's type for a name, id or symbol key, added from the symbol library if the plan
 * doesn't have it yet.
 */
function typeOf(
  plan: PlanDocument,
  ref: string,
): { plan: PlanDocument; type: FixtureType } {
  const own = findPlanType(plan, ref);
  if (own) return { plan, type: own };
  const wanted = squash(ref);
  const fromLibrary =
    libraryFixture(ref) ??
    SYMBOL_LIBRARY.find((f) => squash(f.key) === wanted) ??
    SYMBOL_LIBRARY.find(
      (f) => squash(f.name) === wanted || squash(f.shortName) === wanted,
    ) ??
    SYMBOL_LIBRARY.find((f) => f.aliases.some((a) => squash(a) === wanted));
  if (!fromLibrary) {
    const near = searchLibrary(ref, 6).map((f) => `${f.key} (${f.name})`);
    throw new ToolError(
      `"${ref}" isn't a fixture type on the plan or a symbol key. ${
        near.length
          ? `The nearest symbols are: ${near.join(", ")}. Use one of those keys.`
          : "Search the symbol library with the symbols function, and use a key it returns. Generic symbols such as generic-profile and generic-fresnel suit a fixture it doesn't have."
      }`,
    );
  }
  const same = plan.fixtureTypes.find(
    (type) => type.symbol.key === fromLibrary.key,
  );
  if (same) return { plan, type: same };
  const type = fixtureTypeFromLibrary(fromLibrary, uid());
  return {
    plan: { ...plan, fixtureTypes: [...plan.fixtureTypes, type] },
    type,
  };
}

/** Where along a position's line a given x (or y) falls. */
function alongAt(position: Position, axis: "x" | "y", value: number): number {
  const path = position.path;
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const from = a[axis];
    const to = b[axis];
    if (
      from !== to &&
      value >= Math.min(from, to) - 0.5 &&
      value <= Math.max(from, to) + 0.5
    )
      return walked + ((value - from) / (to - from)) * length;
    walked += length;
  }
  const values = path.map((p) => p[axis]);
  throw new ToolError(
    `${axis} ${value} is off ${position.name}, which runs from ${axis} ${Math.min(...values)} to ${Math.max(...values)}. Use a value between those, or a longer bar.`,
  );
}

function setOnFixtures(
  plan: PlanDocument,
  ids: string[],
  set: FixtureSet,
): PlanDocument {
  if (!ids.length) return plan;
  const chosen = new Set(ids);
  let next = plan;
  const patch = (change: (fixture: Fixture) => Partial<Fixture>) => {
    next = {
      ...next,
      fixtures: next.fixtures.map((fixture) =>
        chosen.has(fixture.id) ? { ...fixture, ...change(fixture) } : fixture,
      ),
    };
  };
  if (set.type !== undefined) {
    const found = typeOf(next, set.type);
    next = found.plan;
    patch(() => ({ typeId: found.type.id }));
  }
  const typed = (key: string, value: string) => {
    const result = setFixtureField(next, ids, key, value);
    if (!result.ok) throw new ToolError(`${key}: ${result.message}`);
    next = result.plan;
  };
  for (const key of [
    "unit",
    "channel",
    "dimmer",
    "circuit",
    "colour",
    "frost",
    "gobo",
    "purpose",
    "focusNote",
    "notes",
    "address",
  ] as const)
    if (set[key] !== undefined) typed(key, String(set[key]));
  if (set.universe !== undefined) patch(() => ({ universe: set.universe }));
  if (set.mode !== undefined) {
    // A mode has to be one its type has, or the addresses it takes aren't known.
    const types = new Map(next.fixtureTypes.map((type) => [type.id, type]));
    for (const fixture of next.fixtures) {
      if (!chosen.has(fixture.id) || !set.mode) continue;
      const type = types.get(fixture.typeId);
      if (type && !type.modes.some((mode) => mode.name === set.mode))
        throw new ToolError(
          `${type.name} has no mode "${set.mode}". Its modes are: ${type.modes.map((m) => `${m.name} (${m.addresses})`).join(", ") || "none, because it's dimmed and takes one address"}.`,
        );
    }
    typed("mode", set.mode);
  }
  if (set.accessories !== undefined)
    typed("accessories", set.accessories.join(", "));
  for (const [name, value] of Object.entries(set.custom ?? {}))
    typed(`custom:${name}`, value);
  if (set.inUse !== undefined) patch(() => ({ inUse: set.inUse }));
  if (set.fill !== undefined) patch(() => ({ fill: set.fill }));
  if (set.heightMm !== undefined) patch(() => ({ z: set.heightMm }));
  if (set.layer !== undefined) {
    const layer = layerOf(next, set.layer);
    next = layer.plan;
    patch(() => ({ layerId: layer.layerId }));
  }
  if (set.position !== undefined) {
    const positionId =
      set.position === null ? null : findPosition(next, set.position).id;
    patch(() => ({ positionId }));
  }
  if (set.venueOwned !== undefined)
    patch(() => ({ venueOwned: set.venueOwned }));
  if (set.assetUuid !== undefined) patch(() => ({ assetUuid: set.assetUuid }));
  if (set.pointing !== undefined) {
    const rotation = degreesOf(set.pointing);
    patch(() => ({ rotation }));
  }
  if (set.focusAt !== undefined) {
    const target = set.focusAt;
    patch((fixture) =>
      target === null
        ? { focus: null }
        : { focus: target, rotation: facing(fixture.at, target) },
    );
  }
  return next;
}

const PAPER = {
  A0: [1189, 841],
  A1: [841, 594],
  A2: [594, 420],
  A3: [420, 297],
  A4: [297, 210],
} as const;
const SCALES = [10, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000];
/** The title block's width on paper, which a fitted drawing stays clear of. */
const TITLE_BLOCK_PAPER_MM = 100;

// --- The steps ---

const DO: {
  [K in StepName]: (plan: PlanDocument, step: StepOf<K>, made: Made) => Done;
} = {
  "add-position"(plan, step) {
    const given = [
      step.at,
      step.path,
      step.from && step.to,
      step.y !== undefined && step.length !== undefined,
    ].filter(Boolean).length;
    if (given !== 1)
      throw new ToolError(
        "Say where it is in exactly one way: `y` and `length` for a bar across the stage, `from` and `to` for any straight bar, `at` for a boom or floor position, or `path` for a truss with corners.",
      );
    const centre = step.centreX ?? 0;
    const path = step.at
      ? [step.at]
      : (step.path ??
        (step.from && step.to
          ? [step.from, step.to]
          : [
              { x: centre - step.length! / 2, y: step.y! },
              { x: centre + step.length! / 2, y: step.y! },
            ]));
    const kind = step.kind ?? (step.at ? "boom" : "bar");
    if (
      (kind === "boom" || kind === "floor") !== (path.length === 1) &&
      kind !== "other"
    )
      throw new ToolError(
        path.length === 1
          ? `A ${kind} is a line, so give it two ends. \`at\` is for a boom or a floor position.`
          : `A ${kind} stands at one point: give \`at\`, not a line.`,
      );
    const name = step.name ?? nextPositionName(plan);
    if (plan.positions.some((p) => squash(p.name) === squash(name)))
      throw new ToolError(
        `There is already a position called "${name}". Give this one another name, or change that one with update-position.`,
      );
    const layer = layerOf(plan, step.layer ?? "Rig");
    const position = positionSchema.parse({
      id: uid(),
      layerId: layer.layerId,
      name,
      kind,
      path,
      z: step.heightMm ?? null,
      zBottom: step.bottomHeightMm ?? null,
      ...(step.widthMm !== undefined && { widthMm: step.widthMm }),
      ...(step.safeWorkingLoadKg !== undefined && {
        safeWorkingLoadKg: step.safeWorkingLoadKg,
      }),
      ...(step.numberedFrom && { numberedFrom: step.numberedFrom }),
      ...(step.rulerEveryMm !== undefined && {
        rulerEveryMm: step.rulerEveryMm,
      }),
      ...(step.nameShown && { nameShown: step.nameShown }),
      ...(step.notes !== undefined && { notes: step.notes }),
    });
    return {
      plan: { ...layer.plan, positions: [...layer.plan.positions, position] },
      ids: [position.id],
      say:
        path.length === 1
          ? `Added ${kind} ${name} at x ${path[0].x}, y ${path[0].y}.`
          : `Added ${kind} ${name}, ${metres(pathLength(path))} long, from x ${path[0].x}, y ${path[0].y} to x ${path[path.length - 1].x}, y ${path[path.length - 1].y}.`,
    };
  },

  "update-position"(plan, step) {
    const position = findPosition(plan, step.position);
    const { from, to, heightMm, bottomHeightMm, layer, name, ...rest } =
      step.set;
    if ((from === undefined) !== (to === undefined))
      throw new ToolError(
        "Give both `from` and `to` to move a position's ends.",
      );
    if (
      name !== undefined &&
      plan.positions.some(
        (p) => p.id !== position.id && squash(p.name) === squash(name),
      )
    )
      throw new ToolError(`There is already a position called "${name}".`);
    let next = plan;
    let layerId = position.layerId;
    if (layer !== undefined) ({ plan: next, layerId } = layerOf(next, layer));
    const path = from && to ? [from, to] : position.path;
    const changed = positionSchema.parse({
      ...position,
      ...rest,
      ...(name !== undefined && { name }),
      ...(heightMm !== undefined && { z: heightMm }),
      ...(bottomHeightMm !== undefined && { zBottom: bottomHeightMm }),
      layerId,
      path,
    });
    return {
      plan: {
        ...next,
        positions: next.positions.map((p) =>
          p.id === position.id ? changed : p,
        ),
        // Fixtures keep their distance along the bar, and to its side, when its ends move.
        fixtures:
          path === position.path
            ? next.fixtures
            : next.fixtures.map((fixture) => {
                if (fixture.positionId !== position.id) return fixture;
                const was = project(position.path, fixture.at);
                const now = place(path, was.along, was.side);
                return {
                  ...fixture,
                  at: now.point,
                  rotation: fixture.rotation + now.angle - was.angle,
                };
              }),
      },
      ids: [],
      say: `Changed ${changed.name}.`,
    };
  },

  "add-fixtures"(plan, step) {
    const found = typeOf(plan, step.type);
    const { type } = found;
    let next = found.plan;
    const position = step.position
      ? findPosition(next, step.position)
      : undefined;
    const ways = (
      [
        "count",
        "betweenFixtures",
        "x",
        "y",
        "along",
        "points",
        "heightsMm",
      ] as const
    ).filter((key) => step[key] !== undefined);
    if (ways.length !== 1)
      throw new ToolError(
        "Say where the fixtures go in exactly one way: `count` to space them evenly, `betweenFixtures` for the gaps between others, `x`, `y` or `along` for places along the position, `points` for exact points, or `heightsMm` up a boom.",
      );
    const way = ways[0];
    if (!position && way !== "points")
      throw new ToolError(
        `\`${way}\` places fixtures along a position, so name the \`position\`. Without one, give \`points\`.`,
      );

    let places: { at: Point; z?: number }[] = [];
    if (way === "points") places = step.points!.map((at) => ({ at }));
    else {
      const path = position!.path;
      const single = path.length === 1;
      if (way === "heightsMm" || (single && way === "count")) {
        // Seen from above these all hang at one point, so they're drawn in a row beside it,
        // away from the centre line, the lowest nearest: otherwise they'd hide each other.
        const already = next.fixtures.filter(
          (fixture) => fixture.positionId === position!.id,
        ).length;
        const heights: (number | undefined)[] =
          step.heightsMm ??
          Array.from({ length: step.count! }, () => undefined);
        const size = pathBounds(type.symbol.path);
        const gap = Math.max(
          600,
          size ? Math.max(size.x1 - size.x0, size.y1 - size.y0) + 200 : 0,
        );
        const away = path[0].x < 0 ? -1 : 1;
        const order = heights
          .map((z, index) => ({ z, index }))
          .sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
        places = heights.map((z, index) => ({
          at: {
            x:
              path[0].x +
              away *
                gap *
                (already +
                  order.findIndex((entry) => entry.index === index) +
                  1),
            y: path[0].y,
          },
          z,
        }));
      } else if (single) {
        throw new ToolError(
          `${position!.name} stands at one point, so fixtures on it are told apart by height. Use \`heightsMm\`, or \`points\` for fixtures round a floor position.`,
        );
      } else {
        const total = pathLength(path);
        let alongs: number[];
        if (way === "along") alongs = step.along!;
        else if (way === "betweenFixtures") {
          const there = selectFixtures(next, step.betweenFixtures!)
            .filter((fixture) => fixture.positionId === position!.id)
            .map((fixture) => project(path, fixture.at).along)
            .sort((a, b) => a - b);
          if (there.length < 2)
            throw new ToolError(
              `\`betweenFixtures\` needs at least two of those fixtures on ${position!.name}, and found ${there.length}. Check them with the fixtures function.`,
            );
          alongs = there.slice(1).map((along, i) => (along + there[i]) / 2);
        } else if (way === "x" || way === "y")
          alongs = step[way]!.map((value) => alongAt(position!, way, value));
        else {
          const count = step.count!;
          let first: number;
          let last: number;
          if (step.betweenX) {
            first = alongAt(position!, "x", step.betweenX[0]);
            last = alongAt(position!, "x", step.betweenX[1]);
          } else {
            const margin = Math.min(step.margin ?? 500, total / 2);
            first = margin;
            last = total - margin;
          }
          alongs =
            count === 1
              ? [(first + last) / 2]
              : Array.from(
                  { length: count },
                  (_, i) => first + ((last - first) * i) / (count - 1),
                );
        }
        const off = alongs.find((along) => along < -0.5 || along > total + 0.5);
        if (off !== undefined)
          throw new ToolError(
            `${Math.round(off)} mm along is off ${position!.name}, which is ${Math.round(total)} mm long.`,
          );
        places = alongs.map((along) => ({ at: place(path, along, 0).point }));
      }
    }

    const layer = layerOf(next, step.layer ?? "Rig");
    next = layer.plan;
    const fixtures = places.map(({ at, z }) =>
      fixtureSchema.parse({
        id: uid(),
        layerId: layer.layerId,
        typeId: type.id,
        positionId: position?.id ?? null,
        at: { x: Math.round(at.x * 10) / 10, y: Math.round(at.y * 10) / 10 },
        z: z ?? null,
        rotation: step.pointing !== undefined ? degreesOf(step.pointing) : 0,
      }),
    );
    const ids = fixtures.map((fixture) => fixture.id);
    next = { ...next, fixtures: [...next.fixtures, ...fixtures] };
    const set: FixtureSet = { ...step.set };
    if (step.focusAt) set.focusAt = step.focusAt;
    next = setOnFixtures(next, ids, set);

    const said: string[] = [];
    // Fixtures already hanging keep their unit numbers unless the step asks: they are often what
    // the patch or the dimmers are written against.
    const hungBefore = position
      ? next.fixtures.filter(
          (fixture) =>
            fixture.positionId === position.id && !ids.includes(fixture.id),
        ).length
      : 0;
    if (position && step.numberUnits === undefined && hungBefore > 0)
      said.push(
        `units left alone, as ${hungBefore} already hung there: give the new ones a unit with \`set\`, or number the whole position again with \`numberUnits: true\``,
      );
    if (position && (step.numberUnits ?? hungBefore === 0)) {
      if (position.path.length > 1) next = renumberUnits(next, [position.id]);
      else {
        // On a boom, unit 1 is the highest.
        const onIt = next.fixtures
          .filter((fixture) => fixture.positionId === position.id)
          .sort((a, b) => (b.z ?? 0) - (a.z ?? 0));
        const units = new Map(
          onIt.map((fixture, index) => [fixture.id, String(index + 1)]),
        );
        next = {
          ...next,
          fixtures: next.fixtures.map((fixture) =>
            units.has(fixture.id)
              ? { ...fixture, unit: units.get(fixture.id)! }
              : fixture,
          ),
        };
      }
      said.push(hungBefore > 0 ? "units numbered again" : "units numbered");
    }
    const rows = () => {
      const chosen = new Set(ids);
      return planRows(next).filter((row) => chosen.has(row.fixture.id));
    };
    if (step.channelFrom !== undefined) {
      const stride = (step.channelStep ?? 1) * type.cells;
      const result = fillSequence(next, rows(), {
        field: "channel",
        start: step.channelFrom,
        step: stride,
      });
      if (!result.ok) throw new ToolError(result.message);
      next = result.plan;
      said.push(
        ids.length * type.cells === 1
          ? `channel ${step.channelFrom}`
          : `channels ${step.channelFrom} to ${step.channelFrom + stride * (ids.length - 1) + type.cells - 1}`,
      );
    }
    if (step.addressFrom !== undefined) {
      const text = String(step.addressFrom);
      const match = /^(?:(\d+)\s*[/.:]\s*)?(\d+)$/.exec(text.trim());
      if (!match)
        throw new ToolError(
          `addressFrom "${text}" isn't an address. Give one from 1 to 512, with its universe first if it isn't 1, such as 2/101.`,
        );
      const result = fillSequence(next, rows(), {
        field: "address",
        universe: match[1] ? Number(match[1]) : 1,
        start: Number(match[2]),
      });
      if (!result.ok) throw new ToolError(result.message);
      next = result.plan;
      said.push(`patched from ${text}`);
    }
    if (type.cells > 1) {
      const chosen = new Set(ids);
      next = {
        ...next,
        fixtures: next.fixtures.map((fixture) =>
          chosen.has(fixture.id) ? numberCells(fixture, type) : fixture,
        ),
      };
    }
    const at = (p: Point) => `x ${Math.round(p.x)}, y ${Math.round(p.y)}`;
    const first = fixtures[0].at;
    const last = fixtures[fixtures.length - 1].at;
    const where =
      position?.path.length === 1
        ? `, drawn in a row beside it from ${at(first)}`
        : fixtures.length === 1
          ? ` at ${at(first)}`
          : ` from ${at(first)} to ${at(last)}`;
    return {
      plan: next,
      ids,
      say: `Added ${plural(ids.length, "fixture")} of type ${type.name}${position ? ` to ${position.name}` : ""}${where}${said.length ? `; ${said.join("; ")}` : ""}.`,
    };
  },

  "set-fixtures"(plan, step, made) {
    const ids = selectFixtures(plan, step.fixtures, made).map((f) => f.id);
    if (!ids.length)
      throw new ToolError(
        "No fixtures fit that description, so nothing would change. Check it with the fixtures function.",
      );
    return {
      plan: setOnFixtures(plan, ids, step.set),
      ids: [],
      say: `Set ${Object.keys(step.set).join(", ")} on ${plural(ids.length, "fixture")}.`,
    };
  },

  number(plan, step, made) {
    const chosen = selectFixtures(plan, step.fixtures, made);
    if (!chosen.length)
      throw new ToolError(
        "No fixtures fit that description, so there is nothing to number.",
      );
    const ids = chosen.map((fixture) => fixture.id);
    const order = step.order ?? "position";
    let rows =
      order === "position" || order === "channel" || order === "plan"
        ? orderForSequence(plan, ids, order)
        : orderForSequence(plan, ids, "plan");
    if (order === "x" || order === "-x" || order === "y" || order === "-y") {
      const axis = order.endsWith("x") ? "x" : "y";
      const way = order.startsWith("-") ? -1 : 1;
      rows = [...rows].sort(
        (a, b) => way * (a.fixture.at[axis] - b.fixture.at[axis]),
      );
    }
    const result = fillSequence(
      plan,
      rows,
      step.field === "address"
        ? { field: "address", universe: step.universe ?? 1, start: step.from }
        : { field: step.field, start: step.from, step: step.step ?? 1 },
    );
    if (!result.ok) throw new ToolError(result.message);
    return {
      plan: result.plan,
      ids: [],
      say: `Numbered the ${step.field} of ${plural(ids.length, "fixture")} from ${step.from}.`,
    };
  },

  "renumber-units"(plan, step) {
    const ids =
      step.positions === "all"
        ? plan.positions.map((position) => position.id)
        : step.positions.map((ref) => findPosition(plan, ref).id);
    return {
      plan: renumberUnits(plan, ids, step.continuous ?? false),
      ids: [],
      say: `Numbered the units on ${plural(ids.length, "position")}.`,
    };
  },

  move(plan, step, made) {
    const ids = selectItems(plan, step.items, made);
    if (!ids.length)
      throw new ToolError(
        "Nothing fits that description, so nothing would move.",
      );
    if (step.x) {
      const chosen = plan.fixtures.filter((fixture) =>
        ids.includes(fixture.id),
      );
      const position = plan.positions.find(
        (p) => p.id === chosen[0]?.positionId,
      );
      if (
        chosen.length !== ids.length ||
        !position ||
        position.path.length < 2 ||
        chosen.some((fixture) => fixture.positionId !== position.id)
      )
        throw new ToolError(
          '`x` respaces fixtures that all hang on one bar. Choose them with a position, such as { "position": "LX 1", "type": "martin-mac-aura" }.',
        );
      if (step.x.length !== chosen.length)
        throw new ToolError(
          `${chosen.length} fixtures were chosen and \`x\` has ${step.x.length} values. Give one x for each.`,
        );
      const order = [...chosen].sort(
        (a, b) => a.at.x - b.at.x || a.at.y - b.at.y,
      );
      const xs = [...step.x].sort((a, b) => a - b);
      const places = new Map(
        order.map((fixture, i) => [
          fixture.id,
          place(position.path, alongAt(position, "x", xs[i]), 0).point,
        ]),
      );
      return {
        plan: {
          ...plan,
          fixtures: plan.fixtures.map((fixture) =>
            places.has(fixture.id)
              ? { ...fixture, at: places.get(fixture.id)!, schematic: null }
              : fixture,
          ),
        },
        ids: [],
        say: `Respaced ${plural(chosen.length, "fixture")} on ${position.name}, at x ${xs.join(", ")}. Unit numbers are unchanged: renumber-units counts them again.`,
      };
    }
    if ((step.by === undefined) === (step.to === undefined))
      throw new ToolError(
        "Give `by`, how far to move, `to`, where to put one thing, or `x` to respace fixtures along a bar.",
      );
    const layout = step.layout ?? "scaled";
    let delta = step.by;
    if (step.to) {
      if (ids.length !== 1)
        throw new ToolError(
          `\`to\` places one thing, and ${ids.length} were chosen. Move several with \`by\`, or one at a time.`,
        );
      const [at] = itemPoints(plan, ids[0], layout);
      if (!at)
        throw new ToolError(
          "That thing has no point to place. Move it with `by`.",
        );
      delta = { x: step.to.x - at.x, y: step.to.y - at.y };
    }
    // A fixture let go within 150 mm of a bar hangs on it.
    const moved = moveItems(plan, ids, delta!, layout, 150);
    // Fixtures on a boom, or any position at one point, are drawn beside it and never on it. So
    // one that lands on no other position still hangs where it did: moveItems keeps it there.
    const onePoint = new Set(
      plan.positions.filter((p) => p.path.length === 1).map((p) => p.id),
    );
    const before = new Map(plan.fixtures.map((f) => [f.id, f.positionId]));
    let kept = 0;
    let letGo = 0;
    for (const fixture of moved.fixtures) {
      const was = before.get(fixture.id) ?? null;
      if (!ids.includes(fixture.id) || !was) continue;
      if (fixture.positionId === was && onePoint.has(was)) kept++;
      else if (fixture.positionId === null) letGo++;
    }
    return {
      plan: moved,
      ids: [],
      say:
        `Moved ${plural(ids.length, "thing")} by x ${delta!.x}, y ${delta!.y}.` +
        (kept
          ? ` ${plural(kept, "fixture")} still ${kept === 1 ? "hangs" : "hang"} on ${kept === 1 ? "its" : "their"} boom or floor position.`
          : "") +
        (letGo
          ? ` ${plural(letGo, "fixture")} left ${letGo === 1 ? "its" : "their"} bar and now ${letGo === 1 ? "hangs" : "hang"} on no position.`
          : ""),
    };
  },

  rotate(plan, step, made) {
    const ids = selectItems(plan, step.items, made);
    return {
      plan: rotateItems(plan, ids, step.by, "scaled"),
      ids: [],
      say: `Turned ${plural(ids.length, "thing")} by ${step.by} degrees.`,
    };
  },

  delete(plan, step, made) {
    const ids = selectItems(plan, step.items, made);
    if (!ids.length)
      throw new ToolError(
        "Nothing fits that description, so nothing would be deleted.",
      );
    return {
      plan: deleteItems(plan, ids),
      ids: [],
      say: `Deleted ${plural(ids.length, "thing")}.`,
    };
  },

  duplicate(plan, step, made) {
    const ids = selectItems(plan, step.items, made);
    if (!ids.length)
      throw new ToolError(
        "Nothing fits that description, so there is nothing to copy.",
      );
    if (!step.mirror && !step.by)
      throw new ToolError(
        "Say where the copies go: `by` to move them, or `mirror` for the other side of the centre line.",
      );
    const clip = copyItems(plan, ids);
    const pasted = pasteClip(plan, clip, step.by ?? { x: 0, y: 0 }, "scaled");
    let next = pasted.plan;
    if (step.mirror) next = mirrorItems(next, pasted.ids, "scaled");
    // Copied positions need names of their own.
    const before = new Set(plan.positions.map((position) => position.id));
    const taken = new Set(plan.positions.map((p) => squash(p.name)));
    let named = 0;
    next = {
      ...next,
      positions: next.positions.map((position) => {
        if (before.has(position.id)) return position;
        let name = step.names?.[named++] ?? `${position.name} copy`;
        while (taken.has(squash(name))) name = `${name} copy`;
        taken.add(squash(name));
        return { ...position, name };
      }),
    };
    const old = new Set(
      [
        ...plan.positions,
        ...plan.fixtures,
        ...plan.shapes,
        ...plan.notes,
        ...plan.backdrops,
      ].map((i) => i.id),
    );
    const made2 = [
      ...next.positions,
      ...next.fixtures,
      ...next.shapes,
      ...next.notes,
      ...next.backdrops,
    ]
      .filter((item) => !old.has(item.id))
      .map((item) => item.id);
    return {
      plan: next,
      ids: made2,
      say: `Copied ${plural(made2.length, "thing")}${step.mirror ? " to the other side of the centre line" : ""}.`,
    };
  },

  mirror(plan, step, made) {
    const ids = selectItems(plan, step.items, made);
    return {
      plan: mirrorItems(plan, ids, "scaled"),
      ids: [],
      say: `Flipped ${plural(ids.length, "thing")} across the centre line.`,
    };
  },

  arrange(plan, step, made) {
    const ids = selectItems(plan, step.items, made);
    let next = plan;
    if (step.align) next = alignItems(next, ids, step.align, "scaled");
    if (step.distribute)
      next = distributeItems(next, ids, step.distribute, "scaled");
    if (step.group === true) next = groupItems(next, ids);
    if (step.group === false) next = ungroupItems(next, ids);
    if (
      next === plan &&
      step.group === undefined &&
      !step.align &&
      !step.distribute
    )
      throw new ToolError("Give `align`, `distribute` or `group`.");
    return {
      plan: next,
      ids: [],
      say: `Arranged ${plural(ids.length, "thing")}.`,
    };
  },

  "add-shape"(plan, step) {
    const { do: _, layer: layerRef, ...fields } = step;
    const layer = layerOf(plan, layerRef ?? "Set");
    const needs: Record<typeof step.kind, (keyof typeof step)[]> = {
      rectangle: ["at", "widthMm", "heightMm"],
      ellipse: ["at", "radiusXMm", "radiusYMm"],
      polyline: ["points"],
      dimension: ["from", "to"],
      path: ["d"],
    };
    const missing = needs[step.kind].filter((key) => step[key] === undefined);
    if (missing.length)
      throw new ToolError(
        `A ${step.kind} needs ${needs[step.kind].map((k) => `\`${k}\``).join(", ")}. Missing: ${missing.join(", ")}.`,
      );
    const parsed = shapeSchema.safeParse({
      ...fields,
      id: uid(),
      layerId: layer.layerId,
    });
    if (!parsed.success)
      throw new ToolError(
        `That ${step.kind} isn't valid: ${issues(parsed.error)}.`,
      );
    return {
      plan: { ...layer.plan, shapes: [...layer.plan.shapes, parsed.data] },
      ids: [parsed.data.id],
      say: `Drew a ${step.kind}.`,
    };
  },

  "add-note"(plan, step) {
    const { do: _, layer: layerRef, ...fields } = step;
    const layer = layerOf(plan, layerRef ?? "Set");
    const note = noteSchema.parse({
      ...fields,
      id: uid(),
      layerId: layer.layerId,
    });
    return {
      plan: { ...layer.plan, notes: [...layer.plan.notes, note] },
      ids: [note.id],
      say: `Wrote "${note.text.slice(0, 40)}".`,
    };
  },

  "set-type"(plan, step) {
    const found = typeOf(plan, step.type);
    let type = { ...found.type, ...step.set };
    const scale = plan.page.scale;
    for (const [field, where] of Object.entries(step.labels ?? {}))
      type = {
        ...type,
        labels: placeLabel(
          type,
          field as (typeof LABEL_FIELDS)[number],
          where === "none" ? null : (where as (typeof PLACES)[number]["value"]),
          scale,
        ),
      };
    if (step.labelSizePaperMm !== undefined) {
      type = {
        ...type,
        labels: type.labels.map((slot) => ({
          ...slot,
          sizePaperMm: step.labelSizePaperMm!,
        })),
      };
      // Stacked labels sit a line apart, so they're placed again at the new size.
      for (const slot of type.labels)
        type = {
          ...type,
          labels: placeLabel(type, slot.field, placeOf(type, slot), scale),
        };
    }
    const parsed = fixtureTypeSchema.safeParse(type);
    if (!parsed.success)
      throw new ToolError(
        `That isn't valid for a fixture type: ${issues(parsed.error)}.`,
      );
    return {
      plan: {
        ...found.plan,
        fixtureTypes: found.plan.fixtureTypes.map((t) =>
          t.id === type.id ? parsed.data : t,
        ),
      },
      ids: [],
      say: `Changed the fixture type ${parsed.data.name}.`,
    };
  },

  "set-layer"(plan, step) {
    const found = layerOf(plan, step.layer);
    return {
      plan: {
        ...found.plan,
        layers: found.plan.layers.map((layer) =>
          layer.id === found.layerId ? { ...layer, ...step.set } : layer,
        ),
      },
      ids: [found.layerId],
      say: `Set the layer ${step.set?.name ?? step.layer}.`,
    };
  },

  "set-info"(plan, step) {
    const { do: _, name, ...info } = step;
    return {
      plan: {
        ...plan,
        ...(name !== undefined && { name }),
        info: { ...plan.info, ...info },
      },
      ids: [],
      say: "Set the title block.",
    };
  },

  "set-page"(plan, step) {
    let page = { ...plan.page };
    if (step.paper || step.orientation) {
      const [long, short] = step.paper
        ? PAPER[step.paper]
        : [
            Math.max(page.widthPaperMm, page.heightPaperMm),
            Math.min(page.widthPaperMm, page.heightPaperMm),
          ];
      const portrait =
        step.orientation === "portrait" ||
        (!step.orientation && page.heightPaperMm > page.widthPaperMm);
      page.widthPaperMm = portrait ? short : long;
      page.heightPaperMm = portrait ? long : short;
    }
    for (const key of [
      "scale",
      "centre",
      "layout",
      "units",
      "keyShown",
      "colourFill",
      "minFixtureSpacingMm",
      "minTextPaperMm",
    ] as const)
      if (step[key] !== undefined) (page[key] as unknown) = step[key];
    if (step.titleBlock)
      page.titleBlock = { ...page.titleBlock, ...step.titleBlock };
    let said = "";
    if (step.fit) {
      // Room round the outermost points for symbols and their labels.
      const box = boxOf(planPoints(plan, "scaled"));
      if (!box)
        throw new ToolError(
          "There is nothing on the plan to fit the sheet to yet. Draw first, then fit.",
        );
      const pad = 1200;
      const width = box.x1 - box.x0 + pad * 2;
      const height = box.y1 - box.y0 + pad * 2;
      const block = page.titleBlock.shown ? TITLE_BLOCK_PAPER_MM : 0;
      const roomX = page.widthPaperMm - page.marginPaperMm * 2 - block;
      const roomY = page.heightPaperMm - page.marginPaperMm * 2;
      const scale =
        step.scale ??
        SCALES.find((s) => width <= roomX * s && height <= roomY * s) ??
        1000;
      const right = page.titleBlock.corner.endsWith("right");
      page.scale = scale;
      page.centre = {
        x: Math.round(
          (box.x0 + box.x1) / 2 + ((right ? 1 : -1) * block * scale) / 2,
        ),
        y: Math.round((box.y0 + box.y1) / 2),
      };
      said = ` Everything fits at 1:${scale}, where the drawing is ${Math.round((box.x1 - box.x0) / scale)} by ${Math.round((box.y1 - box.y0) / scale)} mm on the paper.`;
    }
    return {
      plan: { ...plan, page },
      ids: [],
      say: `Set the sheet to ${page.widthPaperMm} by ${page.heightPaperMm} mm at 1:${page.scale}.${said}`,
    };
  },

  update(plan, step) {
    if ("id" in step.set) throw new ToolError("An id can't be changed.");
    const lists = [
      ["positions", positionSchema],
      ["fixtures", fixtureSchema],
      ["shapes", shapeSchema],
      ["notes", noteSchema],
      ["backdrops", backdropSchema],
      ["layers", layerSchema],
      ["fixtureTypes", fixtureTypeSchema],
    ] as const;
    for (const [list, schema] of lists) {
      const item = (plan[list] as { id: string }[]).find(
        (item) => item.id === step.id,
      );
      if (!item) continue;
      const parsed = schema.safeParse({ ...item, ...step.set });
      if (!parsed.success)
        throw new ToolError(
          `That isn't valid for one of the plan's ${list}: ${issues(parsed.error)}. The read function's \`document\` shows the fields it has.`,
        );
      return {
        plan: {
          ...plan,
          [list]: (plan[list] as { id: string }[]).map((other) =>
            other.id === step.id ? parsed.data : other,
          ),
        },
        ids: [],
        say: `Set ${Object.keys(step.set).join(", ")} on one of the plan's ${list}.`,
      };
    }
    throw new ToolError(
      `Nothing on the plan has the id ${step.id}. Read the plan again for the ids of what is on it.`,
    );
  },
};

/** A Zod error as a short list of what is wrong and where. */
function issues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join(".") || "it"}: ${issue.message}`)
    .join("; ");
}

export interface StepResult {
  step: number;
  do: StepName;
  did: string;
  /** Ids of what the step added, in order. */
  ids?: string[];
}

/**
 * Applies steps in order to a plan. Throws a ToolError naming the step that can't be done and
 * why, in which case nothing has changed: the plan given is never altered.
 */
export function applySteps(
  plan: PlanDocument,
  steps: unknown[],
): { plan: PlanDocument; results: StepResult[] } {
  let next = plan;
  const made: Made = [];
  const results: StepResult[] = [];
  steps.forEach((raw, index) => {
    const number = index + 1;
    const name = (raw as { do?: unknown } | null)?.do;
    if (typeof name !== "string" || !Object.hasOwn(STEPS, name))
      throw new ToolError(
        `Step ${number} has no \`do\` this App knows${typeof name === "string" ? ` ("${name}")` : ""}. The steps are: ${STEP_NAMES.join(", ")}. The guide function describes each.`,
      );
    const kind = name as StepName;
    const parsed = STEPS[kind].safeParse(raw);
    if (!parsed.success)
      throw new ToolError(
        `Step ${number} (${kind}) isn't written as it should be: ${issues(parsed.error)}. The guide function, with topic "${kind}", gives its exact fields.`,
      );
    let done: Done;
    try {
      done = (DO[kind] as (p: PlanDocument, s: unknown, m: Made) => Done)(
        next,
        parsed.data,
        made,
      );
    } catch (error) {
      if (error instanceof ToolError)
        throw new ToolError(`Step ${number} (${kind}): ${error.message}`);
      if (error instanceof z.ZodError)
        throw new ToolError(`Step ${number} (${kind}): ${issues(error)}.`);
      throw error;
    }
    next = done.plan;
    made.push(done.ids);
    results.push({
      step: number,
      do: kind,
      did: done.say,
      ...(done.ids.length && { ids: done.ids }),
    });
  });
  const whole = planDocumentSchema.safeParse(next);
  if (!whole.success)
    throw new ToolError(
      `After those steps the plan would not be valid: ${issues(whole.error)}.`,
    );
  return { plan: whole.data, results };
}
