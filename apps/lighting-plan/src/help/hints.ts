// Which hint the drawing shows: for the tool in hand, or with Select, for what's selected.
import type { PlanDocument } from "../model";
import { SELECTION_HINTS, TOOL_HINTS } from "./text";

export function hintFor({
  tool,
  plan,
  selection,
  readOnly,
}: {
  tool: string;
  plan: PlanDocument;
  selection: string[];
  readOnly: boolean;
}): string | null {
  if (tool !== "select") return TOOL_HINTS[tool] ?? null;
  if (readOnly) return SELECTION_HINTS.readOnly;
  if (selection.length === 0) return TOOL_HINTS.select;
  if (selection.length > 1) return SELECTION_HINTS.several;
  const [id] = selection;
  if (plan.fixtures.some((f) => f.id === id)) return SELECTION_HINTS.fixture;
  if (plan.positions.some((p) => p.id === id)) return SELECTION_HINTS.position;
  if (plan.notes.some((n) => n.id === id)) return SELECTION_HINTS.note;
  if (plan.backdrops.some((b) => b.id === id)) return SELECTION_HINTS.backdrop;
  const shape = plan.shapes.find((s) => s.id === id);
  if (shape?.kind === "polyline") return SELECTION_HINTS.line;
  if (shape?.kind === "dimension") return SELECTION_HINTS.dimension;
  if (shape?.kind === "rectangle" || shape?.kind === "ellipse")
    return SELECTION_HINTS.sized;
  return null;
}

/** Whether a plan has nothing drawn on it yet. */
export const isEmpty = (plan: PlanDocument) =>
  plan.positions.length +
    plan.fixtures.length +
    plan.shapes.length +
    plan.notes.length +
    plan.backdrops.length ===
  0;
