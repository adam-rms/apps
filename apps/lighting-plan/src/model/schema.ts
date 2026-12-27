// The lighting plan document: what a plan is, whatever draws it.
//
// This is the saved format, and the only thing the editor's parts share. The canvas, the
// paperwork, printing and import all read and write a PlanDocument, and none of them adds to it
// anything only it understands, so the drawing engine can change without touching saved plans.
//
// Conventions:
// - Lengths are millimetres in the real world, unless a name ends `PaperMm`: those are
//   millimetres on the printed page, such as text sizes and line weights.
// - The origin is where the centre line meets the setting line. x runs towards stage left, y
//   runs upstage and z is the height above the stage floor. Drawn with upstage at the top, that
//   is x to the right and y up the page.
// - Angles are degrees anticlockwise seen from above. A fixture at 0 points upstage.
// - A plan has two layouts of the same positions and fixtures: "scaled", where everything is where
//   it really is, and "schematic", where bars are spaced out to read clearly. `path` and `at` are
//   the scaled places. A position moved in the schematic layout keeps its line there in
//   `schematic`. A fixture on a position is drawn in the schematic layout as far along its
//   position's schematic line, and as far to the side of it, as it really is on the real one, so
//   its place isn't stored twice. A fixture keeps a `schematic` place of its own only when it's
//   on no position, or has been moved by hand there. Without one, it's drawn where it really is.
// - Every id is unique in its document. Things refer to each other by id, never by position in
//   a list. The order of a list is the order it's drawn in, first at the back.
import { z } from "zod";

export const PLAN_FORMAT = "adamrms-lighting-plan";
/** Raise it when a document written by this code can't be read by the code before it. */
export const PLAN_VERSION = 1;

const id = z.string().min(1).max(64);
const text = z.string().max(2000).default("");
const mm = z.number();
const degrees = z.number().default(0);

/** A point on the plan, seen from above. */
export const pointSchema = z.object({ x: mm, y: mm });

/** How a line or outline is drawn. */
export const strokeSchema = z.object({
  /** A CSS colour, such as `#000000`. */
  colour: z.string().max(32).default("#000000"),
  widthPaperMm: z.number().min(0).max(10).default(0.25),
  /** Dash and gap lengths on paper, such as [2, 1]. Empty for a solid line. */
  dashPaperMm: z.array(z.number().min(0).max(100)).max(8).default([]),
});

/**
 * A layer groups things to show, hide, lock and print together, such as "Set", "Rig" or
 * "Front of house". Everything drawn belongs to one.
 */
export const layerSchema = z.object({
  id,
  name: z.string().max(100),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  /** Whether it appears on the printed plan. */
  printed: z.boolean().default(true),
  /** Draws everything on it in pale grey, such as a house rig this show doesn't use. */
  greyed: z.boolean().default(false),
});

/** The layouts a plan has. */
const LAYOUTS = ["scaled", "schematic"] as const;
/** Which layouts something that isn't a position or fixture is drawn in. */
const shownIn = z.enum(["both", ...LAYOUTS]).default("both");

/** Things grouped together share a `groupId`, and are selected and moved as one. */
const groupId = id.nullable().default(null);

// --- Where fixtures hang ---

/**
 * Somewhere fixtures hang or stand: a bar, a truss, a boom, a ladder or the floor. Paperwork
 * groups fixtures by it.
 */
export const positionSchema = z.object({
  id,
  layerId: id,
  groupId,
  /** Such as "LX 1" or "FOH bar". */
  name: z.string().max(100),
  kind: z.enum(["bar", "truss", "boom", "ladder", "floor", "other"]),
  /**
   * Its line seen from above, end to end. A bar has two points; a curved or cornered truss has
   * more. A boom or a floor position has one.
   */
  path: z.array(pointSchema).min(1).max(200),
  /** Its line in the schematic layout, if it's been moved there. */
  schematic: z
    .object({ path: z.array(pointSchema).min(1).max(200) })
    .nullable()
    .default(null),
  /** Height above the stage floor, where it's known. For a boom, the height of its top. */
  z: mm.nullable().default(null),
  /**
   * For a boom or a ladder, the height of its bottom above the stage floor, where it's known.
   * Its name then reads "Boom SL (1.2 m to 3 m)".
   */
  zBottom: mm.nullable().default(null),
  /** Outside diameter of a bar, or width of a truss, as drawn. */
  widthMm: z.number().min(0).max(5000).default(48),
  stroke: strokeSchema.prefault({}),
  /** Which end of its path its name is written at. */
  nameShown: z.enum(["none", "start", "end", "both"]).default("start"),
  /**
   * Where the middle of its name is written, from the first point of its path, if it's been
   * moved. Null writes it just beyond the end. The name at the far end, where shown, is
   * mirrored: the last point of the path plus (-x, y).
   */
  nameOffset: pointSchema.nullable().default(null),
  nameSizePaperMm: z.number().min(0.5).max(100).default(3),
  nameBold: z.boolean().default(true),
  nameItalic: z.boolean().default(false),
  /** Whether its height is written after its name, such as "LX 1 (6.5 m)". */
  heightShown: z.boolean().default(true),
  /** Marks drawn along it this far apart, measured from the centre line, or none. */
  rulerEveryMm: z.number().min(10).max(100_000).nullable().default(null),
  /** Which end of its path unit numbers count from. */
  numberedFrom: z.enum(["start", "end"]).default("start"),
  safeWorkingLoadKg: z.number().min(0).nullable().default(null),
  notes: text,
});

// --- Fixtures ---

/** The fields of a fixture that paperwork lists and a symbol can show beside it. */
export const FIXTURE_FIELDS = [
  "unit",
  "channel",
  "dimmer",
  "address",
  "circuit",
  "colour",
  "frost",
  "gobo",
  "purpose",
  "notes",
] as const;

/**
 * What can be written beside a fixture's symbol: its paperwork fields, and "height", which is
 * worked out from the fixture's own height, or its position's, and written in the plan's units.
 */
export const LABEL_FIELDS = [...FIXTURE_FIELDS, "height"] as const;

/** Where one field is written beside a fixture's symbol. */
export const labelSlotSchema = z.object({
  field: z.enum(LABEL_FIELDS),
  /**
   * From the symbol's hanging point, in the symbol's own frame: x to its right, y towards its
   * front. The label keeps its place on the symbol as the fixture turns, but reads upright.
   */
  offset: pointSchema,
  /** The shape drawn round it, such as a circle round a channel number. */
  frame: z.enum(["none", "circle", "hexagon", "box"]).default("none"),
  sizePaperMm: z.number().min(0.5).max(50).default(2.5),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
});

/**
 * A kind of fixture used on the plan, such as "ETC Source Four 26°". A document carries every
 * type its fixtures use, so it draws the same wherever it's opened.
 */
export const fixtureTypeSchema = z.object({
  id,
  name: z.string().max(200),
  /** For the key and tight columns, such as "S4 26". */
  shortName: z.string().max(40).default(""),
  manufacturer: z.string().max(200).default(""),
  /** Watts at full, for load paperwork. */
  wattage: z.number().min(0).nullable().default(null),
  weightKg: z.number().min(0).nullable().default(null),
  lamp: z.string().max(100).default(""),
  /** The colour frame it takes, such as "159 x 159 mm", for the colour cut list. */
  frameSize: z.string().max(40).default(""),
  /** In degrees, where they're fixed. */
  beamAngle: z.number().min(0).max(360).nullable().default(null),
  fieldAngle: z.number().min(0).max(360).nullable().default(null),
  /** Its control modes, with how many DMX addresses each takes. A dimmed lantern has none. */
  modes: z
    .array(
      z.object({
        name: z.string().max(100),
        addresses: z.number().int().min(1).max(512),
      }),
    )
    .max(50)
    .default([]),
  symbol: z.object({
    /** The symbol's key in the editor's library, if it came from there. */
    key: z.string().max(100).nullable().default(null),
    /**
     * Its outline as SVG path data, in millimetres at full size. The origin is the hanging
     * point, and the fixture's front is towards +y.
     */
    path: z.string().max(20_000),
    /** Lighter lines drawn inside the outline, such as a lens or a yoke, in the same frame. */
    detailPath: z.string().max(20_000).default(""),
  }),
  /**
   * How many separately controlled cells it has, side by side: 4 for a four-circuit batten.
   * Each has its own channel, address and colour.
   */
  cells: z.number().int().min(1).max(64).default(1),
  /** The fields shown beside each fixture of this type, and where. */
  labels: z.array(labelSlotSchema).max(20).default([]),
  /** The AdamRMS asset type this is, if any: what availability and project lines are worked out from. */
  assetTypeUuid: z.string().max(64).nullable().default(null),
});

/** One fixture on the plan. */
/** One cell of a fixture with several, such as one circuit of a batten. */
export const cellSchema = z.object({
  channel: z.string().max(100).default(""),
  dimmer: z.string().max(100).default(""),
  circuit: z.string().max(100).default(""),
  universe: z.number().int().min(1).max(32_768).nullable().default(null),
  address: z.number().int().min(1).max(512).nullable().default(null),
  colour: z.string().max(100).default(""),
});

export const fixtureSchema = z.object({
  id,
  layerId: id,
  groupId,
  typeId: id,
  /** The position it hangs on, or null if it's placed freely. `at` is where it's drawn either way. */
  positionId: id.nullable().default(null),
  at: pointSchema,
  /** Height above the stage floor, if it isn't its position's. */
  z: mm.nullable().default(null),
  rotation: degrees,
  /** Its own place in the schematic layout, in place of the one worked out from its position. */
  schematic: z
    .object({ at: pointSchema, rotation: degrees })
    .nullable()
    .default(null),
  /** Where it's focused, for a beam or focus line. */
  focus: pointSchema.nullable().default(null),

  /**
   * False for a light that's rigged but not used, or a spare: drawn in grey and left out of the
   * hookup, but still counted.
   */
  inUse: z.boolean().default(true),
  /** A CSS colour that fills this fixture's symbol, to colour-code it. Null for the symbol's usual fill. */
  fill: z.string().max(32).nullable().default(null),
  /** Fields whose label isn't drawn beside this fixture, though its type shows them. */
  hiddenLabels: z
    .array(z.enum(LABEL_FIELDS))
    .max(LABEL_FIELDS.length)
    .default([]),
  /**
   * True for a fixture that's part of the venue's own rig, such as one copied from its house
   * rig: it's already there, so it isn't equipment the project has to bring.
   */
  venueOwned: z.boolean().default(false),
  /** A label moved by hand on this fixture alone, in place of its type's offset for that field. */
  labelOffsets: z.partialRecord(z.enum(LABEL_FIELDS), pointSchema).default({}),

  /**
   * For a fixture whose type has several cells, such as a batten with four circuits: the
   * paperwork of its second cell onwards, in order. The fields below are its first cell's.
   */
  otherCells: z.array(cellSchema).max(63).default([]),

  // Paperwork. Text, as people write "12a" and "(45)", but for the DMX address, which is checked.
  unit: z.string().max(100).default(""),
  channel: z.string().max(100).default(""),
  dimmer: z.string().max(100).default(""),
  universe: z.number().int().min(1).max(32_768).nullable().default(null),
  /** Its first DMX address in the universe. */
  address: z.number().int().min(1).max(512).nullable().default(null),
  /** The name of the one of its type's `modes` it's set to. */
  mode: z.string().max(100).default(""),
  circuit: z.string().max(100).default(""),
  colour: z.string().max(100).default(""),
  frost: z.string().max(100).default(""),
  gobo: z.string().max(100).default(""),
  purpose: z.string().max(200).default(""),
  focusNote: text,
  /** Such as a barn door, an iris or a top hat. */
  accessories: z.array(z.string().max(100)).max(20).default([]),
  notes: text,
  /** Any other columns the organisation keeps, by name. */
  custom: z.record(z.string().max(100), z.string().max(500)).default({}),

  /**
   * The one AdamRMS asset this fixture is, if it's been chosen, such as the lantern with a
   * given asset tag. Its type's `assetTypeUuid` says what kind it is before then.
   */
  assetUuid: z.string().max(64).nullable().default(null),
});

// --- The set, notes and backdrops ---

const drawn = {
  id,
  layerId: id,
  groupId,
  shownIn,
  stroke: strokeSchema.prefault({}),
  /** A CSS colour, or null for no fill. */
  fill: z.string().max(32).nullable().default(null),
  opacity: z.number().min(0).max(1).default(1),
};

/**
 * A piece of drawing that isn't a fixture or a position: the stage edge, a flat, the proscenium,
 * a venue's walls.
 */
export const shapeSchema = z.discriminatedUnion("kind", [
  z.object({
    ...drawn,
    kind: z.literal("polyline"),
    points: z.array(pointSchema).min(2).max(5000),
    /** Whether the last point joins the first. */
    closed: z.boolean().default(false),
    /** Arrowheads, for a callout pointing at something. */
    arrows: z.enum(["none", "start", "end", "both"]).default("none"),
  }),
  z.object({
    ...drawn,
    kind: z.literal("rectangle"),
    /** Its centre. */
    at: pointSchema,
    widthMm: z.number().min(0),
    heightMm: z.number().min(0),
    rotation: degrees,
  }),
  z.object({
    ...drawn,
    kind: z.literal("ellipse"),
    at: pointSchema,
    radiusXMm: z.number().min(0),
    radiusYMm: z.number().min(0),
    rotation: degrees,
  }),
  z.object({
    ...drawn,
    kind: z.literal("dimension"),
    /** The two points measured between. */
    from: pointSchema,
    to: pointSchema,
    /**
     * The thing each end is fixed to, if any: a fixture, a position or a shape, and which of its
     * points. The end follows that thing when it moves, and `from` or `to` is where it last was.
     */
    fromRef: z
      // `id` names a fixture, a position or another shape on this plan.
      .object({ id, point: z.number().int().min(0).max(5000) })
      .nullable()
      .default(null),
    toRef: z
      .object({ id, point: z.number().int().min(0).max(5000) })
      .nullable()
      .default(null),
    /** How far the dimension line sits from the two points, to the left of from-to. */
    offsetMm: mm.default(0),
    sizePaperMm: z.number().min(0.5).max(50).default(2.5),
  }),
  z.object({
    ...drawn,
    kind: z.literal("path"),
    /** SVG path data in millimetres, for curves and imported drawings. y runs upstage, as everywhere. */
    d: z.string().max(200_000),
  }),
]);

/** Text on the plan that isn't a fixture's own label. */
export const noteSchema = z.object({
  id,
  layerId: id,
  groupId,
  shownIn,
  at: pointSchema,
  text: z.string().max(2000),
  sizePaperMm: z.number().min(0.5).max(200).default(3),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  rotation: degrees,
  align: z.enum(["left", "centre", "right"]).default("left"),
  colour: z.string().max(32).default("#000000"),
  /** A CSS colour that fills a box behind the text, such as black behind white text. Null for none. */
  background: z.string().max(32).nullable().default(null),
});

/**
 * A picture drawn under the plan, such as a venue's ground plan. The picture is a file of its
 * own on the project or on its venue, so the document stays small.
 */
export const backdropSchema = z.object({
  id,
  layerId: id,
  groupId,
  shownIn,
  file: z.object({
    on: z.enum(["project", "venue"]),
    fileUuid: z.string().max(64),
  }),
  /** Its centre. */
  at: pointSchema,
  /** Its size in the real world, which sets its scale. */
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  rotation: degrees,
  opacity: z.number().min(0).max(1).default(1),
});

// --- Page setup ---

export const pageSchema = z.object({
  /** The sheet, landscape or portrait as given. A1 landscape is 841 by 594. */
  widthPaperMm: z.number().min(50).max(5000).default(841),
  heightPaperMm: z.number().min(50).max(5000).default(594),
  marginPaperMm: z.number().min(0).max(200).default(10),
  /** The smallest text that reads on the printed sheet. Checks flag anything written smaller. */
  minTextPaperMm: z.number().min(0.5).max(20).default(1.8),
  /**
   * The closest two fixtures on one position may hang, between their hanging points. Checks flag
   * any closer. 0 flags only fixtures that overlap at their real size.
   */
  minFixtureSpacingMm: z.number().min(0).max(5000).default(0),
  /** 50 means 1:50. */
  scale: z.number().min(1).max(1000).default(50),
  /** The layout that's printed. A schematic plan is marked "not to scale". */
  layout: z.enum(LAYOUTS).default("scaled"),
  /** The scale and centre for the schematic layout, if they aren't the scaled layout's. */
  schematic: z
    .object({
      scale: z.number().min(1).max(1000),
      centre: pointSchema,
    })
    .nullable()
    .default(null),
  /** The point of the plan at the centre of the sheet. */
  centre: pointSchema.prefault({ x: 0, y: 0 }),
  /** Whether lengths are shown in metres or in feet and inches. They're stored in millimetres either way. */
  units: z.enum(["metric", "imperial"]).default("metric"),
  titleBlock: z
    .object({
      shown: z.boolean().default(true),
      corner: z
        .enum(["bottom-right", "bottom-left", "top-right", "top-left"])
        .default("bottom-right"),
      /** An image file on the project, such as the organisation's logo. */
      logoFileUuid: z.string().max(64).nullable().default(null),
    })
    .prefault({}),
  /** Whether the printed plan lists each fixture type's symbol. */
  keyShown: z.boolean().default(true),
  /**
   * Whether a fixture is filled with roughly the colour of the gel in its colour field, where
   * that's recognised and it has no fill of its own. Off for a plan printed in black and white.
   */
  colourFill: z.boolean().default(true),
});

/** What the title block says. */
export const planInfoSchema = z.object({
  show: z.string().max(200).default(""),
  /** What the drawing is, such as "Lighting plan" or "Focus plot", for the title block. */
  title: z.string().max(200).default(""),
  venue: z.string().max(200).default(""),
  designer: z.string().max(200).default(""),
  /** Such as "Rev C" or "For rigging". */
  revision: z.string().max(100).default(""),
  date: z.string().max(40).default(""),
  notes: text,
});

export const planDocumentSchema = z.object({
  id,
  name: z.string().min(1).max(200),
  info: planInfoSchema.prefault({}),
  page: pageSchema.prefault({}),
  layers: z.array(layerSchema).min(1).max(100),
  positions: z.array(positionSchema).max(1000).default([]),
  fixtureTypes: z.array(fixtureTypeSchema).max(1000).default([]),
  fixtures: z.array(fixtureSchema).max(10_000).default([]),
  shapes: z.array(shapeSchema).max(20_000).default([]),
  notes: z.array(noteSchema).max(5000).default([]),
  backdrops: z.array(backdropSchema).max(50).default([]),
  /**
   * Further sheets, after the first, which is `page`. Each is another view of the same plan,
   * with its own paper, scale, centre and layout: a detail of front of house, or the schematic
   * layout beside the scaled one.
   */
  sheets: z
    .array(z.object({ id, name: z.string().max(100), page: pageSchema }))
    .max(20)
    .default([]),
});

export type Point = z.infer<typeof pointSchema>;
export type Stroke = z.infer<typeof strokeSchema>;
export type Layer = z.infer<typeof layerSchema>;
export type Position = z.infer<typeof positionSchema>;
export type FixtureField = (typeof FIXTURE_FIELDS)[number];
export type LabelField = (typeof LABEL_FIELDS)[number];
export type LabelSlot = z.infer<typeof labelSlotSchema>;
export type FixtureType = z.infer<typeof fixtureTypeSchema>;
export type Fixture = z.infer<typeof fixtureSchema>;
export type Cell = z.infer<typeof cellSchema>;
export type Shape = z.infer<typeof shapeSchema>;
export type Note = z.infer<typeof noteSchema>;
export type Backdrop = z.infer<typeof backdropSchema>;
export type Page = z.infer<typeof pageSchema>;
export type PlanInfo = z.infer<typeof planInfoSchema>;
export type PlanDocument = z.infer<typeof planDocumentSchema>;
