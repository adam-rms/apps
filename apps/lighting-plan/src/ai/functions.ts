// The functions the App adds to AdamRMS, so AdamRMS AI and AI tools connected to AdamRMS can
// read a plan, ask questions of it, draw one and check their work. Each is a plain function of
// its input and the record's files, so the tests and the handlers (handlers.ts) call the same
// thing.
import { z } from "zod";
import { newPlan, readPlan, writePlan, type PlanDocument } from "../model";
import { planFromVenuePlan } from "../adamrms/houseRig";
import { boxOf, type Box } from "../canvas/geometry";
import {
  fixturePlace,
  planPoints,
  positionPath,
  positionsById,
} from "../canvas/layout";
import { reportToCsv } from "../paperwork/csv";
import { REPORTS, buildReport, type ReportKey } from "../paperwork/reports";
import { sortRows } from "../paperwork/rows";
import { searchLibrary, SYMBOL_CATEGORIES } from "../symbols";
import {
  DEFAULT_FIELDS,
  describeFixtures,
  describeIssues,
  describePlan,
} from "./describe";
import { guide as guideText } from "./guide";
import { base64, encodePng } from "./picture/png";
import { rasterise } from "./picture/raster";
import { planSvg } from "./picture/svg";
import {
  ToolError,
  findPosition,
  fixtureSelectorSchema,
  selectRows,
  toolColumns,
} from "./select";
import { applySteps } from "./steps";

/** A file on a record, as AdamRMS describes it. */
export interface PlanFileInfo {
  uuid: string;
  name: string;
  extension: string | null;
  mimeType: string | null;
  sizeBytes: number;
  version: number;
  updatedAt: string;
  appInstallationUUID: string | null;
}

/** The record's files, as AdamRMS gives them to a function's handler (`ctx.files`). */
export interface PlanFiles {
  list(args: {
    record: string;
    uuid: string;
    mine?: boolean;
  }): Promise<{ files: PlanFileInfo[] }>;
  get(args: {
    record: string;
    uuid: string;
    fileUuid: string;
  }): Promise<{ file: PlanFileInfo; text: string }>;
  put(args: {
    record: string;
    uuid: string;
    name: string;
    contentType: string;
    text: string;
    fileUuid?: string;
    ifVersion?: number;
  }): Promise<{ file: PlanFileInfo }>;
}

const on = {
  record: z.enum(["project", "location"]),
  uuid: z.string().min(1).max(64),
};
const planRef = { ...on, plan: z.string().min(1).max(64) };

/** Reads an input, or says what is wrong with it in the caller's terms. */
function input<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const parsed = schema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  throw new ToolError(
    `The input isn't right: ${parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ")}.`,
  );
}

const isPlanFile = (file: PlanFileInfo) =>
  (file.extension === "json" || file.mimeType === "application/json") &&
  file.appInstallationUUID !== null;

interface Loaded {
  plan: PlanDocument;
  version: number;
}

async function load(
  files: PlanFiles,
  ref: { record: string; uuid: string; plan: string },
): Promise<Loaded> {
  const { file, text } = await files.get({
    record: ref.record,
    uuid: ref.uuid,
    fileUuid: ref.plan,
  });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const result = readPlan(raw);
  if (!result.ok)
    throw new ToolError(
      result.reason === "NEWER_VERSION"
        ? "That plan was saved by a newer version of the Lighting plan App than this one. Ask an administrator to upgrade the App, then try again."
        : result.reason === "INVALID"
          ? "That plan's file is damaged, so it can't be read."
          : "That file isn't a lighting plan. The list function gives the plans on a project or location.",
    );
  return { plan: result.plan, version: file.version };
}

const fileName = (plan: PlanDocument) => `${plan.name}.json`;

/**
 * A record's plan files, each with its plan's own name. A file keeps the name it was first saved
 * with, so a plan renamed since has another. A file that can't be read keeps its file's name.
 */
async function plansOn(
  files: PlanFiles,
  where: { record: string; uuid: string },
) {
  const { files: found } = await files.list({ ...where, mine: true });
  return Promise.all(
    found.filter(isPlanFile).map(async (file) => {
      try {
        const { text } = await files.get({ ...where, fileUuid: file.uuid });
        const read = readPlan(JSON.parse(text));
        return { file, name: read.ok ? read.plan.name : file.name };
      } catch {
        return { file, name: file.name };
      }
    }),
  );
}

function saved(plan: PlanDocument) {
  const described = describePlan(plan);
  return {
    counts: described.counts,
    positions: described.positions.map(({ name, fixtures }) => ({
      name,
      fixtures,
    })),
  };
}

// --- Reading ---

export async function guide(raw: unknown) {
  const { topic } = input(
    z.strictObject({ topic: z.string().max(100).optional() }),
    raw,
  );
  return guideText(topic);
}

export async function list(raw: unknown, files: PlanFiles) {
  const where = input(z.strictObject(on), raw);
  return {
    plans: (await plansOn(files, where)).map(({ file, name }) => ({
      plan: file.uuid,
      name,
      version: file.version,
      changedAt: file.updatedAt,
    })),
  };
}

/** How many fixtures are listed in one answer unless `limit` says otherwise. */
const FIXTURES_AT_ONCE = 500;
/** The most an answer can hold. AdamRMS passes on a little more than this. */
const ANSWER_BYTES = 180_000;

/** The answer, or what to ask for instead if it is more than a function may return. */
function fits(answer: unknown, instead: string): void {
  const size = JSON.stringify(answer).length;
  if (size > ANSWER_BYTES)
    throw new ToolError(
      `That is ${Math.round(size / 1000)} KB, and one answer holds ${ANSWER_BYTES / 1000} KB. ${instead}`,
    );
}

/** The parts of a saved plan that are lists, which `read` can give a page of. */
const DOCUMENT_LISTS = [
  "layers",
  "positions",
  "fixtureTypes",
  "fixtures",
  "shapes",
  "notes",
  "backdrops",
  "sheets",
] as const;

export async function read(raw: unknown, files: PlanFiles) {
  const args = input(
    z.strictObject({
      ...planRef,
      include: z
        .array(z.enum(["fixtures", "shapes", "notes", "document"]))
        .optional(),
      part: z.enum(["rest", ...DOCUMENT_LISTS]).optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(5000).optional(),
    }),
    raw,
  );
  const { plan, version } = await load(files, args);
  if (args.part) {
    // The plan as saved, a part at a time, for a plan too big to give whole.
    if (args.part === "rest") {
      const rest: Record<string, unknown> = { ...plan };
      for (const list of DOCUMENT_LISTS) delete rest[list];
      return { plan: args.plan, version, part: "rest", document: rest };
    }
    const all: unknown[] = plan[args.part];
    const from = args.offset ?? 0;
    // As many as fit in one answer, unless fewer were asked for.
    let items = all.slice(from, from + (args.limit ?? all.length));
    let size = 0;
    const count = items.findIndex(
      (item) => (size += JSON.stringify(item).length + 1) > ANSWER_BYTES - 2000,
    );
    if (count === 0)
      throw new ToolError(
        `One of the plan's ${args.part} is too big for one answer by itself.`,
      );
    if (count > 0) items = items.slice(0, count);
    const next = from + items.length;
    return {
      plan: args.plan,
      version,
      part: args.part,
      total: all.length,
      offset: from,
      items,
      ...(next < all.length && {
        more: `${all.length - next} more: ask again with \`offset: ${next}\`.`,
      }),
    };
  }
  const include = new Set(args.include ?? []);
  const parts = DOCUMENT_LISTS.map(
    (list) => `${list} (${plan[list].length})`,
  ).join(", ");
  const answer = {
    plan: args.plan,
    version,
    ...describePlan(plan),
    ...(include.has("fixtures") && {
      fixtures: describeFixtures(plan, selectRows(plan, "all")),
    }),
    ...(include.has("shapes") && { shapes: plan.shapes }),
    ...(include.has("notes") && { notes: plan.notes }),
    ...(include.has("document") && { document: plan }),
  };
  fits(
    answer,
    include.has("document")
      ? `Read the saved plan a part at a time with \`part\` in place of \`include\`: ${parts}, or rest for everything else. A long part comes a page at a time.`
      : "Leave something out of `include`. The fixtures function lists fixtures a page at a time, and `part` gives shapes or notes a page at a time.",
  );
  return answer;
}

export async function fixtures(raw: unknown, files: PlanFiles) {
  const args = input(
    z.strictObject({
      ...planRef,
      fixtures: fixtureSelectorSchema.optional(),
      fields: z.array(z.string()).max(40).optional(),
      sortBy: z.array(z.string()).max(5).optional(),
      countBy: z.string().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(2000).optional(),
    }),
    raw,
  );
  const { plan, version } = await load(files, args);
  const columns = toolColumns(plan);
  const known = (key: string) => {
    if (!columns.some((column) => column.key === key))
      throw new ToolError(
        `"${key}" isn't a column. Use one of: ${columns.map((c) => c.key).join(", ")}.`,
      );
    return key;
  };
  const fields = (args.fields ?? DEFAULT_FIELDS).map(known);
  const chosen = sortRows(
    selectRows(plan, args.fixtures ?? "all"),
    (args.sortBy ?? ["position", "unit"]).map(known),
    columns,
  );
  if (args.countBy !== undefined) {
    const column = columns.find((c) => c.key === known(args.countBy!))!;
    const counts = new Map<string, number>();
    for (const row of chosen) {
      const value = column.value(row);
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return {
      version,
      of: plan.fixtures.length,
      matched: chosen.length,
      counts: [...counts].map(([value, count]) => ({
        [column.key]: value,
        count,
      })),
    };
  }
  const from = args.offset ?? 0;
  const shown = chosen.slice(from, from + (args.limit ?? FIXTURES_AT_ONCE));
  const next = from + shown.length;
  const listed = describeFixtures(plan, shown, fields);
  fits(
    listed,
    "Ask for fewer at once with `limit`, or fewer columns with `fields`.",
  );
  return {
    version,
    of: plan.fixtures.length,
    matched: chosen.length,
    fixtures: listed,
    // Left out of the answer when there are no more.
    more:
      next < chosen.length
        ? `${chosen.length - next} more: ask again with \`offset: ${next}\`.`
        : undefined,
  };
}

export async function check(raw: unknown, files: PlanFiles) {
  const args = input(z.strictObject(planRef), raw);
  const { plan, version } = await load(files, args);
  return { version, ...describeIssues(plan) };
}

export async function paperwork(raw: unknown, files: PlanFiles) {
  const keys = REPORTS.map((report) => report.key) as [
    ReportKey,
    ...ReportKey[],
  ];
  const args = input(
    z.strictObject({
      ...planRef,
      report: z.string(),
      format: z.enum(["rows", "csv"]).optional(),
    }),
    raw,
  );
  if (!keys.includes(args.report as ReportKey))
    throw new ToolError(
      `There is no report "${args.report}". The reports are: ${REPORTS.map((r) => `${r.key} (${r.title})`).join(", ")}.`,
    );
  const { plan, version } = await load(files, args);
  const report = buildReport(plan, args.report as ReportKey);
  return args.format === "csv"
    ? { version, title: report.title, csv: reportToCsv(report) }
    : {
        version,
        title: report.title,
        columns: report.columns,
        sections: report.sections,
      };
}

export async function symbols(raw: unknown) {
  const args = input(
    z.strictObject({
      search: z.string().max(200).optional(),
      category: z.enum(SYMBOL_CATEGORIES).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }),
    raw,
  );
  const limit = args.limit ?? 20;
  const found = searchLibrary(args.search ?? "", 1000).filter(
    (fixture) => !args.category || fixture.category === args.category,
  );
  return {
    matched: found.length,
    symbols: found.slice(0, limit).map((fixture) => ({
      key: fixture.key,
      name: fixture.name,
      manufacturer: fixture.manufacturer,
      category: fixture.category,
      lengthMm: fixture.draw.length,
      widthMm: fixture.draw.width,
      ...(fixture.wattage !== undefined && { wattage: fixture.wattage }),
      ...(fixture.weightKg !== undefined && { weightKg: fixture.weightKg }),
      ...(fixture.beamAngle !== undefined && { beamAngle: fixture.beamAngle }),
      ...(fixture.zoom && { zoom: fixture.zoom }),
      ...(fixture.modes?.length && { modes: fixture.modes }),
    })),
    ...(found.length > limit && {
      more: `${found.length - limit} more match. Search with more words, or raise \`limit\`.`,
    }),
    categories: SYMBOL_CATEGORIES,
  };
}

/** The largest picture, as base64, that AdamRMS passes on. */
const PICTURE_BASE64_BYTES = 1_400_000;

/** The same picture with each of red, green and blue kept to `shades` levels. White stays white. */
function fewerShades(pixels: Uint8Array, shades: 32 | 16): Uint8Array {
  const drop = shades === 32 ? 3 : 4;
  const out = new Uint8Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    const top = pixels[i] >> drop;
    out[i] = (top << drop) | (top >> (8 - 2 * drop));
  }
  return out;
}

export async function picture(raw: unknown, files: PlanFiles) {
  const args = input(
    z.strictObject({
      ...planRef,
      layout: z.enum(["scaled", "schematic"]).optional(),
      area: z
        .strictObject({
          x0: z.number(),
          y0: z.number(),
          x1: z.number(),
          y1: z.number(),
        })
        .optional(),
      position: z.string().optional(),
      view: z.enum(["sheet", "drawing"]).optional(),
      grid: z.boolean().optional(),
      widthPx: z.number().int().min(300).max(2400).optional(),
    }),
    raw,
  );
  const { plan, version } = await load(files, args);
  const layout = args.layout ?? plan.page.layout;
  let area: Box | undefined;
  if (args.area) {
    area = {
      x0: Math.min(args.area.x0, args.area.x1),
      y0: Math.min(args.area.y0, args.area.y1),
      x1: Math.max(args.area.x0, args.area.x1),
      y1: Math.max(args.area.y0, args.area.y1),
    };
    if (area.x1 - area.x0 < 100 || area.y1 - area.y0 < 100)
      throw new ToolError(
        "That area is under 100 mm across. Give `area` in millimetres: x0 and x1 from the centre line, y0 and y1 from the setting line.",
      );
  } else if (args.position) {
    // The position and what hangs on it, with room for the symbols and their labels.
    const position = findPosition(plan, args.position);
    const positions = positionsById(plan);
    const box = boxOf([
      ...positionPath(position, layout),
      ...plan.fixtures
        .filter((fixture) => fixture.positionId === position.id)
        .map((fixture) => fixturePlace(fixture, layout, positions).at),
    ])!;
    const pad = Math.max(1500, (box.x1 - box.x0) * 0.08);
    area = {
      x0: box.x0 - pad,
      y0: box.y0 - pad,
      x1: box.x1 + pad,
      y1: box.y1 + pad,
    };
  } else if (args.view === "drawing") {
    const box = boxOf(planPoints(plan, layout));
    if (box)
      area = {
        x0: box.x0 - 1500,
        y0: box.y0 - 1500,
        x1: box.x1 + 1500,
        y1: box.y1 + 1500,
      };
  }
  const { svg, box } = planSvg(plan, {
    layout,
    area,
    grid: args.grid ?? true,
  });
  const asked = args.widthPx ?? 1600;
  let width = asked;
  for (;;) {
    const drawn = rasterise(svg, width);
    // A busy plan makes a big file. Fewer shades of each colour, which can't be seen on a line
    // drawing, is tried before a smaller picture, which can.
    let data = "";
    for (const shades of [256, 32, 16] as const) {
      data = base64(
        await encodePng(
          drawn.width,
          drawn.height,
          shades === 256 ? drawn.pixels : fewerShades(drawn.pixels, shades),
        ),
      );
      if (data.length <= PICTURE_BASE64_BYTES) break;
    }
    if (data.length > PICTURE_BASE64_BYTES && width > 600) {
      width = Math.round(width * 0.8);
      continue;
    }
    return {
      version,
      picture: { mimeType: "image/png" as const, data },
      widthPx: drawn.width,
      heightPx: drawn.height,
      ...(drawn.width < asked - 1 && {
        smaller: `${asked} pixels across was asked for and this is ${drawn.width}, because ${
          width < asked
            ? "the plan has too much on it for a picture file that size"
            : "a sheet this shape would have too many pixels"
        }. To read small text, ask for part of the plan with \`area\` or \`position\`: that part is drawn at the full width.`,
      }),
      layout,
      // The part of the plan in the picture, in millimetres: x left to right, y bottom to top.
      shows: {
        x: [Math.round(box.x0), Math.round(box.x1)],
        y: [Math.round(box.y0), Math.round(box.y1)],
      },
      reading:
        "Seen from above with upstage at the top, so stage left is on the right. " +
        (args.grid === false
          ? ""
          : "Blue grid lines are labelled in metres: x from the centre line, y from the setting line, both drawn in red. ") +
        (area ? "" : "The frame is the edge of the printed sheet. ") +
        (plan.backdrops.length
          ? "Pictures placed under the plan are not drawn here."
          : ""),
    };
  }
}

// --- Changing ---

const stepsSchema = z.array(z.unknown()).min(1).max(200);

function outcome(
  ref: { plan: string; version: number | null },
  plan: PlanDocument,
  steps: ReturnType<typeof applySteps>["results"],
  savedIt: boolean,
) {
  return {
    plan: ref.plan,
    version: ref.version,
    saved: savedIt,
    steps,
    now: saved(plan),
    checks: describeIssues(plan, 20),
  };
}

export async function create(raw: unknown, files: PlanFiles) {
  const args = input(
    z.strictObject({
      ...on,
      name: z.string().trim().min(1).max(200),
      copyOf: z.strictObject(planRef).optional(),
      steps: stepsSchema.optional(),
    }),
    raw,
  );
  const existing = await plansOn(files, {
    record: args.record,
    uuid: args.uuid,
  });
  if (existing.some((plan) => plan.name === args.name))
    throw new ToolError(
      `This ${args.record} already has a plan called "${args.name}". Change that one with the edit function, or give the new one another name.`,
    );
  let plan = args.copyOf
    ? args.copyOf.record === "location" && args.record === "project"
      ? planFromVenuePlan((await load(files, args.copyOf)).plan, args.name)
      : {
          ...structuredClone((await load(files, args.copyOf)).plan),
          id: crypto.randomUUID(),
          name: args.name,
        }
    : newPlan(args.name);
  const applied = args.steps ? applySteps(plan, args.steps) : null;
  if (applied) plan = applied.plan;
  const { file } = await files.put({
    record: args.record,
    uuid: args.uuid,
    name: fileName(plan),
    contentType: "application/json",
    text: JSON.stringify(writePlan(plan)),
  });
  return outcome(
    { plan: file.uuid, version: file.version },
    plan,
    applied?.results ?? [],
    true,
  );
}

/** How many times an edit is made again on a plan someone else changed meanwhile. */
const ATTEMPTS = 4;

export async function edit(raw: unknown, files: PlanFiles) {
  const args = input(
    z.strictObject({
      ...planRef,
      steps: stepsSchema,
      ifVersion: z.number().int().optional(),
      dryRun: z.boolean().optional(),
    }),
    raw,
  );
  for (let attempt = 1; ; attempt++) {
    const loaded = await load(files, args);
    if (args.ifVersion !== undefined && loaded.version !== args.ifVersion)
      throw new ToolError(
        `The plan has changed since version ${args.ifVersion}: it is now version ${loaded.version}. Read it again, then send the steps that still apply. Leave \`ifVersion\` out to apply steps to whatever the plan is now.`,
      );
    const applied = applySteps(loaded.plan, args.steps);
    if (args.dryRun)
      return outcome(
        { plan: args.plan, version: loaded.version },
        applied.plan,
        applied.results,
        false,
      );
    try {
      const { file } = await files.put({
        record: args.record,
        uuid: args.uuid,
        name: fileName(applied.plan),
        contentType: "application/json",
        text: JSON.stringify(writePlan(applied.plan)),
        fileUuid: args.plan,
        ifVersion: loaded.version,
      });
      return outcome(
        { plan: args.plan, version: file.version },
        applied.plan,
        applied.results,
        true,
      );
    } catch (error) {
      // Someone saved the plan between the read and the write: the steps say what to do, not
      // what the plan should become, so they're applied again to the plan as it is now.
      const conflict = (error as { code?: string } | null)?.code === "CONFLICT";
      if (!conflict || attempt >= ATTEMPTS) {
        if (conflict)
          throw new ToolError(
            "Someone else kept changing this plan while the steps were being saved. Nothing was changed. Try again in a moment.",
          );
        throw error;
      }
    }
  }
}
