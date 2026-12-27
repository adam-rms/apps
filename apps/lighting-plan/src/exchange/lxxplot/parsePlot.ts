import { parseTypedLength, POINTS_PER_METRE_AT_1_TO_1 } from "./lengths";
import type {
  Colour,
  DmxChannel,
  FieldDefinition,
  FieldLabel,
  FixtureItem,
  FixtureType,
  Font,
  Item,
  ItemBase,
  Layer,
  PathSegment,
  Plan,
  Point,
  PositionItem,
  Rect,
  Style,
  TextAlign,
} from "./types";
import {
  child,
  children,
  childText,
  descend,
  parseXml,
  type XmlElement,
} from "./xml";

export interface ParseOptions {
  /**
   * Keep embedded pictures' data. Each can be several megabytes, so turn it off
   * to read only the plan's structure. Defaults to true.
   */
  includeImageData?: boolean;
}

export class PlotFormatError extends Error {}

/** Points per metre for the unit names whose scale is known. */
const KNOWN_UNITS: Record<string, number> = {
  "Scale Meters": POINTS_PER_METRE_AT_1_TO_1 / 50,
};

const BLACK: Colour = { r: 0, g: 0, b: 0, a: 1 };
const WHITE: Colour = { r: 1, g: 1, b: 1, a: 1 };

function number(text: string | undefined, fallback = 0): number {
  if (text === undefined || text.trim() === "") return fallback;
  const value = Number(text);
  return Number.isFinite(value) ? value : fallback;
}

function flag(text: string | undefined, fallback = false): boolean {
  if (text === undefined) return fallback;
  return text.trim() === "y";
}

function blankToUndefined(text: string | undefined): string | undefined {
  const value = text?.trim();
  return value ? value : undefined;
}

function colour(text: string | undefined, fallback: Colour): Colour {
  const parts = (text ?? "").split(",").map((part) => Number(part.trim()));
  if (parts.length < 3 || parts.some((part) => !Number.isFinite(part)))
    return fallback;
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
}

function align(text: string | undefined): TextAlign {
  if (text === "1") return "right";
  if (text === "2") return "centre";
  return "left";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function infoValues(shape: XmlElement): Record<string, string> {
  const data: Record<string, string> = {};
  for (const info of children(shape, "info")) {
    const key = info.attributes.k;
    if (key !== undefined) data[key] = info.attributes.v ?? "";
  }
  return data;
}

function fieldDefinitions(fields: XmlElement | undefined): FieldDefinition[] {
  return children(child(fields, "fields"), "pfield").map((field) => {
    const fontName = childText(field, "font_name");
    return {
      key: field.attributes.key ?? "",
      label: field.attributes.hkey ?? field.attributes.key ?? "",
      numeric: field.attributes.numeric === "y",
      ...(fontName
        ? {
            font: {
              name: fontName,
              size: number(childText(field, "font_size"), 10),
            },
          }
        : {}),
    };
  });
}

/** The shapes of every layer, without going into fixture types' own artwork. */
function layerShapes(root: XmlElement): XmlElement[] {
  return children(child(root, "layers"), "layer").flatMap((layer) =>
    children(layer, "shape"),
  );
}

/**
 * Finds the scale from the file's own numbers. A fixture type gives its default
 * drop as typed ("-40cm") and each fixture holds the same drop in points, so
 * the two together give points per metre.
 */
function measureScale(root: XmlElement): number | undefined {
  const typedDrop = new Map<string, number>();
  for (const entry of children(child(root, "key"), "kentry")) {
    const metres = parseTypedLength(childText(entry, "d_adj_z"));
    const id = childText(entry, "id");
    if (id && metres) typedDrop.set(id, metres);
  }
  const ratios: number[] = [];
  for (const shape of layerShapes(root)) {
    if (childText(shape, "class") !== "LXLight") continue;
    const metres = typedDrop.get(childText(shape, "kid") ?? "");
    const points = Number(infoValues(shape).adj_z);
    if (metres && Number.isFinite(points) && points !== 0)
      ratios.push(points / metres);
  }
  if (ratios.length === 0) return undefined;
  const result = median(ratios);
  return result > 0 ? result : undefined;
}

export function parsePlot(source: string, options: ParseOptions = {}): Plan {
  const includeImageData = options.includeImageData ?? true;
  const root = parseXml(source);
  if (root.tag !== "lxplot") {
    throw new PlotFormatError("This isn't a .lxxplot file.");
  }

  const warnings = new Set<string>();
  const pageWidth = number(childText(root, "docwidth"), 841);
  const pageHeight = number(childText(root, "docheight"), 1190);

  // The file measures from the bottom left with y up. Everything below turns it over.
  const point = (x: string | undefined, y: string | undefined): Point => ({
    x: number(x),
    y: pageHeight - number(y),
  });
  const rect = (shape: XmlElement, prefix = "brect"): Rect => {
    const height = number(childText(shape, `${prefix}h`));
    return {
      x: number(childText(shape, `${prefix}x`)),
      y: pageHeight - number(childText(shape, `${prefix}y`)) - height,
      width: number(childText(shape, `${prefix}w`)),
      height,
    };
  };

  // Scale.
  const unitsLabel = childText(root, "units")?.trim() ?? "";
  const measured = measureScale(root);
  let pointsPerMetre: number;
  let scaleSource: Plan["scale"]["source"];
  if (measured) {
    pointsPerMetre = measured;
    scaleSource = "measured";
  } else if (KNOWN_UNITS[unitsLabel]) {
    pointsPerMetre = KNOWN_UNITS[unitsLabel];
    scaleSource = "units";
  } else {
    pointsPerMetre = POINTS_PER_METRE_AT_1_TO_1 / 50;
    scaleSource = "assumed";
    warnings.add(
      `Couldn't work out the plan's scale from its units ("${unitsLabel}"), so 1:50 was assumed. Check a known distance.`,
    );
  }
  // Snap to a whole ratio when the measurement is within half a percent of one.
  const exactRatio = POINTS_PER_METRE_AT_1_TO_1 / pointsPerMetre;
  const ratio =
    Math.abs(exactRatio - Math.round(exactRatio)) < exactRatio * 0.005
      ? Math.round(exactRatio)
      : exactRatio;
  pointsPerMetre = POINTS_PER_METRE_AT_1_TO_1 / ratio;
  const metres = (points: string | undefined): number | undefined => {
    const value = Number(points);
    return points !== undefined &&
      points.trim() !== "" &&
      Number.isFinite(value)
      ? value / pointsPerMetre
      : undefined;
  };

  const originX = number(childText(root, "originx"));
  const originY = number(childText(root, "originy"));

  // Fixture types.
  const database = descend(root, ["key", "lxdb", "lxdatabase"]);
  const kindLabels = new Map<string, string>();
  for (const kind of children(
    descend(database, ["kinds", "fields"]),
    "pfield",
  )) {
    if (kind.attributes.key)
      kindLabels.set(kind.attributes.key, kind.attributes.hkey ?? "");
  }
  const bareNumbersAreMetres = /met(er|re)/i.test(unitsLabel);

  const fixtureTypes: FixtureType[] = children(
    child(root, "key"),
    "kentry",
  ).map((entry) => {
    const data: Record<string, string> = {};
    for (const value of entry.children) {
      if (value.children.length === 0 && value.text.trim() !== "")
        data[value.tag] = value.text.trim();
    }
    const kind = data.kind ?? "";
    const typedDrop = data.d_adj_z;
    let defaultDropMetres = parseTypedLength(typedDrop);
    if (
      defaultDropMetres === undefined &&
      typedDrop &&
      bareNumbersAreMetres &&
      Number.isFinite(Number(typedDrop))
    ) {
      defaultDropMetres = Number(typedDrop);
    }
    const watts = Number(data.watts);

    const channels: DmxChannel[] = children(
      descend(entry, ["device", "dchans"]),
      "devicechan",
    ).map((channel) => {
      const fine = childText(channel, "fine");
      return {
        offset: number(childText(channel, "os")),
        key: childText(channel, "key")?.trim() ?? "",
        bytes: number(childText(channel, "bytes"), 1),
        min: number(childText(channel, "min")),
        max: number(childText(channel, "max"), 100),
        ...(fine !== undefined && fine.trim() !== ""
          ? { fineOffset: number(fine) }
          : {}),
      };
    });

    const type: FixtureType = {
      id: data.id ?? "",
      kind,
      name: data.name ?? data.fname ?? data.id ?? "",
      data,
    };
    const kindLabel = kindLabels.get(kind);
    if (kindLabel) type.kindLabel = kindLabel;
    if (data.fname) type.fullName = data.fname;
    if (data.lamp) type.lamp = data.lamp;
    if (data.watts && Number.isFinite(watts)) type.watts = watts;
    if (data.wt) type.weight = data.wt;
    if (data.frame) type.frameSize = data.frame;
    if (data.have) type.inventory = data.have;
    if (data.note) type.note = data.note;
    if (data.sid) type.symbolId = data.sid;
    if (defaultDropMetres !== undefined)
      type.defaultDropMetres = defaultDropMetres;
    if (channels.length > 0) {
      type.dmx = { channels };
      if (data.dmode) type.dmx.mode = data.dmode;
      if (data.mixtype) type.dmx.mixType = data.mixtype;
    }
    return type;
  });
  const knownTypeIds = new Set(fixtureTypes.map((type) => type.id));

  // Shapes.
  const style = (shape: XmlElement): Style => ({
    stroke: flag(childText(shape, "drawSt"), true),
    strokeColour: colour(childText(shape, "stColor"), BLACK),
    strokeWidth: number(childText(shape, "stWidth"), 1),
    lineStyle: number(childText(shape, "lnStyle")),
    fill: flag(childText(shape, "drawFl")),
    fillColour: colour(childText(shape, "flColor"), WHITE),
  });
  const base = (shape: XmlElement): ItemBase => ({
    style: style(shape),
    rotation: number(childText(shape, "rotate")),
    locked: flag(childText(shape, "lock")),
  });
  const font = (shape: XmlElement): Font => ({
    name: childText(shape, "font_name")?.trim() || "Helvetica",
    size: number(childText(shape, "font_size"), 10),
  });
  const labels = (shape: XmlElement): FieldLabel[] =>
    children(child(shape, "fields"), "shape").map((field) => ({
      key: childText(field, "key")?.trim() ?? "",
      bounds: rect(field),
      align: align(childText(field, "align")),
      font: font(field),
      rotation: number(childText(field, "rotate")),
      style: style(field),
    }));

  const pathSegments = (shape: XmlElement): PathSegment[] => {
    const segments: PathSegment[] = [];
    for (const element of children(child(shape, "path"), "e")) {
      const to = point(childText(element, "x"), childText(element, "y"));
      const op = childText(element, "t")?.trim();
      if (op === "mv") segments.push({ op: "move", to });
      else if (op === "ln") segments.push({ op: "line", to });
      else if (op === "cr") {
        segments.push({
          op: "curve",
          control1: point(childText(element, "cx"), childText(element, "cy")),
          control2: point(childText(element, "dx"), childText(element, "dy")),
          to,
        });
      } else
        warnings.add(
          `A drawn path has a segment of a kind that isn't understood ("${op}"), so it was left out.`,
        );
    }
    return segments;
  };

  const union = (rects: Rect[]): Rect => {
    if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    const left = Math.min(...rects.map((r) => r.x));
    const top = Math.min(...rects.map((r) => r.y));
    const right = Math.max(...rects.map((r) => r.x + r.width));
    const bottom = Math.max(...rects.map((r) => r.y + r.height));
    return { x: left, y: top, width: right - left, height: bottom - top };
  };

  const item = (shape: XmlElement): Item => {
    const className = childText(shape, "class")?.trim() ?? "";
    switch (className) {
      case "LXShape":
        return { type: "rect", ...base(shape), bounds: rect(shape) };

      case "LXLineShape":
        return {
          type: "line",
          ...base(shape),
          start: point(childText(shape, "startx"), childText(shape, "starty")),
          end: point(childText(shape, "endx"), childText(shape, "endy")),
        };

      case "LXCurveShape":
        return {
          type: "curve",
          ...base(shape),
          start: point(childText(shape, "startx"), childText(shape, "starty")),
          control1: point(childText(shape, "conex"), childText(shape, "coney")),
          control2: point(childText(shape, "ctwox"), childText(shape, "ctwoy")),
          end: point(childText(shape, "endx"), childText(shape, "endy")),
        };

      case "LXPathShape":
        return { type: "path", ...base(shape), segments: pathSegments(shape) };

      case "LXTextfield":
      case "LXDocumentInfoTextField": {
        const fieldKey = childText(shape, "field_key")?.trim();
        return {
          type: "text",
          ...base(shape),
          bounds: rect(shape),
          text: childText(shape, "text") ?? "",
          align: align(childText(shape, "align")),
          font: font(shape),
          ...(fieldKey
            ? {
                documentField: fieldKey
                  .replace(/^docinfo_/, "")
                  .replace(/^ld$/, "designer"),
              }
            : {}),
        };
      }

      case "LXImage": {
        // The crop is in the picture's own coordinates, so it isn't turned over.
        const crop: Rect = {
          x: number(childText(shape, "srect_x")),
          y: number(childText(shape, "srect_y")),
          width: number(childText(shape, "srect_w")),
          height: number(childText(shape, "srect_h")),
        };
        const type = childText(shape, "img_data_type")?.trim() || "png";
        const data = childText(shape, "img_data")?.replace(/\s+/g, "");
        const pdf = childText(shape, "pdf")?.replace(/\s+/g, "");
        return {
          type: "image",
          ...base(shape),
          bounds: rect(shape),
          opacity: number(childText(shape, "img_alpha"), 1),
          naturalSize: {
            width: number(childText(shape, "img_size_w")),
            height: number(childText(shape, "img_size_h")),
          },
          ...(crop.width > 0 && crop.height > 0 ? { crop } : {}),
          ...(includeImageData && data
            ? { image: { type, base64: data } }
            : {}),
          ...(includeImageData && pdf ? { pdfBase64: pdf } : {}),
        };
      }

      case "LXGroup":
      case "LXTitleBlock":
        return {
          type: "group",
          ...base(shape),
          role: className === "LXTitleBlock" ? "titleBlock" : "group",
          items: children(child(shape, "shapes"), "shape").map(item),
        };

      case "LXKeyBlock": {
        // Only the key's frame is kept. Its entries are drawn again from the plan's fixtures.
        const parts = children(child(shape, "shapes"), "shape");
        const boxes = [
          childText(shape, "examplebox_index"),
          childText(shape, "entriesbox_index"),
        ]
          .map((index) => parts[number(index, -1)])
          .filter(
            (part): part is XmlElement =>
              part !== undefined && childText(part, "class") === "LXShape",
          );
        const frames =
          boxes.length > 0
            ? boxes
            : parts.filter((part) => childText(part, "class") === "LXShape");
        return {
          type: "key",
          ...base(shape),
          style: frames[0] ? style(frames[0]) : style(shape),
          bounds: union(frames.map((part) => rect(part))),
          vertical: flag(childText(shape, "vertical")),
        };
      }

      case "LXPosition": {
        const data = infoValues(shape);
        const position: PositionItem = {
          type: "position",
          ...base(shape),
          start: point(childText(shape, "startx"), childText(shape, "starty")),
          end: point(childText(shape, "endx"), childText(shape, "endy")),
          data,
          labels: labels(shape),
        };
        if (data.pname) position.name = data.pname;
        const height = metres(data.ht);
        if (height !== undefined) position.heightMetres = height;
        const spacing = metres(data.space);
        if (spacing !== undefined) position.spacingMetres = spacing;
        return position;
      }

      case "LXLight": {
        const data = infoValues(shape);
        const centreX = number(
          childText(shape, "centerx") ?? childText(shape, "brectx"),
        );
        const centreY = number(
          childText(shape, "centery") ?? childText(shape, "brecty"),
        );
        const fixtureTypeId = childText(shape, "kid")?.trim() ?? "";
        if (!knownTypeIds.has(fixtureTypeId)) {
          warnings.add(
            `A fixture uses a type ("${fixtureTypeId}") that the file doesn't describe.`,
          );
        }
        const fixture: FixtureItem = {
          type: "fixture",
          ...base(shape),
          uuid: childText(shape, "uuid")?.trim() ?? "",
          fixtureTypeId,
          centre: { x: centreX, y: pageHeight - centreY },
          positionMetres: {
            x: (centreX - originX) / pointsPerMetre,
            y: (centreY - originY) / pointsPerMetre,
          },
          data,
          labels: labels(shape),
        };
        const named: [keyof FixtureItem, string][] = [
          ["positionName", "hang"],
          ["unitNumber", "num"],
          ["channel", "chan"],
          ["address", "dim"],
          ["circuit", "cir"],
          ["colour", "color"],
          ["gobo", "gobo"],
          ["purpose", "use"],
        ];
        for (const [property, key] of named) {
          const value = blankToUndefined(data[key]);
          if (value !== undefined)
            (fixture as unknown as Record<string, unknown>)[property] = value;
        }
        return fixture;
      }

      default: {
        warnings.add(
          `The plan has a drawing of a kind that isn't understood ("${className}"), so it was left out.`,
        );
        const hasBounds = child(shape, "brectw") !== undefined;
        return {
          type: "unknown",
          ...base(shape),
          className,
          ...(hasBounds ? { bounds: rect(shape) } : {}),
        };
      }
    }
  };

  const layers: Layer[] = children(child(root, "layers"), "layer").map(
    (layer) => ({
      name: childText(layer, "name") ?? "",
      visible: flag(childText(layer, "show"), true),
      selectable: flag(childText(layer, "selectable"), true),
      dimmed: flag(childText(layer, "dim")),
      outline: flag(childText(layer, "outline_layer")),
      items: children(layer, "shape").map(item),
    }),
  );

  const defaultHeight = metres(childText(root, "default_height"));

  return {
    fileVersion: childText(root, "filevers")?.trim() ?? "",
    show: childText(root, "show") ?? "",
    venue: childText(root, "venue") ?? "",
    designer: childText(root, "ld") ?? "",
    page: {
      width: pageWidth,
      height: pageHeight,
      singlePage: flag(childText(root, "singlepage")),
    },
    scale: { unitsLabel, pointsPerMetre, ratio, source: scaleSource },
    origin: { x: originX, y: pageHeight - originY },
    ...(defaultHeight !== undefined
      ? { defaultHeightMetres: defaultHeight }
      : {}),
    grid: {
      show: flag(childText(root, "show_grid")),
      snap: flag(childText(root, "snap2grid")),
    },
    fixtureTypes,
    fields: fieldDefinitions(child(database, "lt_info_fields")),
    positionFields: fieldDefinitions(child(database, "pos_info_fields")),
    layers,
    warnings: [...warnings],
  };
}

/** A page point's place in the room, in metres from the plan's origin, with y running up the page. */
export function toMetres(plan: Plan, pagePoint: Point): Point {
  return {
    x: (pagePoint.x - plan.origin.x) / plan.scale.pointsPerMetre,
    y: (plan.origin.y - pagePoint.y) / plan.scale.pointsPerMetre,
  };
}

/** Every item on the plan with its layer, going into groups. */
export function* allItems(plan: Plan): Generator<{ layer: Layer; item: Item }> {
  function* walk(
    layer: Layer,
    items: Item[],
  ): Generator<{ layer: Layer; item: Item }> {
    for (const item of items) {
      yield { layer, item };
      if (item.type === "group") yield* walk(layer, item.items);
    }
  }
  for (const layer of plan.layers) yield* walk(layer, layer.items);
}
