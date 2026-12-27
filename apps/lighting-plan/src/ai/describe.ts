// The plan in words and numbers, for something that can't look at it: what's on it and where,
// short enough to read in one go.
import type { PlanDocument } from "../model";
import { labelText } from "../canvas/cells";
import { pathLength } from "../canvas/geometry";
import { placeOf } from "../canvas/labels";
import { sheet } from "../canvas/layout";
import { paperName, scaleText } from "../canvas/Sheet";
import { checkPlan, type Issue } from "../paperwork/checks";
import { checkReadability } from "../paperwork/readability";
import { checkSpacing } from "../paperwork/spacing";
import {
  addressText,
  distanceAlong,
  footprint,
  planRows,
  rowWattage,
  rowWeight,
  tally,
  type Row,
} from "../paperwork/rows";
import { PLACE_COLUMNS, toolColumns } from "./select";

const DIRECTIONS = ["upstage", "stage right", "downstage", "stage left"];
/** A rotation as a word where it's one of the four ways, and as degrees otherwise. */
export function facingText(rotation: number): string {
  const turned = ((rotation % 360) + 360) % 360;
  return turned % 90 === 0
    ? DIRECTIONS[turned / 90]
    : `${Math.round(turned * 10) / 10} degrees`;
}

/** Every check the editor makes: on the numbering, on spacing and on how the drawing reads. */
export function allIssues(plan: PlanDocument): Issue[] {
  return [...checkPlan(plan), ...checkSpacing(plan), ...checkReadability(plan)];
}

/** The checks, with each fixture named by where it hangs as well as by id. */
export function describeIssues(plan: PlanDocument, most = 60) {
  const issues = allIssues(plan);
  const rows = new Map(planRows(plan).map((row) => [row.fixture.id, row]));
  const name = (id: string) => {
    const row = rows.get(id);
    if (!row) return id;
    return (
      [
        row.position?.name,
        row.fixture.unit && `unit ${row.fixture.unit}`,
        row.fixture.channel && `channel ${row.fixture.channel}`,
      ]
        .filter(Boolean)
        .join(" ") ||
      (row.type?.name ?? "a fixture")
    );
  };
  return {
    problems: issues.filter((issue) => issue.level === "problem").length,
    warnings: issues.filter((issue) => issue.level === "warning").length,
    issues: issues.slice(0, most).map((issue) => ({
      kind: issue.kind,
      level: issue.level,
      message: issue.message,
      fixtures: issue.fixtureIds
        .slice(0, 12)
        .map((id) => ({ id, where: name(id) })),
      ...(issue.fixtureIds.length > 12 && {
        moreFixtures: issue.fixtureIds.length - 12,
      }),
    })),
    ...(issues.length > most && { moreIssues: issues.length - most }),
  };
}

/** What a plan holds: its sheet, layers, positions and fixture types, with counts. */
export function describePlan(plan: PlanDocument) {
  const rows = planRows(plan);
  const layout = plan.page.layout;
  const view = sheet(plan, layout);
  const issues = allIssues(plan);
  const hung = (positionId: string) =>
    rows.filter((row) => row.position?.id === positionId);
  return {
    name: plan.name,
    info: plan.info,
    sheet: {
      paper: paperName(plan.page.widthPaperMm, plan.page.heightPaperMm),
      scale: scaleText(plan, layout),
      layout,
      units: plan.page.units,
      // The part of the plan the sheet shows, in millimetres.
      shows: {
        x: [
          Math.round(view.centre.x - view.widthMm / 2),
          Math.round(view.centre.x + view.widthMm / 2),
        ],
        y: [
          Math.round(view.centre.y - view.heightMm / 2),
          Math.round(view.centre.y + view.heightMm / 2),
        ],
      },
      furtherSheets: plan.sheets.map((s) => s.name),
    },
    layers: plan.layers.map((layer) => ({
      name: layer.name,
      visible: layer.visible,
      locked: layer.locked,
      printed: layer.printed,
      greyed: layer.greyed,
    })),
    positions: plan.positions.map((position) => {
      const on = hung(position.id);
      const weight = tally(on, rowWeight);
      const first = position.path[0];
      const last = position.path[position.path.length - 1];
      return {
        id: position.id,
        name: position.name,
        kind: position.kind,
        ...(position.path.length === 1
          ? { at: first }
          : {
              from: first,
              to: last,
              lengthMm: Math.round(pathLength(position.path)),
              ...(position.path.length > 2 && { path: position.path }),
            }),
        heightMm: position.z,
        ...(position.zBottom !== null && {
          bottomHeightMm: position.zBottom,
        }),
        fixtures: on.length,
        // The weight of the fixtures that have one. It's the least the position carries when
        // `fixturesWithNoWeight` is above 0: those are left out, never counted as weighing nothing.
        fixturesWeightKg: weight.known,
        fixturesWithNoWeight: weight.unknown,
        safeWorkingLoadKg: position.safeWorkingLoadKg,
        unitsNumberedFrom: position.numberedFrom,
      };
    }),
    fixtureTypes: plan.fixtureTypes.map((type) => ({
      id: type.id,
      name: type.name,
      symbolKey: type.symbol.key,
      count: rows.filter((row) => row.fixture.typeId === type.id).length,
      wattage: type.wattage,
      weightKg: type.weightKg,
      modes: type.modes,
      cells: type.cells,
      labels: Object.fromEntries(
        type.labels.map((slot) => [slot.field, placeOf(type, slot)]),
      ),
      assetTypeUuid: type.assetTypeUuid,
    })),
    counts: {
      fixtures: plan.fixtures.length,
      spares: plan.fixtures.filter((fixture) => !fixture.inUse).length,
      onNoPosition: rows.filter((row) => !row.position).length,
      shapes: plan.shapes.length,
      notes: plan.notes.length,
      pictures: plan.backdrops.length,
    },
    totals: {
      // Each is the sum of the fixtures that have a figure, so the least the whole can be when
      // the count beside it is above 0.
      wattage: tally(rows, rowWattage).known,
      fixturesWithNoWattage: tally(rows, rowWattage).unknown,
      weightKg: tally(rows, rowWeight).known,
      fixturesWithNoWeight: tally(rows, rowWeight).unknown,
    },
    checks: {
      problems: issues.filter((issue) => issue.level === "problem").length,
      warnings: issues.filter((issue) => issue.level === "warning").length,
    },
  };
}

/** The columns a fixture is listed with when none are asked for. */
export const DEFAULT_FIELDS = [
  "position",
  "unit",
  "type",
  "channel",
  "address",
  "colour",
  "purpose",
];

/** One fixture, as a row of the columns asked for and where it is. */
export function describeFixtures(
  plan: PlanDocument,
  rows: Row[],
  fields: string[] = DEFAULT_FIELDS,
) {
  const columns = toolColumns(plan);
  const layers = new Map(plan.layers.map((layer) => [layer.id, layer.name]));
  const wanted = fields.map((key) => {
    const column = columns.find((column) => column.key === key);
    return { key, column };
  });
  return rows.map((row) => {
    const { fixture, position, type } = row;
    const out: Record<string, unknown> = { id: fixture.id };
    for (const { key, column } of wanted) {
      // The address and the paperwork of a fixture with several cells read as its label does.
      if (key === "address")
        out.address =
          (type?.cells ?? 1) > 1
            ? labelText(fixture, "address", plan)
            : addressText(fixture);
      else if (
        (key === "channel" ||
          key === "dimmer" ||
          key === "circuit" ||
          key === "colour") &&
        (type?.cells ?? 1) > 1
      )
        out[key] = labelText(fixture, key, plan);
      // Where it is comes as numbers, below, whether asked for or not.
      else if (column && !PLACE_COLUMNS.some((place) => place.key === key))
        out[key] = column.value(row);
    }
    out.layer = layers.get(fixture.layerId) ?? "";
    out.x = fixture.at.x;
    out.y = fixture.at.y;
    if (position && position.path.length > 1)
      out.alongMm = Math.round(distanceAlong(position, fixture));
    // Its own height, or its position's if it has none.
    const height = fixture.z ?? position?.z ?? null;
    if (height !== null) out.heightMm = height;
    out.facing = facingText(fixture.rotation);
    if (fixture.focus) out.focusAt = fixture.focus;
    if (!fixture.inUse) out.spare = true;
    if (fixture.address !== null) out.addresses = footprint(row);
    return out;
  });
}
