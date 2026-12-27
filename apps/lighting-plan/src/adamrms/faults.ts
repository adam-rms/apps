// Open maintenance jobs on the assets a plan's fixtures are. Pure: calls.ts fetches the jobs.
import type { PlanDocument } from "../model";

/** An open maintenance job, as far as the plan shows it. */
export interface MaintenanceJob {
  uuid: string;
  number: number;
  title: string;
  priority: { name: string };
  /** While it's open, its assets can't be booked onto projects. */
  blockAssets: boolean;
  assets: { assetUUID: string; released: boolean }[];
}

/** One open job on one fixture's asset. */
export interface Fault {
  jobUuid: string;
  number: number;
  title: string;
  priority: string;
  /** The job stops the asset going out. */
  blocks: boolean;
}

/** The open jobs on each fixture that names its asset, by fixture id. Fixtures with none are left out. */
export function faultsByFixture(
  plan: PlanDocument,
  jobs: MaintenanceJob[],
): Map<string, Fault[]> {
  const byAsset = new Map<string, Fault[]>();
  for (const job of jobs)
    for (const asset of job.assets) {
      // Released: the job's warning was lifted from this asset early, such as once it was fixed.
      if (asset.released) continue;
      const faults = byAsset.get(asset.assetUUID) ?? [];
      faults.push({
        jobUuid: job.uuid,
        number: job.number,
        title: job.title,
        priority: job.priority.name,
        blocks: job.blockAssets,
      });
      byAsset.set(asset.assetUUID, faults);
    }
  const byFixture = new Map<string, Fault[]>();
  for (const fixture of plan.fixtures) {
    const faults = fixture.assetUuid && byAsset.get(fixture.assetUuid);
    if (faults) byFixture.set(fixture.id, faults);
  }
  return byFixture;
}

/** The assets the plan's fixtures name. */
export const linkedAssetUuids = (plan: PlanDocument) => [
  ...new Set(
    plan.fixtures.flatMap((fixture) =>
      fixture.assetUuid ? [fixture.assetUuid] : [],
    ),
  ),
];
