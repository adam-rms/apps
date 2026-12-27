// The reports made from a plan. Each is worked out from the plan document into a plain table of
// text, which the screen, CSV and PDF all draw from, so the three always agree.
import type { PlanDocument } from "../model";
import { round } from "./checks";
import {
  compareText,
  cellRows,
  footprint,
  planColumns,
  planRows,
  rowWattage,
  rowWeight,
  sortRows,
  tally,
  tallyText,
  universeOf,
  type Column,
  type ColumnKey,
  type Row,
} from "./rows";

export interface ReportSection {
  /** Such as a position's name. Null when the report has one section. */
  heading: string | null;
  rows: string[][];
  /** A totals row, drawn in bold under the section. */
  footer?: string[];
}

export interface Report {
  key: string;
  title: string;
  columns: string[];
  /** Indexes of columns of numbers, which are set to the right. */
  numeric: number[];
  sections: ReportSection[];
  /** A totals row for the whole report. */
  footer?: string[];
}

export const REPORTS = [
  { key: "channel-hookup", title: "Channel hookup" },
  { key: "instrument-schedule", title: "Instrument schedule" },
  { key: "address-schedule", title: "Address and dimmer schedule" },
  { key: "equipment-list", title: "Equipment list" },
  { key: "circuit-schedule", title: "Circuit schedule" },
  { key: "colour-cut-list", title: "Colour cut list" },
  { key: "gobo-accessory-list", title: "Gobo and accessory list" },
  { key: "position-summary", title: "Position summary" },
  { key: "patch", title: "Patch" },
] as const;

export type ReportKey = (typeof REPORTS)[number]["key"];

const title = (key: ReportKey) =>
  REPORTS.find((report) => report.key === key)!.title;

/** A table of fixtures, one row each, with the columns named. */
function fixtureTable(
  plan: PlanDocument,
  rows: Row[],
  keys: ColumnKey[],
): string[][] {
  const columns = pick(plan, keys);
  return rows.map((row) => columns.map((column) => column.value(row)));
}

function pick(plan: PlanDocument, keys: ColumnKey[]): Column[] {
  const all = planColumns(plan);
  return keys.flatMap((key) => all.find((column) => column.key === key) ?? []);
}

const labels = (plan: PlanDocument, keys: ColumnKey[]) =>
  pick(plan, keys).map((column) => column.label);

const watts = (rows: Row[]) => tallyText(tally(rows, rowWattage));
const kilos = (rows: Row[]) => tallyText(tally(rows, rowWeight));

function grouped<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(item);
  }
  return [...groups];
}

/** Every light in use, by channel. A fixture with several cells has a row for each. */
function channelHookup(plan: PlanDocument): Report {
  const keys = [
    "channel",
    "dimmer",
    "address",
    "position",
    "unit",
    "type",
    "purpose",
    "colour",
    "gobo",
    "notes",
  ];
  const rows = sortRows(
    cellRows(plan).filter((row) => row.fixture.inUse),
    ["channel", "position", "unit"],
  );
  return {
    key: "channel-hookup",
    title: title("channel-hookup"),
    columns: labels(plan, keys),
    numeric: [],
    sections: [{ heading: null, rows: fixtureTable(plan, rows, keys) }],
  };
}

/** Every light, position by position, in unit order. Spares are listed and marked. */
function instrumentSchedule(plan: PlanDocument): Report {
  const keys = [
    "unit",
    "type",
    "purpose",
    "channel",
    "dimmer",
    "address",
    "circuit",
    "colour",
    "frost",
    "gobo",
    "accessories",
    "notes",
  ];
  const rows = sortRows(planRows(plan), ["position", "unit"]);
  return {
    key: "instrument-schedule",
    title: title("instrument-schedule"),
    columns: labels(plan, keys),
    numeric: [],
    sections: grouped(rows, (row) => row.position?.id ?? "").map(
      ([, inPosition]) => ({
        heading: inPosition[0].position?.name ?? "No position",
        rows: inPosition.map((row) => {
          const cells = fixtureTable(plan, [row], keys)[0];
          if (!row.fixture.inUse)
            cells[keys.indexOf("notes")] = ["Spare", cells.at(-1)]
              .filter(Boolean)
              .join(". ");
          return cells;
        }),
      }),
    ),
  };
}

const range = (first: number, last: number) =>
  first === last ? String(first) : `${first} to ${last}`;

/** Each universe in address order, with the addresses nothing uses shown as free. */
function addressSchedule(plan: PlanDocument): Report {
  const keys = [
    "dimmer",
    "channel",
    "position",
    "unit",
    "type",
    "mode",
    "purpose",
  ];
  const used = cellRows(plan).filter((row) => row.fixture.inUse);
  const addressed = sortRows(
    used.filter((row) => row.fixture.address !== null),
    ["address", "channel"],
  );
  const sections: ReportSection[] = grouped(addressed, (row) =>
    String(universeOf(row.fixture)),
  ).map(([universe, rows]) => {
    const table: string[][] = [];
    const free = (first: number, last: number) => {
      if (last >= first)
        table.push([
          range(first, last),
          ...keys.map((key) => (key === "type" ? "Free" : "")),
        ]);
    };
    let next = 1;
    let taken = 0;
    for (const row of rows) {
      const first = row.fixture.address!;
      const last = Math.min(512, first + footprint(row) - 1);
      free(next, first - 1);
      table.push([range(first, last), ...fixtureTable(plan, [row], keys)[0]]);
      taken += Math.max(0, last - Math.max(next, first) + 1);
      next = Math.max(next, last + 1);
    }
    free(next, 512);
    return {
      heading: `Universe ${universe}`,
      rows: table,
      footer: [`${taken} used, ${512 - taken} free`, ...keys.map(() => "")],
    };
  });
  // Lights on a dimmer that hasn't been given an address yet.
  const dimmed = sortRows(
    used.filter((row) => row.fixture.address === null && row.fixture.dimmer),
    ["dimmer"],
  );
  if (dimmed.length)
    sections.push({
      heading: "Dimmers with no address",
      rows: dimmed.map((row) => ["", ...fixtureTable(plan, [row], keys)[0]]),
    });
  return {
    key: "address-schedule",
    title: title("address-schedule"),
    columns: ["Address", ...labels(plan, keys)],
    numeric: [],
    sections,
  };
}

/** How many of each fixture type the plan needs, with power and weight. */
function equipmentList(plan: PlanDocument): Report {
  const rows = planRows(plan);
  const table = grouped(
    sortRows(rows, ["type"]),
    (row) => row.fixture.typeId,
  ).map(([, ofType]) => {
    const type = ofType[0].type;
    const spare = ofType.filter((row) => !row.fixture.inUse).length;
    return [
      type?.name ?? "Unknown type",
      type?.manufacturer ?? "",
      String(ofType.length - spare),
      String(spare),
      String(ofType.length),
      watts(ofType),
      kilos(ofType),
    ];
  });
  const spare = rows.filter((row) => !row.fixture.inUse).length;
  return {
    key: "equipment-list",
    title: title("equipment-list"),
    columns: [
      "Type",
      "Manufacturer",
      "In use",
      "Spare",
      "Total",
      "Wattage",
      "Weight (kg)",
    ],
    numeric: [2, 3, 4, 5, 6],
    sections: [{ heading: null, rows: table }],
    footer: [
      "Total",
      "",
      String(rows.length - spare),
      String(spare),
      String(rows.length),
      watts(rows),
      kilos(rows),
    ],
  };
}

/** Each circuit with what's plugged into it and the load it carries. */
function circuitSchedule(plan: PlanDocument): Report {
  const keys = ["position", "unit", "type", "channel", "dimmer", "wattage"];
  const rows = sortRows(
    cellRows(plan).filter((row) => row.fixture.inUse && row.fixture.circuit),
    ["circuit", "position", "unit"],
  );
  const load = (label: string, on: Row[]) =>
    keys.map((key, index) =>
      index === 0 ? label : key === "wattage" ? watts(on) : "",
    );
  return {
    key: "circuit-schedule",
    title: title("circuit-schedule"),
    columns: labels(plan, keys),
    numeric: [keys.indexOf("wattage")],
    sections: grouped(rows, (row) => row.fixture.circuit).map(
      ([circuit, onCircuit]) => ({
        heading: `Circuit ${circuit}`,
        rows: fixtureTable(plan, onCircuit, keys),
        footer: load("Load", onCircuit),
      }),
    ),
    footer: load("Total load", rows),
  };
}

/** The sheet colour is cut from, in millimetres. */
export interface ColourSheet {
  widthMm: number;
  heightMm: number;
}
export const DEFAULT_COLOUR_SHEET: ColourSheet = {
  widthMm: 1220,
  heightMm: 530,
};

/** Reads a frame size such as "159 x 159 mm" or "7.5 in" (square). Null if it isn't one. */
export function parseFrameSize(
  text: string,
): { widthMm: number; heightMm: number } | null {
  const match =
    /^\s*(\d+(?:\.\d+)?)\s*(?:[x×*]\s*(\d+(?:\.\d+)?))?\s*(mm|cm|in|")?\s*$/i.exec(
      text,
    );
  if (!match) return null;
  const unit = (match[3] ?? "mm").toLowerCase();
  const scale = unit === "cm" ? 10 : unit === "mm" ? 1 : 25.4;
  const width = Number(match[1]) * scale;
  const height = Number(match[2] ?? match[1]) * scale;
  return width > 0 && height > 0 ? { widthMm: width, heightMm: height } : null;
}

/** How many frames of a size cut from one sheet, cutting all of them the same way round. */
export function cutsPerSheet(
  frame: { widthMm: number; heightMm: number },
  sheet: ColourSheet,
): number {
  const fit = (w: number, h: number) =>
    Math.floor(sheet.widthMm / w) * Math.floor(sheet.heightMm / h);
  return Math.max(
    fit(frame.widthMm, frame.heightMm),
    fit(frame.heightMm, frame.widthMm),
  );
}

/** A fixture's colours and frosts, one for each piece to cut: "L201 + L253" is two. */
const cuts = (text: string) =>
  text
    .split(/[+,/]/)
    .map((cut) => cut.trim())
    .filter(Boolean);

/** The pieces of each colour and frost to cut, by frame size, and the sheets that takes. */
function colourCutList(plan: PlanDocument, sheet: ColourSheet): Report {
  const pieces = cellRows(plan)
    .filter((row) => row.fixture.inUse)
    .flatMap((row) =>
      [...cuts(row.fixture.colour), ...cuts(row.fixture.frost)].map(
        (colour) => ({ colour, frameSize: row.type?.frameSize.trim() ?? "" }),
      ),
    )
    .sort(
      (a, b) =>
        compareText(a.colour, b.colour) ||
        compareText(a.frameSize, b.frameSize),
    );
  const sheets = new Map<string, number>();
  const table = grouped(
    pieces,
    (piece) => `${piece.colour}\n${piece.frameSize}`,
  ).map(([, same]) => {
    const { colour, frameSize } = same[0];
    const frame = parseFrameSize(frameSize);
    const perSheet = frame ? cutsPerSheet(frame, sheet) : 0;
    if (perSheet)
      sheets.set(colour, (sheets.get(colour) ?? 0) + same.length / perSheet);
    return [
      colour,
      frameSize || "Not set",
      String(same.length),
      perSheet ? String(perSheet) : "",
      perSheet ? String(Math.round((same.length / perSheet) * 100) / 100) : "",
    ];
  });
  // The whole sheets to buy of a colour, across its frame sizes, shown on its first row.
  const seen = new Set<string>();
  for (const row of table) {
    const whole = sheets.get(row[0]);
    row.push(whole && !seen.has(row[0]) ? String(Math.ceil(whole)) : "");
    seen.add(row[0]);
  }
  return {
    key: "colour-cut-list",
    title: title("colour-cut-list"),
    columns: [
      "Colour",
      "Frame size",
      "Pieces",
      "Pieces per sheet",
      "Sheets used",
      "Sheets to buy",
    ],
    numeric: [2, 3, 4, 5],
    sections: [{ heading: null, rows: table }],
    footer: [
      `Sheet ${sheet.widthMm} x ${sheet.heightMm} mm`,
      "",
      String(pieces.length),
      "",
      "",
      String(
        [...sheets.values()].reduce((sum, used) => sum + Math.ceil(used), 0),
      ),
    ],
  };
}

function goboAccessoryList(plan: PlanDocument): Report {
  const used = planRows(plan).filter((row) => row.fixture.inUse);
  const count = (items: { name: string; type: string }[]) =>
    grouped(
      items.sort(
        (a, b) => compareText(a.name, b.name) || compareText(a.type, b.type),
      ),
      (item) => `${item.name}\n${item.type}`,
    ).map(([, same]) => [same[0].name, same[0].type, String(same.length)]);
  const type = (row: Row) => row.type?.name ?? "";
  return {
    key: "gobo-accessory-list",
    title: title("gobo-accessory-list"),
    columns: ["Item", "For", "Count"],
    numeric: [2],
    sections: [
      {
        heading: "Gobos",
        rows: count(
          used.flatMap((row) =>
            cuts(row.fixture.gobo).map((name) => ({ name, type: type(row) })),
          ),
        ),
      },
      {
        heading: "Accessories",
        rows: count(
          used.flatMap((row) =>
            row.fixture.accessories.map((name) => ({ name, type: type(row) })),
          ),
        ),
      },
    ].filter((section) => section.rows.length),
  };
}

/** What each position carries, against its safe working load. */
function positionSummary(plan: PlanDocument): Report {
  const rows = planRows(plan);
  const line = (
    name: string,
    on: Row[],
    load: number | null,
    height: number | null,
  ) => {
    const weight = tally(on, rowWeight);
    return [
      name,
      height === null ? "" : String(round(height / 1000)),
      String(on.length),
      tallyText(weight),
      load === null ? "" : String(load),
      // The known weight alone can be over. Under it, a fixture with no weight leaves it unknown.
      load === null
        ? ""
        : weight.known > load
          ? "Over"
          : weight.unknown
            ? "Not known"
            : "",
      watts(on),
    ];
  };
  const table = plan.positions.map((position) =>
    line(
      position.name,
      rows.filter((row) => row.position === position),
      position.safeWorkingLoadKg,
      position.z,
    ),
  );
  const loose = rows.filter((row) => !row.position);
  if (loose.length) table.push(line("No position", loose, null, null));
  return {
    key: "position-summary",
    title: title("position-summary"),
    columns: [
      "Position",
      "Height (m)",
      "Fixtures",
      "Weight (kg)",
      "Safe working load (kg)",
      "Load",
      "Wattage",
    ],
    numeric: [1, 2, 3, 4, 6],
    sections: [{ heading: null, rows: table }],
    footer: [
      "Total",
      "",
      String(rows.length),
      kilos(rows),
      "",
      "",
      watts(rows),
    ],
  };
}

/** One row for each channel's patch, as plain columns a lighting desk or a spreadsheet can read. */
function patch(plan: PlanDocument): Report {
  const rows = sortRows(
    cellRows(plan).filter(
      (row) => row.fixture.inUse && row.fixture.address !== null,
    ),
    ["channel", "address"],
  );
  return {
    key: "patch",
    title: title("patch"),
    columns: [
      "Channel",
      "Universe",
      "Address",
      "Addresses",
      "Type",
      "Mode",
      "Position",
      "Unit",
      "Purpose",
    ],
    numeric: [1, 2, 3],
    sections: [
      {
        heading: null,
        rows: rows.map((row) => [
          row.fixture.channel,
          String(universeOf(row.fixture)),
          String(row.fixture.address),
          String(footprint(row)),
          row.type?.name ?? "",
          row.fixture.mode,
          row.position?.name ?? "",
          row.fixture.unit,
          row.fixture.purpose,
        ]),
      },
    ],
  };
}

export interface ReportOptions {
  colourSheet?: ColourSheet;
}

export function buildReport(
  plan: PlanDocument,
  key: ReportKey,
  options: ReportOptions = {},
): Report {
  switch (key) {
    case "channel-hookup":
      return channelHookup(plan);
    case "instrument-schedule":
      return instrumentSchedule(plan);
    case "address-schedule":
      return addressSchedule(plan);
    case "equipment-list":
      return equipmentList(plan);
    case "circuit-schedule":
      return circuitSchedule(plan);
    case "colour-cut-list":
      return colourCutList(plan, options.colourSheet ?? DEFAULT_COLOUR_SHEET);
    case "gobo-accessory-list":
      return goboAccessoryList(plan);
    case "position-summary":
      return positionSummary(plan);
    case "patch":
      return patch(plan);
  }
}

// --- Custom reports ---

/** A report someone laid out themselves: which columns, in what order, grouped and totalled how. */
export interface ReportLayout {
  id: string;
  name: string;
  columns: ColumnKey[];
  /** Sorted by each in turn. */
  sortBy: ColumnKey[];
  /** A section for each value of this column, or null for one table. */
  groupBy: ColumnKey | null;
  /** A row under each section, and under the report, counting fixtures and adding up wattage and weight. */
  totals: boolean;
  includeSpares: boolean;
}

export const newLayout = (id: string): ReportLayout => ({
  id,
  name: "Custom report",
  columns: ["channel", "position", "unit", "type", "purpose", "colour"],
  sortBy: ["channel"],
  groupBy: null,
  totals: false,
  includeSpares: false,
});

/** Keeps only what a layout may hold, so one saved by a later version or by hand still opens. */
export function readLayouts(value: unknown): ReportLayout[] {
  if (!Array.isArray(value)) return [];
  const keys = (v: unknown) =>
    Array.isArray(v) ? v.filter((k) => typeof k === "string").slice(0, 50) : [];
  return value
    .filter((v) => v && typeof v.id === "string" && typeof v.name === "string")
    .slice(0, 100)
    .map((v) => ({
      id: v.id,
      name: v.name.slice(0, 100),
      columns: keys(v.columns),
      sortBy: keys(v.sortBy),
      groupBy: typeof v.groupBy === "string" ? v.groupBy : null,
      totals: v.totals === true,
      includeSpares: v.includeSpares === true,
    }));
}

export function buildCustomReport(
  plan: PlanDocument,
  layout: ReportLayout,
): Report {
  const all = planColumns(plan);
  const columns = pick(plan, layout.columns);
  const group = all.find((column) => column.key === layout.groupBy);
  const rows = sortRows(
    cellRows(plan).filter((row) => layout.includeSpares || row.fixture.inUse),
    [...(group ? [group.key] : []), ...layout.sortBy],
    all,
  );
  // A fixture with several cells has a row for each, and is still one fixture.
  const fixtureCount = (of: Row[]) => {
    const count = new Set(of.map((row) => row.fixture.id)).size;
    return `${count} ${count === 1 ? "fixture" : "fixtures"}`;
  };
  const totals = (of: Row[]) =>
    columns.map((column, index) =>
      column.total
        ? tallyText(tally(of, column.total))
        : index === 0
          ? fixtureCount(of)
          : "",
    );
  return {
    key: `custom-${layout.id}`,
    title: layout.name,
    columns: columns.map((column) => column.label),
    numeric: columns.flatMap((column, index) => (column.total ? index : [])),
    sections: (group
      ? grouped(rows, (row) => group.value(row))
      : [["", rows] as [string, Row[]]]
    ).map(([value, inGroup]) => ({
      heading: group ? `${group.label}: ${value || "Not set"}` : null,
      rows: inGroup.map((row) => columns.map((column) => column.value(row))),
      ...(layout.totals && group ? { footer: totals(inGroup) } : {}),
    })),
    ...(layout.totals ? { footer: totals(rows) } : {}),
  };
}
