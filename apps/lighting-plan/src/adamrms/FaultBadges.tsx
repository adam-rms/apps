import type { PlanDocument } from "../model";
import { fixturePlace, positionsById, type Layout } from "../canvas/layout";
import { PlanText } from "../canvas/PlanDrawing";
import type { Fault } from "./faults";

/**
 * A mark on the drawing beside each fixture whose asset has an open maintenance job: red if a job
 * stops the asset going out, yellow if not. It's for the screen only, so it isn't part of the
 * printed plan. Draw it in the plan's own frame, over the plan.
 */
export function FaultBadges({
  plan,
  layout,
  faults,
  sizeMm,
}: {
  plan: PlanDocument;
  layout: Layout;
  faults: ReadonlyMap<string, Fault[]>;
  /** The mark's width in the plan's millimetres, such as 16 screen pixels' worth. */
  sizeMm: number;
}) {
  if (!faults.size) return null;
  const positions = positionsById(plan);
  const hidden = new Set(
    plan.layers.filter((layer) => !layer.visible).map((layer) => layer.id),
  );
  const r = sizeMm / 2;
  return (
    <g pointerEvents="none">
      {plan.fixtures.map((fixture) => {
        const jobs = faults.get(fixture.id);
        if (!jobs || hidden.has(fixture.layerId)) return null;
        const { at } = fixturePlace(fixture, layout, positions);
        // Up and to the right of the hanging point, clear of most symbols' centres.
        const centre = { x: at.x + r * 1.4, y: at.y + r * 1.4 };
        const blocks = jobs.some((job) => job.blocks);
        return (
          <g key={fixture.id} data-fault={fixture.id}>
            <title>
              {jobs.map((job) => `#${job.number} ${job.title}`).join(", ")}
            </title>
            <circle
              cx={centre.x}
              cy={centre.y}
              r={r}
              fill={blocks ? "#fa5252" : "#fab005"}
              stroke="#ffffff"
              strokeWidth={r * 0.2}
            />
            <PlanText
              at={{ x: centre.x, y: centre.y - r * 0.5 }}
              size={r * 1.4}
              bold
              colour={blocks ? "#ffffff" : "#000000"}
            >
              !
            </PlanText>
          </g>
        );
      })}
    </g>
  );
}
