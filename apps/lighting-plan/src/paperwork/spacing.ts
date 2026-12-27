// Checks that the lights on a position have room: none drawn through another at its real size,
// and none hung closer to the next than the plan's smallest spacing. It judges where things
// really are, the scaled layout, since the schematic one spreads them out to read.
import { add, distance, pathBounds, rotate } from "../canvas/geometry";
import type { PlanDocument, Point } from "../model";
import type { Issue } from "./checks";
import { round } from "./checks";
import { planRows, type Row } from "./rows";

/** Whether two boxes, each given by its four corners in order, overlap. Touching doesn't count. */
export function boxesOverlap(a: Point[], b: Point[]): boolean {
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

/** The box round a fixture's symbol at its real size, turned as the fixture is. */
function body({ fixture, type }: Row): Point[] | null {
  const box = type ? pathBounds(type.symbol.path) : null;
  if (!box || box.x1 <= box.x0 || box.y1 <= box.y0) return null;
  return [
    { x: box.x0, y: box.y0 },
    { x: box.x1, y: box.y0 },
    { x: box.x1, y: box.y1 },
    { x: box.x0, y: box.y1 },
  ].map((corner) => add(fixture.at, rotate(corner, fixture.rotation)));
}

const describe = ({ fixture, type }: Row) =>
  `${fixture.unit ? `unit ${fixture.unit}` : "a fixture"}${type ? ` (${type.shortName || type.name})` : ""}`;

/**
 * Pairs of fixtures on the same position that overlap, or whose hanging points are closer than
 * `page.minFixtureSpacingMm`. Fixtures at different heights, such as up a boom, aren't compared.
 */
export function checkSpacing(plan: PlanDocument): Issue[] {
  const issues: Issue[] = [];
  const minimum = plan.page.minFixtureSpacingMm;
  const byPosition = new Map<string, Row[]>();
  for (const row of planRows(plan)) {
    if (!row.position) continue;
    if (!byPosition.has(row.position.id)) byPosition.set(row.position.id, []);
    byPosition.get(row.position.id)!.push(row);
  }
  for (const rows of byPosition.values()) {
    const hung = rows.map((row) => ({ row, body: body(row) }));
    for (let i = 0; i < hung.length; i++)
      for (let j = i + 1; j < hung.length; j++) {
        const [a, b] = [hung[i], hung[j]];
        const [za, zb] = [a.row.fixture.z, b.row.fixture.z];
        if (za !== null && zb !== null && za !== zb) continue;
        const apart = distance(a.row.fixture.at, b.row.fixture.at);
        const overlapping =
          a.body && b.body ? boxesOverlap(a.body, b.body) : apart === 0;
        if (!overlapping && apart >= minimum) continue;
        const pair = `${describe(a.row)} and ${describe(b.row)}`;
        const name = a.row.position!.name || "a position";
        issues.push({
          kind: overlapping ? "FIXTURES_OVERLAP" : "FIXTURES_TOO_CLOSE",
          level: "warning",
          message: overlapping
            ? `On ${name}, ${pair} overlap at their real size. Their hanging points are ${round(apart)} mm apart.`
            : `On ${name}, ${pair} hang ${round(apart)} mm apart. The smallest spacing is set to ${minimum} mm.`,
          fixtureIds: [a.row.fixture.id, b.row.fixture.id],
          onPlan: true,
        });
      }
  }
  return issues;
}

/** The ids of the fixtures a spacing warning is about, for the drawing to mark. */
export const crowdedFixtureIds = (plan: PlanDocument): Set<string> =>
  new Set(checkSpacing(plan).flatMap((issue) => issue.fixtureIds));
