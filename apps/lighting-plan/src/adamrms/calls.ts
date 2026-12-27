// The AdamRMS functions the editor calls through the page bridge, each as the member using the
// page. A function is listed in app.json when it's first used here. `can` says whether this member
// may call one, so a part of the editor can hide what they can't do.
import type { PlanDocument } from "../model";
import { adamrms } from "../bridge";
import {
  compareWithStock,
  equipmentNeeded,
  type AssetTypeAvailability,
  type AssetTypeOption,
  type ProjectLine,
  type StockRow,
} from "./equipment";
import type { ScannedAsset } from "./rigCheck";
import {
  faultsByFixture,
  linkedAssetUuids,
  type Fault,
  type MaintenanceJob,
} from "./faults";

type FunctionKey =
  | "asset-types.list"
  | "assets.list"
  | "availability.check"
  | "project-lines.list"
  | "project-lines.add"
  | "maintenance-jobs.list";

const call = <T>(key: FunctionKey, input: unknown) =>
  adamrms().functions.call<T>(key, input);

/** Whether this member, and the App, may call a function. */
export const can = (key: FunctionKey) => !!adamrms().context.canCall[key];

/** The project the page is on, or null on a location's page. */
const projectUuid = () => {
  const { record } = adamrms().context;
  return record.type === "project" ? record.uuid : null;
};

const chunks = <T>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

/** Asset types whose name, manufacturer or category contains `search`: the first 50, by name. */
export async function searchAssetTypes(
  search: string,
): Promise<AssetTypeOption[]> {
  const { assetTypes } = await call<{ assetTypes: AssetTypeOption[] }>(
    "asset-types.list",
    { limit: 50, ...(search.trim() ? { search: search.trim() } : {}) },
  );
  return assetTypes.map(
    ({
      uuid,
      name,
      categoryName,
      manufacturerName,
      massMg,
      thumbnailUUID,
    }) => ({
      uuid,
      name,
      categoryName,
      manufacturerName,
      massMg,
      thumbnailUUID,
    }),
  );
}

/** One asset, for choosing which a fixture is. */
export interface AssetOption {
  uuid: string;
  /** Its asset ID, such as its barcode. */
  primaryID: string;
}

/** An asset type's assets whose asset ID or details contain `search`: the first 50. */
export async function searchAssets(
  assetTypeUuid: string,
  search: string,
): Promise<AssetOption[]> {
  const { assets } = await call<{ assets: AssetOption[] }>("assets.list", {
    assetTypeUUID: assetTypeUuid,
    limit: 50,
    ...(search.trim() ? { search: search.trim() } : {}),
  });
  return assets.map(({ uuid, primaryID }) => ({ uuid, primaryID }));
}

export interface PlanStock {
  rows: StockRow[];
  /** The dates availability is for, or null if the project has none, or the page is on a location. */
  period: { start: string; end: string | null } | null;
  /** Whether what's already on the project was read. Without it, `toAdd` is everything needed. */
  linesRead: boolean;
}

/**
 * What the plan needs beside the organisation's stock: how many of each asset type are free over
 * the project's dates, and how many the project already has.
 */
export async function loadPlanStock(plan: PlanDocument): Promise<PlanStock> {
  const equipment = equipmentNeeded(plan);
  const project = projectUuid();
  if (!equipment.rows.length)
    return { rows: [], period: null, linesRead: false };

  const availability: AssetTypeAvailability[] = [];
  let period: PlanStock["period"] = null;
  // The function takes 100 asset types at a time.
  for (const assetTypeUUIDs of chunks(
    equipment.rows.map((row) => row.assetTypeUuid),
    100,
  )) {
    const result = await call<{
      start: string | null;
      end: string | null;
      assetTypes: AssetTypeAvailability[];
    }>("availability.check", {
      assetTypeUUIDs,
      ...(project ? { projectUUID: project } : {}),
    });
    availability.push(...result.assetTypes);
    if (result.start) period = { start: result.start, end: result.end };
  }

  const linesRead = !!project && can("project-lines.list");
  const lines = linesRead ? await loadProjectLines(project) : [];
  return {
    rows: compareWithStock(equipment, availability, lines),
    period,
    linesRead,
  };
}

async function loadProjectLines(project: string): Promise<ProjectLine[]> {
  const { lines } = await call<{ lines: ProjectLine[] }>("project-lines.list", {
    projectUUID: project,
    // The plan is this project's, so what its sub-projects have doesn't count towards it.
    includeSubProjects: false,
  });
  return lines;
}

/** The asset IDs of these assets, by UUID. Ones that have gone are left out. */
export async function loadAssetIds(
  assetUuids: string[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const uuids of chunks(assetUuids, 100)) {
    const { assets } = await call<{ assets: AssetOption[] }>("assets.list", {
      uuids,
      limit: 100,
      includeArchived: true,
    });
    for (const asset of assets) ids.set(asset.uuid, asset.primaryID);
  }
  return ids;
}

/**
 * The asset with exactly this asset ID, such as one read from its label, or null if there's none.
 * Any of an asset's IDs counts, not only the one shown in lists.
 */
export async function findAssetById(
  assetId: string,
): Promise<ScannedAsset | null> {
  const wanted = assetId.trim().toLowerCase();
  if (!wanted) return null;
  const { assets } = await call<{
    assets: (ScannedAsset & { identifiers: { value: string }[] })[];
  }>("assets.list", { search: assetId.trim(), limit: 50 });
  const asset = assets.find(
    (found) =>
      found.primaryID.toLowerCase() === wanted ||
      found.identifiers.some((id) => id.value.toLowerCase() === wanted),
  );
  return asset
    ? {
        uuid: asset.uuid,
        primaryID: asset.primaryID,
        assetTypeUUID: asset.assetTypeUUID,
        assetTypeName: asset.assetTypeName,
      }
    : null;
}

/**
 * Asks the member to scan an asset's label with AdamRMS's own scanner. Resolves with what was
 * scanned, null if they closed the scanner, or "unavailable" where AdamRMS can't scan for an App
 * yet.
 */
export async function scanLabel(): Promise<string | null | "unavailable"> {
  try {
    const scanned = await adamrms().ui.scan();
    return scanned ? scanned.value : null;
  } catch {
    return "unavailable";
  }
}

/** One asset type to add to the project, and how many. */
export interface EquipmentToAdd {
  assetTypeUuid: string;
  quantity: number;
}

export interface AddEquipmentResult {
  /** How many of `toAdd` went on, in order. Less than all of them if one was refused. */
  added: number;
  /** Why it stopped, if it did. */
  error: unknown;
}

/**
 * Adds asset types to the project's lines. This changes the project, so call it only with what
 * the member has seen and confirmed. It stops at the first one AdamRMS refuses, leaving those
 * before it on the project.
 */
export async function addEquipmentToProject(
  toAdd: EquipmentToAdd[],
): Promise<AddEquipmentResult> {
  const project = projectUuid();
  if (!project) throw new Error("Equipment can only be added from a project");
  let added = 0;
  try {
    for (const { assetTypeUuid, quantity } of toAdd) {
      if (quantity < 1) continue;
      await call("project-lines.add", {
        projectUUID: project,
        kind: "ASSET_TYPE",
        assetTypeUUID: assetTypeUuid,
        quantity,
      });
      added++;
    }
  } catch (error) {
    return { added, error };
  }
  return { added, error: null };
}

/** The open maintenance jobs on the plan's fixtures that name their asset, by fixture id. */
export async function loadFaults(
  plan: PlanDocument,
): Promise<Map<string, Fault[]>> {
  const assets = linkedAssetUuids(plan);
  if (!assets.length) return new Map();
  const jobs: MaintenanceJob[] = [];
  let cursor: string | undefined;
  // Every open job, a page at a time, which is fewer calls than asking about each asset.
  for (let page = 0; page < 20; page++) {
    const result = await call<{
      jobs: MaintenanceJob[];
      nextCursor: string | null;
    }>("maintenance-jobs.list", {
      state: "OPEN",
      limit: 100,
      ...(cursor ? { cursor } : {}),
    });
    jobs.push(...result.jobs);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return faultsByFixture(plan, jobs);
}
