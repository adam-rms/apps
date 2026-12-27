import { useEffect, useState } from "react";
import type { PlanDocument } from "../model";
import { can, loadFaults } from "./calls";
import { linkedAssetUuids, type Fault } from "./faults";

const NONE: ReadonlyMap<string, Fault[]> = new Map();

/**
 * The open maintenance jobs on the plan's fixtures that name their asset, by fixture id. Read
 * again when a fixture's asset changes. Empty for a member who can't see maintenance jobs, and
 * if they can't be read: the plan works without them.
 */
export function useFaults(plan: PlanDocument): ReadonlyMap<string, Fault[]> {
  const [faults, setFaults] = useState(NONE);
  // Which fixture is which asset: all that the faults depend on.
  const links = plan.fixtures
    .map((fixture) =>
      fixture.assetUuid ? `${fixture.id}:${fixture.assetUuid}` : "",
    )
    .join(",");
  useEffect(() => {
    if (!can("maintenance-jobs.list") || !linkedAssetUuids(plan).length) {
      setFaults(NONE);
      return;
    }
    let current = true;
    loadFaults(plan).then(
      (loaded) => current && setFaults(loaded),
      () => current && setFaults(NONE),
    );
    return () => {
      current = false;
    };
  }, [links]);
  return faults;
}
