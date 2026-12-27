// Making, reading and writing plan documents. Nothing here knows how a plan is drawn or stored.
import {
  PLAN_FORMAT,
  PLAN_VERSION,
  planDocumentSchema,
  type PlanDocument,
} from "./schema";

export const uid = () => crypto.randomUUID();

/** A plan with nothing on it but the layers most plans start with. */
export function newPlan(name: string): PlanDocument {
  return planDocumentSchema.parse({
    id: uid(),
    name,
    layers: [
      { id: uid(), name: "Venue" },
      { id: uid(), name: "Set" },
      { id: uid(), name: "Rig" },
    ],
  });
}

/** What's saved: the document, wrapped with the format's name and version. */
export function writePlan(plan: PlanDocument) {
  return { format: PLAN_FORMAT, version: PLAN_VERSION, plan };
}

/**
 * NOT_A_PLAN: some other file. NEWER_VERSION: saved by a later version of the App, so opening
 * it here could lose what this version doesn't know about. INVALID: a plan, but damaged.
 */
export type ReadPlanResult =
  | { ok: true; plan: PlanDocument }
  | { ok: false; reason: "NOT_A_PLAN" | "NEWER_VERSION" | "INVALID" };

/**
 * Reads what `writePlan` wrote. Fields a plan doesn't have get their defaults, and anything that
 * points at a layer or position that isn't there is put right, so the rest of the editor can
 * trust those ids.
 */
export function readPlan(raw: unknown): ReadPlanResult {
  const file = raw as { format?: unknown; version?: unknown; plan?: unknown };
  if (file?.format !== PLAN_FORMAT) return { ok: false, reason: "NOT_A_PLAN" };
  if (typeof file.version !== "number" || file.version > PLAN_VERSION)
    return { ok: false, reason: "NEWER_VERSION" };
  const parsed = planDocumentSchema.safeParse(file.plan);
  if (!parsed.success) return { ok: false, reason: "INVALID" };
  const plan = parsed.data;

  const layers = new Set(plan.layers.map((layer) => layer.id));
  const fallback = plan.layers[0].id;
  for (const list of [
    plan.positions,
    plan.fixtures,
    plan.shapes,
    plan.notes,
    plan.backdrops,
  ])
    for (const item of list)
      if (!layers.has(item.layerId)) item.layerId = fallback;

  const positions = new Set(plan.positions.map((position) => position.id));
  for (const fixture of plan.fixtures)
    if (fixture.positionId && !positions.has(fixture.positionId))
      fixture.positionId = null;

  // A dimension's end lets go of a thing that's gone, and stays where it last was.
  const things = new Set([
    ...positions,
    ...plan.fixtures.map((fixture) => fixture.id),
    ...plan.shapes.map((shape) => shape.id),
  ]);
  for (const shape of plan.shapes)
    if (shape.kind === "dimension") {
      if (shape.fromRef && !things.has(shape.fromRef.id)) shape.fromRef = null;
      if (shape.toRef && !things.has(shape.toRef.id)) shape.toRef = null;
    }

  // A fixture has no more cells than its type.
  const cells = new Map(plan.fixtureTypes.map((type) => [type.id, type.cells]));
  for (const fixture of plan.fixtures) {
    const others = (cells.get(fixture.typeId) ?? 1) - 1;
    if (fixture.otherCells.length > others)
      fixture.otherCells = fixture.otherCells.slice(0, others);
  }

  return { ok: true, plan };
}

const THINGS: Record<string, string> = {
  layers: "a layer",
  positions: "a position",
  fixtureTypes: "a fixture type",
  fixtures: "a fixture",
  shapes: "a shape",
  notes: "a note",
  backdrops: "a picture",
  sheets: "a sheet",
  page: "the page setup",
  info: "the title block",
};

/**
 * Why a plan can't be saved, in words for the member, or null if it can. A plan that `readPlan`
 * would refuse is never written, so what's saved can always be opened again.
 */
export function planProblem(plan: PlanDocument): string | null {
  const parsed = planDocumentSchema.safeParse(plan);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const thing = THINGS[String(issue.path[0])] ?? "the plan";
  const names = issue.path.filter((part) => typeof part === "string");
  const what =
    names.length > 1 ? `The "${String(names.at(-1))}" of ${thing}` : "The plan";
  const why =
    issue.code === "too_big" && issue.origin === "string"
      ? `is longer than ${issue.maximum} characters`
      : issue.code === "too_big" && issue.origin === "array"
        ? `has more than ${issue.maximum} of these: ${String(names.at(-1))}`
        : issue.code === "too_big"
          ? `is more than ${issue.maximum}`
          : issue.code === "too_small"
            ? `is less than ${issue.minimum}`
            : "isn't something a plan can hold";
  return `${what} ${why}. Change it, or undo, and the plan saves again.`;
}
