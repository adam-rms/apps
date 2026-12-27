/**
 * What a .lxxplot file holds, as plain data. Nothing here depends on a drawing
 * engine.
 *
 * Coordinates: every x, y, width and height is in points (1/72 inch) on the
 * printed page, measured from the page's top left corner with y running down
 * the page. (The file itself measures from the bottom left with y running up;
 * the parser turns it over.) `scale.pointsPerMetre` converts to real distances,
 * and `toMetres` gives a point's position relative to the plan's origin.
 *
 * Angles are degrees clockwise as seen on the page.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

/** Red, green, blue and alpha, each from 0 to 1. */
export interface Colour {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Style {
  stroke: boolean;
  strokeColour: Colour;
  strokeWidth: number;
  /** The file's line style number. 0 is a solid line. */
  lineStyle: number;
  fill: boolean;
  fillColour: Colour;
}

export interface Font {
  /** A PostScript font name, such as Helvetica-Bold. */
  name: string;
  size: number;
}

export type TextAlign = "left" | "right" | "centre";

export interface ItemBase {
  style: Style;
  /** Degrees clockwise. For a fixture, 0 means its front points up the page. */
  rotation: number;
  locked: boolean;
}

export interface RectItem extends ItemBase {
  type: "rect";
  bounds: Rect;
}

export interface LineItem extends ItemBase {
  type: "line";
  start: Point;
  end: Point;
}

export interface CurveItem extends ItemBase {
  type: "curve";
  start: Point;
  control1: Point;
  control2: Point;
  end: Point;
}

export type PathSegment =
  | { op: "move"; to: Point }
  | { op: "line"; to: Point }
  | { op: "curve"; control1: Point; control2: Point; to: Point };

export interface PathItem extends ItemBase {
  type: "path";
  segments: PathSegment[];
}

export interface TextItem extends ItemBase {
  type: "text";
  /** The text's box. Lines break at "\n". */
  bounds: Rect;
  text: string;
  align: TextAlign;
  font: Font;
  /** Set when the text is filled in from the plan's details rather than typed. */
  documentField?: "show" | "venue" | "designer" | string;
}

export interface ImageItem extends ItemBase {
  type: "image";
  bounds: Rect;
  opacity: number;
  /** The picture's own size in pixels or points, before it was scaled to `bounds`. */
  naturalSize: { width: number; height: number };
  /** The part of the picture shown, when it's cropped. */
  crop?: Rect;
  /** The raster picture: a file type such as "png", and its base64 data. */
  image?: { type: string; base64: string };
  /** The original PDF the picture was made from, as base64, when the file kept it. */
  pdfBase64?: string;
}

export interface GroupItem extends ItemBase {
  type: "group";
  /** "titleBlock" is the plan's title box; its texts carry `documentField`. */
  role: "group" | "titleBlock";
  items: Item[];
}

/**
 * The key (legend) of fixture types. Only its place on the page is imported:
 * its contents are worked out again from the fixtures on the plan.
 */
export interface KeyItem extends ItemBase {
  type: "key";
  bounds: Rect;
  vertical: boolean;
}

/** A label drawn beside a fixture or position, showing one of its values. */
export interface FieldLabel {
  /** The value it shows, such as "chan" or "pname". See `Plan.fields`. */
  key: string;
  bounds: Rect;
  align: TextAlign;
  font: Font;
  rotation: number;
  style: Style;
}

/** A hanging position: a bar, boom, ladder or rail that fixtures hang on. */
export interface PositionItem extends ItemBase {
  type: "position";
  start: Point;
  end: Point;
  name?: string;
  /** Height above the floor in metres. */
  heightMetres?: number;
  /** The gap between unit marks along the position, in metres. */
  spacingMetres?: number;
  /** Every value the file holds for the position, by key, untouched. */
  data: Record<string, string>;
  labels: FieldLabel[];
}

export interface FixtureItem extends ItemBase {
  type: "fixture";
  /** The fixture's own id, which stays the same between saves. */
  uuid: string;
  /** The `id` of its entry in `Plan.fixtureTypes`. */
  fixtureTypeId: string;
  centre: Point;
  /** Where it is in the room, in metres from the plan's origin. y runs up the page. */
  positionMetres: Point;
  /** The name of the position it hangs on, when the file says. Often it doesn't. */
  positionName?: string;
  unitNumber?: string;
  channel?: string;
  /** DMX address, as typed. */
  address?: string;
  circuit?: string;
  colour?: string;
  gobo?: string;
  purpose?: string;
  /** Every value the file holds for the fixture, by key, untouched. See `Plan.fields`. */
  data: Record<string, string>;
  labels: FieldLabel[];
}

/** Something the parser didn't recognise. It keeps what it could read. */
export interface UnknownItem extends ItemBase {
  type: "unknown";
  className: string;
  bounds?: Rect;
}

export type Item =
  | RectItem
  | LineItem
  | CurveItem
  | PathItem
  | TextItem
  | ImageItem
  | GroupItem
  | KeyItem
  | PositionItem
  | FixtureItem
  | UnknownItem;

export interface Layer {
  name: string;
  visible: boolean;
  selectable: boolean;
  /** Drawn faded, so it sits behind the rest. */
  dimmed: boolean;
  outline: boolean;
  items: Item[];
}

/** One DMX channel of a fixture type's personality. */
export interface DmxChannel {
  /** Offset from the fixture's address, starting at 0. */
  offset: number;
  /** What it controls, such as "intensity" or "mixRd". */
  key: string;
  bytes: number;
  min: number;
  max: number;
  fineOffset?: number;
}

/** A kind of fixture used on the plan, such as a 26 degree profile. */
export interface FixtureType {
  id: string;
  /** The file's category: ers, zers, fres, par, fl, strip, mover, cmymvr, rgb, led7, led7s and so on. */
  kind: string;
  /** The category in words, such as "Fresnel / PC". */
  kindLabel?: string;
  name: string;
  fullName?: string;
  /**
   * What a key drawn by hand on the plan calls it, such as "Strand Cantata Fresnel". Types are
   * often made from another fixture's entry, so this says what it is better than its own names.
   */
  keyName?: string;
  lamp?: string;
  watts?: number;
  /** As typed, such as "10" or "5.3kg". */
  weight?: string;
  /** Colour frame size, as typed, such as "185mm". */
  frameSize?: string;
  inventory?: string;
  note?: string;
  /**
   * The symbol the file draws it with. A number names a stock symbol the file
   * doesn't contain. The symbol's artwork is never imported: choose a symbol
   * from `kind`, `name` and `fullName`.
   */
  symbolId?: string;
  /** How far below its position the fixture hangs by default, in metres (negative is down). */
  defaultDropMetres?: number;
  dmx?: { mode?: string; mixType?: string; channels: DmxChannel[] };
  /** Every simple value the file holds for the type, by key, untouched. */
  data: Record<string, string>;
}

/** What a data key means, such as chan = "Channel". */
export interface FieldDefinition {
  key: string;
  label: string;
  /** Where its label is drawn by default. */
  font?: Font;
  numeric: boolean;
}

export interface Plan {
  /** The file format's own version number, such as "4.200000". */
  fileVersion: string;
  show: string;
  venue: string;
  designer: string;
  page: {
    /** Points. 841 by 1190 is A3 portrait. */
    width: number;
    height: number;
    singlePage: boolean;
  };
  scale: {
    /** The file's name for its units, such as "Scale Meters". */
    unitsLabel: string;
    /** Points on the page for one metre in the room. 56.69 is 1:50. */
    pointsPerMetre: number;
    /** The N in 1:N. */
    ratio: number;
    /** How the scale was found: measured from the file's own values, looked up from the units name, or assumed. */
    source: "measured" | "units" | "assumed";
  };
  /** The plan's zero point on the page, usually the centre line at the setting line. */
  origin: Point;
  /** The height new positions start at, in metres. */
  defaultHeightMetres?: number;
  grid: { show: boolean; snap: boolean };
  fixtureTypes: FixtureType[];
  /** What each fixture data key means. */
  fields: FieldDefinition[];
  /** What each position data key means. */
  positionFields: FieldDefinition[];
  layers: Layer[];
  /** Things the importer couldn't bring across, in plain words. */
  warnings: string[];
}
