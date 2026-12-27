// Checks on how the printed sheet reads: text that's too small, text written over other text
// and text that runs off the sheet. It asks the canvas where each text is drawn, so it checks
// the places the drawing uses, in the layout that prints.
import { sheet } from "../canvas/layout";
import { planTexts, textCorners, type PlanTextItem } from "../canvas/texts";
import type { PlanDocument, Point } from "../model";
import type { Issue } from "./checks";
import { COLUMNS } from "./rows";

/** Whether two boxes, each given by its four corners in order, overlap. */
function overlap(a: Point[], b: Point[]): boolean {
  for (const box of [a, b])
    for (let i = 0; i < 2; i++) {
      const axis = { x: box[i + 1].x - box[i].x, y: box[i + 1].y - box[i].y };
      const span = (corners: Point[]) => {
        const along = corners.map((p) => p.x * axis.x + p.y * axis.y);
        return [Math.min(...along), Math.max(...along)];
      };
      const [aMin, aMax] = span(a);
      const [bMin, bMax] = span(b);
      if (aMax <= bMin || bMax <= aMin) return false;
    }
  return true;
}

/** A box drawn in a little towards its middle, so texts that only touch aren't called overlapping. */
function shrink(corners: Point[], by: number): Point[] {
  const middle = {
    x: (corners[0].x + corners[2].x) / 2,
    y: (corners[0].y + corners[2].y) / 2,
  };
  return corners.map((corner) => ({
    x: middle.x + (corner.x - middle.x) * (1 - by),
    y: middle.y + (corner.y - middle.y) * (1 - by),
  }));
}

const quote = (text: string) => {
  const line = text.split("\n")[0];
  return `"${line.length > 30 ? `${line.slice(0, 30)}…` : line}"`;
};

export function checkReadability(plan: PlanDocument): Issue[] {
  const layout = plan.page.layout;
  const texts = planTexts(plan, layout, { print: true });
  const issues: Issue[] = [];
  const fixtures = new Map(plan.fixtures.map((f) => [f.id, f]));
  const positions = new Map(plan.positions.map((p) => [p.id, p]));
  const types = new Map(plan.fixtureTypes.map((t) => [t.id, t]));

  /** A few words saying which text is meant. */
  const name = (item: PlanTextItem) => {
    if (item.kind === "note") return `the note ${quote(item.text)}`;
    if (item.kind === "position-name") return `the name of ${item.text}`;
    const fixture = fixtures.get(item.ownerId)!;
    const position = fixture.positionId
      ? positions.get(fixture.positionId)
      : undefined;
    const field =
      COLUMNS.find(
        (column) => column.key === item.field,
      )?.label.toLowerCase() ?? item.field;
    const where = position?.name
      ? ` on ${position!.name}${fixture.unit ? ` unit ${fixture.unit}` : ""}`
      : "";
    return `the ${field} ${quote(item.text)}${where}`;
  };
  const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

  // Too small. A label's size is its fixture type's, so one line covers every fixture of the type.
  const minimum = plan.page.minTextPaperMm;
  const small = new Map<string, { message: string; ids: Set<string> }>();
  for (const item of texts) {
    if (item.sizePaperMm >= minimum) continue;
    const size = `${item.sizePaperMm} mm`;
    const type =
      item.kind === "label"
        ? types.get(fixtures.get(item.ownerId)!.typeId)
        : undefined;
    const [key, message] =
      item.kind === "label"
        ? [
            `${type?.id}\n${item.field}`,
            `${sentence(COLUMNS.find((column) => column.key === item.field)?.label ?? item.field!)} labels on ${type?.name ?? "a fixture type"} are ${size} high on paper.`,
          ]
        : [
            `${item.kind}\n${item.ownerId}`,
            `${sentence(name(item))} is ${size} high on paper.`,
          ];
    if (!small.has(key)) small.set(key, { message, ids: new Set() });
    small.get(key)!.ids.add(item.ownerId);
  }
  for (const { message, ids } of small.values())
    issues.push({
      kind: "TEXT_TOO_SMALL",
      level: "warning",
      message: `${message} The smallest that reads is set to ${minimum} mm.`,
      fixtureIds: [...ids],
      onPlan: true,
    });

  // Overlapping. Texts are sorted by their left edge, so each is only compared with those that
  // start before it ends.
  const boxes = texts
    .map((item) => {
      const corners = shrink(textCorners(item), 0.1);
      const xs = corners.map((corner) => corner.x);
      return { item, corners, left: Math.min(...xs), right: Math.max(...xs) };
    })
    .sort((a, b) => a.left - b.left);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      if (b.left >= a.right) break;
      if (!overlap(a.corners, b.corners)) continue;
      issues.push({
        kind: "TEXT_OVERLAP",
        level: "warning",
        message: `${sentence(name(a.item))} is written over ${name(b.item)}.`,
        fixtureIds: [...new Set([a.item.ownerId, b.item.ownerId])],
        onPlan: true,
      });
    }

  // Off the sheet, or in its margin.
  const { centre, widthMm, heightMm, scale } = sheet(plan, layout);
  const margin = plan.page.marginPaperMm * scale;
  const off = texts.filter((item) =>
    textCorners(item).some(
      (corner) =>
        Math.abs(corner.x - centre.x) > widthMm / 2 - margin ||
        Math.abs(corner.y - centre.y) > heightMm / 2 - margin,
    ),
  );
  for (const item of off.slice(0, 20))
    issues.push({
      kind: "TEXT_OFF_SHEET",
      level: "warning",
      message: `${sentence(name(item))} runs off the printed sheet.`,
      fixtureIds: [item.ownerId],
      onPlan: true,
    });
  if (off.length > 20)
    issues.push({
      kind: "TEXT_OFF_SHEET",
      level: "warning",
      message: `${off.length - 20} more pieces of text run off the printed sheet. The sheet's size, scale or centre may need changing.`,
      fixtureIds: [...new Set(off.slice(20).map((item) => item.ownerId))],
      onPlan: true,
    });

  return issues;
}
