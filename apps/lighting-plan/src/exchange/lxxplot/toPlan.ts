// Turns a parsed .lxxplot file into a plan document.
//
// The file measures in points on the page; a plan document measures in millimetres in the room.
// Fixture symbols and the key's contents are never taken from the file: each fixture type gets a
// symbol from `chooseSymbol`, and the editor draws its own key and title block.
import {
  planDocumentSchema,
  uid,
  type Backdrop,
  type Fixture,
  type FixtureField,
  type FixtureType,
  type LabelSlot,
  type Note,
  type PlanDocument,
  type Point,
  type Position,
  type Shape,
  type Stroke,
} from "../../model";
import type * as Parsed from "./types";

const MM_PER_POINT = 25.4 / 72;

/** The symbol a fixture type is drawn with: a plan document's `fixtureTypes[].symbol`. */
export type ImportedSymbol = Pick<FixtureType["symbol"], "key" | "path"> & {
  detailPath?: string;
  /** The fixture's maker, where the symbol is of that very fixture. */
  manufacturer?: string;
};

export interface ToPlanOptions {
  /** The plan's name. Defaults to the show's name. */
  name?: string;
  /**
   * Chooses this editor's symbol for a fixture type, from its kind (such as "fres" or "par") and
   * names. `importLxxplot` gives the one that
   * searches the symbol library. Without it, every type gets one plain outline.
   */
  chooseSymbol?: (type: Parsed.FixtureType) => ImportedSymbol | undefined;
  /** How far from a position a fixture can be and still hang on it. Defaults to 600 mm. */
  attachWithinMm?: number;
}

/** A picture from the file. Save `base64` as a file on the record, then add `backdrop` with its UUID. */
export interface PendingBackdrop {
  /** A file type, such as "png". */
  type: string;
  base64: string;
  backdrop: Omit<Backdrop, "file">;
}

export interface ToPlanResult {
  plan: PlanDocument;
  pendingBackdrops: PendingBackdrop[];
  /** What couldn't be brought across, in plain words. */
  warnings: string[];
}

/** A plain box with a line across its front, for a type no symbol was chosen for. */
const PLAIN_SYMBOL: ImportedSymbol = {
  key: null,
  path: "M -150 -200 H 150 V 200 H -150 Z",
  detailPath: "M -150 150 H 150",
};

/** The file's data keys that are a plan document's own fixture fields. */
const FIELD_OF_KEY: Record<string, FixtureField> = {
  num: "unit",
  chan: "channel",
  dim: "dimmer",
  cir: "circuit",
  color: "colour",
  color2: "frost",
  gobo: "gobo",
  use: "purpose",
  note: "notes",
};

/** The file's data keys kept as custom columns, under the file's own label for each. */
const CUSTOM_KEYS = [
  "grp",
  "mk",
  "chpt",
  "user1",
  "user2",
  "user3",
  "userF1",
  "userF2",
  "userF3",
];

const FIELD_LENGTHS: Record<FixtureField, number> = {
  unit: 20,
  channel: 20,
  dimmer: 20,
  address: 20,
  circuit: 20,
  colour: 100,
  frost: 100,
  gobo: 100,
  purpose: 200,
  notes: 2000,
};

function cssColour(colour: Parsed.Colour): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value * 255)));
  const [r, g, b] = [channel(colour.r), channel(colour.g), channel(colour.b)];
  if (colour.a < 1)
    return `rgba(${r},${g},${b},${Number(colour.a.toFixed(3))})`;
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function stroke(style: Parsed.Style): Stroke {
  return {
    colour: cssColour(style.strokeColour),
    widthPaperMm: style.stroke
      ? Math.min(10, round(style.strokeWidth * MM_PER_POINT, 3))
      : 0,
    dashPaperMm: [],
  };
}

function round(value: number, places = 1): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** The file turns clockwise and a plan document anticlockwise. */
function rotation(clockwise: number): number {
  return ((-clockwise % 360) + 360) % 360;
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const along =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point.x - start.x) * dx + (point.y - start.y) * dy) /
              lengthSquared,
          ),
        );
  return Math.hypot(
    point.x - (start.x + along * dx),
    point.y - (start.y + along * dy),
  );
}

function weightKg(typed: string | undefined): number | null {
  const match = /^(\d*\.?\d+)\s*(kg|lbs?)$/i.exec(typed?.trim() ?? "");
  if (!match) return null;
  const value = Number(match[1]);
  return round(match[2].toLowerCase() === "kg" ? value : value * 0.45359237, 2);
}

function angle(typed: string | undefined): number | null {
  const value = Number(typed);
  return typed && Number.isFinite(value) && value >= 0 && value <= 360
    ? value
    : null;
}

function positionKind(name: string): Position["kind"] {
  if (/ladder/i.test(name)) return "ladder";
  if (/boom/i.test(name)) return "boom";
  if (/truss/i.test(name)) return "truss";
  return "bar";
}

export function toPlan(
  parsed: Parsed.Plan,
  options: ToPlanOptions = {},
): ToPlanResult {
  const warnings = new Set(parsed.warnings);
  const attachWithinMm = options.attachWithinMm ?? 600;
  const mmPerPoint = 1000 / parsed.scale.pointsPerMetre;

  // A page point, as a place in the room: millimetres from the plan's origin, y upstage.
  const place = (point: Parsed.Point): Point => ({
    x: round((point.x - parsed.origin.x) * mmPerPoint),
    y: round((parsed.origin.y - point.y) * mmPerPoint),
  });
  const centreOf = (bounds: Parsed.Rect): Parsed.Point => ({
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  });
  const pathPoint = (point: Parsed.Point) => {
    const { x, y } = place(point);
    return `${x} ${y}`;
  };

  const layers = parsed.layers.map((layer) => ({
    id: uid(),
    name: layer.name.slice(0, 100),
    visible: layer.visible,
    locked: !layer.selectable,
    printed: layer.visible,
    greyed: layer.dimmed,
  }));

  // Fixture types.
  const fixtureTypes: FixtureType[] = parsed.fixtureTypes.map((type) => {
    const footprint = Math.max(
      0,
      ...(type.dmx?.channels ?? []).map((channel) =>
        Math.max(
          channel.offset + channel.bytes,
          (channel.fineOffset ?? -1) + 1,
        ),
      ),
    );
    const symbol = options.chooseSymbol?.(type) ?? PLAIN_SYMBOL;
    return {
      id: type.id.slice(0, 64),
      name: (type.fullName || type.name).slice(0, 200),
      shortName: type.name.slice(0, 40),
      manufacturer: (symbol.manufacturer ?? "").slice(0, 200),
      wattage: type.watts !== undefined && type.watts >= 0 ? type.watts : null,
      weightKg: weightKg(type.weight),
      lamp: (type.lamp ?? "").slice(0, 100),
      frameSize: (type.frameSize ?? "").slice(0, 40),
      // The file calls the wider angle "beam" and the narrower one "abm".
      beamAngle: angle(type.data.abm),
      fieldAngle: angle(type.data.beam),
      modes:
        footprint >= 1 && footprint <= 512
          ? [
              {
                name: (type.dmx?.mode || "Standard").slice(0, 100),
                addresses: footprint,
              },
            ]
          : [],
      symbol: {
        key: symbol.key,
        path: symbol.path,
        detailPath: symbol.detailPath ?? "",
      },
      labels: [],
      cells: 1,
      assetTypeUuid: null,
    };
  });
  const typeById = new Map(fixtureTypes.map((type) => [type.id, type]));
  const customLabel = new Map(
    parsed.fields.map((field) => [field.key, field.label]),
  );

  const positions: Position[] = [];
  const fixtures: Fixture[] = [];
  const shapes: Shape[] = [];
  const notes: Note[] = [];
  const pendingBackdrops: PendingBackdrop[] = [];
  const usedIds = new Set<string>();
  let keyShown = false;
  let titleBlock: PlanDocument["page"]["titleBlock"] = {
    shown: false,
    corner: "bottom-right",
    logoFileUuid: null,
  };

  const drawn = (
    style: Parsed.Style,
    layerId: string,
    groupId: string | null,
  ) => ({
    id: uid(),
    layerId,
    groupId,
    shownIn: "both" as const,
    stroke: stroke(style),
    fill: style.fill ? cssColour(style.fillColour) : null,
    opacity: 1,
  });

  const shownFields = new Map<Fixture, Set<FixtureField>>();

  const addFixture = (
    item: Parsed.FixtureItem,
    layerId: string,
    groupId: string | null,
  ) => {
    let type = typeById.get(item.fixtureTypeId.slice(0, 64));
    if (!type) {
      type = {
        id: (item.fixtureTypeId || uid()).slice(0, 64),
        name: "Unknown fixture",
        shortName: "",
        manufacturer: "",
        wattage: null,
        weightKg: null,
        lamp: "",
        frameSize: "",
        beamAngle: null,
        fieldAngle: null,
        modes: [],
        symbol: {
          key: PLAIN_SYMBOL.key,
          path: PLAIN_SYMBOL.path,
          detailPath: PLAIN_SYMBOL.detailPath ?? "",
        },
        labels: [],
        cells: 1,
        assetTypeUuid: null,
      };
      fixtureTypes.push(type);
      typeById.set(type.id, type);
    }

    const at = place(item.centre);
    const turn = rotation(item.rotation);
    const id =
      item.uuid && item.uuid.length <= 64 && !usedIds.has(item.uuid)
        ? item.uuid
        : uid();
    usedIds.add(id);

    const fixture: Fixture = {
      id,
      layerId,
      groupId,
      typeId: type.id,
      positionId: null,
      at,
      z: null,
      rotation: turn,
      schematic: null,
      focus: null,
      inUse: true,
      venueOwned: false,
      // White is the file's own default, so only another colour is colour-coding.
      fill:
        item.style.fill && cssColour(item.style.fillColour) !== "#ffffff"
          ? cssColour(item.style.fillColour)
          : null,
      hiddenLabels: [],
      labelOffsets: {},
      otherCells: [],
      unit: "",
      channel: "",
      dimmer: "",
      universe: null,
      address: null,
      mode: type.modes[0]?.name ?? "",
      circuit: "",
      colour: "",
      frost: "",
      gobo: "",
      purpose: "",
      focusNote: "",
      accessories: [],
      notes: "",
      custom: {},
      assetUuid: null,
    };

    for (const [key, field] of Object.entries(FIELD_OF_KEY)) {
      const value = item.data[key]?.trim();
      if (!value || field === "address") continue;
      fixture[field] = value.slice(0, FIELD_LENGTHS[field]);
    }
    // "101" or "2/101" is an address. Anything else stays as the dimmer's text only.
    const address = /^(?:(\d{1,5})\s*[/.]\s*)?(\d{1,3})$/.exec(
      item.data.dim?.trim() ?? "",
    );
    if (address && Number(address[2]) >= 1 && Number(address[2]) <= 512) {
      fixture.address = Number(address[2]);
      const universe = Number(address[1]);
      if (address[1] && universe >= 1 && universe <= 32_768)
        fixture.universe = universe;
    }
    for (const key of CUSTOM_KEYS) {
      const value = item.data[key]?.trim();
      if (value)
        fixture.custom[(customLabel.get(key) ?? key).slice(0, 100)] =
          value.slice(0, 500);
    }

    // Focused somewhere other than the origin, which is where an unfocused fixture points.
    const focusX = Number(item.data.foc_x);
    const focusY = Number(item.data.foc_y);
    if (
      item.data.foc_x &&
      item.data.foc_y &&
      Number.isFinite(focusX) &&
      Number.isFinite(focusY)
    ) {
      const focus = {
        x: round((focusX - parsed.origin.x) * mmPerPoint),
        y: round(
          (focusY - (parsed.page.height - parsed.origin.y)) * mmPerPoint,
        ),
      };
      if (focus.x !== 0 || focus.y !== 0) fixture.focus = focus;
    }

    // Labels: where each sits from the fixture, in the symbol's own frame (x right, y front).
    const radians = (turn * Math.PI) / 180;
    const front = { x: -Math.sin(radians), y: Math.cos(radians) };
    const right = { x: Math.cos(radians), y: Math.sin(radians) };
    const shown = new Set<FixtureField>();
    shownFields.set(fixture, shown);
    for (const label of item.labels) {
      const field = FIELD_OF_KEY[label.key];
      if (!field) continue;
      shown.add(field);
      const centre = place(centreOf(label.bounds));
      const dx = centre.x - at.x;
      const dy = centre.y - at.y;
      const offset = {
        x: round(dx * right.x + dy * right.y),
        y: round(dx * front.x + dy * front.y),
      };
      const slot = type.labels.find((candidate) => candidate.field === field);
      if (!slot) {
        const added: LabelSlot = {
          field,
          offset,
          frame: "none",
          sizePaperMm: Math.max(
            0.5,
            Math.min(50, round(label.font.size * MM_PER_POINT, 2)),
          ),
          bold: /bold/i.test(label.font.name),
        };
        if (type.labels.length < 20) type.labels.push(added);
      } else if (
        Math.hypot(slot.offset.x - offset.x, slot.offset.y - offset.y) >
        0.5 * parsed.scale.ratio
      ) {
        // More than half a millimetre on paper from where the type puts it.
        fixture.labelOffsets[field] = offset;
      }
    }

    fixtures.push(fixture);
    return fixture;
  };

  const drops = new Map<Fixture, number>();
  const hangs = new Map<Fixture, string>();

  const add = (item: Parsed.Item, layerId: string, groupId: string | null) => {
    switch (item.type) {
      case "rect": {
        shapes.push({
          ...drawn(item.style, layerId, groupId),
          kind: "rectangle",
          at: place(centreOf(item.bounds)),
          widthMm: round(item.bounds.width * mmPerPoint),
          heightMm: round(item.bounds.height * mmPerPoint),
          rotation: rotation(item.rotation),
        });
        break;
      }
      case "line":
        shapes.push({
          ...drawn(item.style, layerId, groupId),
          fill: null,
          kind: "polyline",
          points: [place(item.start), place(item.end)],
          closed: false,
          arrows: "none",
        });
        break;
      case "curve":
        shapes.push({
          ...drawn(item.style, layerId, groupId),
          fill: null,
          kind: "path",
          d: `M ${pathPoint(item.start)} C ${pathPoint(item.control1)} ${pathPoint(item.control2)} ${pathPoint(item.end)}`,
        });
        break;
      case "path": {
        const d = item.segments
          .map((segment) =>
            segment.op === "move"
              ? `M ${pathPoint(segment.to)}`
              : segment.op === "line"
                ? `L ${pathPoint(segment.to)}`
                : `C ${pathPoint(segment.control1)} ${pathPoint(segment.control2)} ${pathPoint(segment.to)}`,
          )
          .join(" ");
        if (d && d.length <= 200_000)
          shapes.push({
            ...drawn(item.style, layerId, groupId),
            kind: "path",
            d,
          });
        break;
      }
      case "text": {
        if (!item.text.trim()) break;
        // The note's point is on the side its text is aligned to, halfway down its box.
        const anchorX =
          item.align === "left"
            ? item.bounds.x
            : item.align === "right"
              ? item.bounds.x + item.bounds.width
              : item.bounds.x + item.bounds.width / 2;
        notes.push({
          id: uid(),
          layerId,
          groupId,
          shownIn: "both",
          at: place({ x: anchorX, y: item.bounds.y + item.bounds.height / 2 }),
          text: item.text.slice(0, 2000),
          sizePaperMm: Math.max(
            0.5,
            Math.min(200, round(item.font.size * MM_PER_POINT, 2)),
          ),
          bold: /bold/i.test(item.font.name),
          italic: /italic|oblique/i.test(item.font.name),
          rotation: rotation(item.rotation),
          align: item.align,
          colour: cssColour(item.style.strokeColour),
        });
        break;
      }
      case "image": {
        if (!item.image || item.bounds.width <= 0 || item.bounds.height <= 0)
          break;
        pendingBackdrops.push({
          type: item.image.type,
          base64: item.image.base64,
          backdrop: {
            id: uid(),
            layerId,
            groupId,
            shownIn: "both",
            at: place(centreOf(item.bounds)),
            widthMm: round(item.bounds.width * mmPerPoint),
            heightMm: round(item.bounds.height * mmPerPoint),
            rotation: rotation(item.rotation),
            opacity: Math.max(0, Math.min(1, item.opacity)),
          },
        });
        break;
      }
      case "group": {
        if (item.role === "titleBlock") {
          // The editor draws its own title block. Only which corner it's in comes across.
          const boxes = item.items.flatMap((part) =>
            "bounds" in part && part.bounds ? [part.bounds] : [],
          );
          const x = boxes.length
            ? boxes.reduce((sum, box) => sum + box.x + box.width / 2, 0) /
              boxes.length
            : 0;
          const y = boxes.length
            ? boxes.reduce((sum, box) => sum + box.y + box.height / 2, 0) /
              boxes.length
            : 0;
          const vertical = y > parsed.page.height / 2 ? "bottom" : "top";
          const horizontal = x > parsed.page.width / 2 ? "right" : "left";
          titleBlock = {
            shown: true,
            corner: `${vertical}-${horizontal}`,
            logoFileUuid: null,
          };
          break;
        }
        const id = uid();
        for (const part of item.items) add(part, layerId, groupId ?? id);
        break;
      }
      case "key":
        keyShown = true;
        break;
      case "position": {
        const start = place(item.start);
        const end = place(item.end);
        const name = (item.name ?? "").slice(0, 100);
        const label = item.labels.find(
          (candidate) => candidate.key === "pname",
        );
        let nameShown: Position["nameShown"] = "none";
        if (name && label) {
          const at = place(centreOf(label.bounds));
          nameShown =
            Math.hypot(at.x - start.x, at.y - start.y) <=
            Math.hypot(at.x - end.x, at.y - end.y)
              ? "start"
              : "end";
        }
        positions.push({
          id: uid(),
          layerId,
          groupId,
          name,
          kind: positionKind(name),
          path: [start, end],
          schematic: null,
          z:
            item.heightMetres !== undefined
              ? round(item.heightMetres * 1000)
              : null,
          widthMm: 48,
          stroke: stroke(item.style),
          nameShown,
          numberedFrom: "start",
          rulerEveryMm: null,
          nameOffset: null,
          nameSizePaperMm: 3,
          nameBold: true,
          nameItalic: false,
          heightShown: true,
          safeWorkingLoadKg: null,
          notes: "",
        });
        break;
      }
      case "fixture": {
        const fixture = addFixture(item, layerId, groupId);
        const drop = Number(item.data.adj_z);
        if (item.data.adj_z && Number.isFinite(drop) && drop !== 0)
          drops.set(fixture, drop * mmPerPoint);
        if (item.positionName) hangs.set(fixture, item.positionName);
        break;
      }
      case "unknown":
        break;
    }
  };

  parsed.layers.forEach((layer, index) => {
    for (const item of layer.items) add(item, layers[index].id, null);
  });

  // Hang each fixture on the nearest position within reach. Where the file names its position
  // and one of that name is within reach, that one wins.
  for (const fixture of fixtures) {
    let nearest:
      { position: Position; distance: number; named: boolean } | undefined;
    for (const position of positions) {
      const distance = distanceToSegment(
        fixture.at,
        position.path[0],
        position.path[position.path.length - 1],
      );
      if (distance > attachWithinMm) continue;
      const named =
        position.name !== "" && position.name === hangs.get(fixture);
      if (
        !nearest ||
        (named && !nearest.named) ||
        (named === nearest.named && distance < nearest.distance)
      ) {
        nearest = { position, distance, named };
      }
    }
    if (!nearest) continue;
    fixture.positionId = nearest.position.id;
    const drop = drops.get(fixture);
    if (drop !== undefined && nearest.position.z !== null)
      fixture.z = round(nearest.position.z + drop);
  }

  // A type shows a field's label on all its fixtures. Hide it on those the file drew without one.
  for (const fixture of fixtures) {
    const shown = shownFields.get(fixture);
    for (const slot of typeById.get(fixture.typeId)?.labels ?? []) {
      if (slot.field === "address" || shown?.has(slot.field)) continue;
      if (fixture[slot.field] !== "") fixture.hiddenLabels.push(slot.field);
    }
  }

  if (pendingBackdrops.length > 50) {
    pendingBackdrops.length = 50;
    warnings.add(
      "The plan has more than 50 pictures, so only the first 50 were brought across.",
    );
  }

  const plan = planDocumentSchema.parse({
    id: uid(),
    name: (options.name || parsed.show || "Imported plan").slice(0, 200),
    info: {
      show: parsed.show.slice(0, 200),
      venue: parsed.venue.slice(0, 200),
      designer: parsed.designer.slice(0, 200),
    },
    page: {
      widthPaperMm: round(parsed.page.width * MM_PER_POINT),
      heightPaperMm: round(parsed.page.height * MM_PER_POINT),
      scale: Math.max(1, Math.min(1000, parsed.scale.ratio)),
      centre: place({ x: parsed.page.width / 2, y: parsed.page.height / 2 }),
      titleBlock,
      keyShown,
    },
    layers: layers.length > 0 ? layers : [{ id: uid(), name: "Rig" }],
    positions,
    fixtureTypes,
    fixtures,
    shapes,
    notes,
    backdrops: [],
  });

  return { plan, pendingBackdrops, warnings: [...warnings] };
}
