// Starting a project's plan from one of its venue's, such as the house rig.
import { uid, type PlanDocument } from "../model";

/**
 * A copy of a venue's plan for a project to work on. Everything drawn comes across, with its
 * links to stock, and every fixture is marked as the venue's own, so it isn't counted as equipment
 * the project needs. What belonged to the venue's own issue of the plan doesn't: its revision and
 * date. Pictures under the plan stay where they are, on the venue, and are read from there.
 */
export function planFromVenuePlan(
  venuePlan: PlanDocument,
  name: string,
): PlanDocument {
  const plan = structuredClone(venuePlan);
  return {
    ...plan,
    id: uid(),
    name,
    info: {
      ...plan.info,
      venue: plan.info.venue || venuePlan.name,
      revision: "",
      date: "",
    },
    page: {
      ...plan.page,
      // The logo is a file on the venue, which a project's title block can't point at.
      titleBlock: { ...plan.page.titleBlock, logoFileUuid: null },
    },
    fixtures: plan.fixtures.map((fixture) => ({
      ...fixture,
      venueOwned: true,
    })),
    // Whatever the venue's plan called its own record, from a project its files are the venue's.
    backdrops: plan.backdrops.map((backdrop) => ({
      ...backdrop,
      file: { ...backdrop.file, on: "venue" as const },
    })),
  };
}
