// Where the planner keeps things in AdamRMS, all through the page bridge:
//
// - Each plan is a JSON file on the project (`PLAN_FORMAT`), so it sits with the project's other
//   files and goes wherever the project goes.
// - A floor plan is two files on a location: the image, and a JSON file with its scale
//   (`FLOOR_PLAN_FORMAT`). A project's plans draw on its venue's floor plan.
// - Which asset type is which Tour Stage part is the App's own data (`parts`), shared by the
//   organisation. What's owned is the stock of those asset types.
// - Grid size and "plan beyond our stock" are each member's own settings (`prefs`).
import type { Plan, Venue } from "./types";
import { CATALOGUE } from "./catalogue";
import { adamrms, AdamRMSError, type PageFile } from "./bridge";

export const PLAN_FORMAT = "adamrms-stage-plan";
export const FLOOR_PLAN_FORMAT = "adamrms-floor-plan";
const VERSION = 1;

const encode = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;
const decode = (data: ArrayBuffer) =>
  JSON.parse(new TextDecoder().decode(data));
const isJson = (file: PageFile) =>
  file.extension === "json" || file.mimeType === "application/json";

// --- Plans ---

/** Where a plan is kept: its file and the version last read or written. */
export interface PlanFile {
  fileUuid: string;
  version: number;
}

export interface LoadedPlan {
  plan: Plan;
  file: PlanFile;
}

function readPlan(raw: unknown): Plan | null {
  const data = raw as { format?: unknown; plan?: Partial<Plan> };
  if (data?.format !== PLAN_FORMAT || !data.plan) return null;
  const pl = data.plan;
  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    id: String(pl.id),
    name: String(pl.name ?? "Plan"),
    notes: String(pl.notes ?? ""),
    venueId: pl.venueId ? String(pl.venueId) : null,
    audience: pl.audience ?? "top",
    platforms: arr(pl.platforms),
    rails: arr(pl.rails),
    stairs: arr(pl.stairs),
  };
}

/** The plans this App has saved on the project, oldest first. */
export async function loadPlans(): Promise<LoadedPlan[]> {
  const { files } = await adamrms().files.list({ mine: true });
  const loaded = await Promise.all(
    files.filter(isJson).map(async (file) => {
      const { data } = await adamrms().files.get(file.uuid);
      try {
        const plan = readPlan(decode(data));
        return plan
          ? { plan, file: { fileUuid: file.uuid, version: file.version } }
          : null;
      } catch {
        return null;
      }
    }),
  );
  return loaded.filter((x): x is LoadedPlan => x !== null);
}

/**
 * Saves a plan as a file on the project. A plan already saved is replaced only if nobody has
 * changed it since `file.version`; otherwise this throws an AdamRMSError with code CONFLICT.
 */
export async function savePlan(
  plan: Plan,
  file: PlanFile | null,
): Promise<PlanFile> {
  const { file: saved } = await adamrms().files.put({
    name: `${plan.name}.json`,
    contentType: "application/json",
    data: encode({ format: PLAN_FORMAT, version: VERSION, plan }),
    ...(file ? { fileUuid: file.fileUuid, ifVersion: file.version } : {}),
  });
  return { fileUuid: saved.uuid, version: saved.version };
}

export async function deletePlanFile(file: PlanFile) {
  await adamrms().files.delete(file.fileUuid, { ifVersion: file.version });
}

// --- Floor plans ---

export interface FloorPlanRecord {
  /** The image file, on the same location. */
  imageFileUuid: string;
  width: number;
  height: number;
  cmPerPx: number | null;
  scaleLine?: Venue["scaleLine"];
}

export interface LoadedFloorPlan {
  record: FloorPlanRecord;
  /** The JSON file holding `record`. */
  file: PlanFile;
  /** The image, as an object URL. */
  image: string;
}

/** A location's floor plan, from its own page (`on` unset) or a project's (`on: "venue"`). */
export async function loadFloorPlan(
  on?: "venue",
): Promise<LoadedFloorPlan | null> {
  let files: PageFile[];
  try {
    ({ files } = await adamrms().files.list(on ? { on } : {}));
  } catch (error) {
    // No venue, or the member can't see it.
    if (
      error instanceof AdamRMSError &&
      (error.code === "NOT_FOUND" || error.code === "PERMISSION_DENIED")
    )
      return null;
    throw error;
  }
  // Only files an App added: people's own JSON files on the location aren't floor plans.
  for (const file of files.filter((f) => isJson(f) && f.appInstallationUUID)) {
    const { data } = await adamrms().files.get(file.uuid, on ? { on } : {});
    let raw: { format?: unknown; floorPlan?: FloorPlanRecord };
    try {
      raw = decode(data);
    } catch {
      continue;
    }
    if (raw?.format !== FLOOR_PLAN_FORMAT || !raw.floorPlan) continue;
    const image = files.find((f) => f.uuid === raw.floorPlan!.imageFileUuid);
    if (!image) continue;
    const { data: bytes } = await adamrms().files.get(
      image.uuid,
      on ? { on } : {},
    );
    return {
      record: raw.floorPlan,
      file: { fileUuid: file.uuid, version: file.version },
      image: URL.createObjectURL(
        new Blob([bytes], { type: image.mimeType ?? "image/png" }),
      ),
    };
  }
  return null;
}

export async function saveFloorPlanRecord(
  record: FloorPlanRecord,
  file: PlanFile | null,
): Promise<PlanFile> {
  const { file: saved } = await adamrms().files.put({
    name: "Floor plan.json",
    contentType: "application/json",
    data: encode({
      format: FLOOR_PLAN_FORMAT,
      version: VERSION,
      floorPlan: record,
    }),
    ...(file ? { fileUuid: file.fileUuid, ifVersion: file.version } : {}),
  });
  return { fileUuid: saved.uuid, version: saved.version };
}

export async function saveFloorPlanImage(blob: Blob): Promise<string> {
  const extension = blob.type === "image/jpeg" ? "jpg" : "png";
  const { file } = await adamrms().files.put({
    name: `Floor plan.${extension}`,
    contentType: blob.type,
    data: await blob.arrayBuffer(),
  });
  return file.uuid;
}

export async function deleteFloorPlan(loaded: LoadedFloorPlan) {
  await adamrms().files.delete(loaded.file.fileUuid);
  await adamrms()
    .files.delete(loaded.record.imageFileUuid)
    .catch(() => undefined);
}

// --- Parts: which asset type is which part ---

/** Catalogue item number → asset type UUID. */
export type PartMap = Record<string, string>;

export interface Parts {
  map: PartMap;
  version: number | null;
}

export async function loadParts(): Promise<Parts> {
  const stored = await adamrms().storage.app.get<PartMap>("parts");
  const map: PartMap = {};
  for (const [no, uuid] of Object.entries(stored.value ?? {}))
    if (CATALOGUE.some((item) => item.no === no) && typeof uuid === "string")
      map[no] = uuid;
  return { map, version: stored.version };
}

export async function saveParts(parts: Parts): Promise<Parts> {
  const { version } = await adamrms().storage.app.put("parts", parts.map, {
    ifVersion: parts.version,
  });
  return { map: parts.map, version };
}

export interface AssetTypeOption {
  uuid: string;
  name: string;
  categoryName: string | null;
  thumbnailUUID: string | null;
}

/** The organisation's asset types, for choosing which is which part. */
export async function loadAssetTypes(): Promise<AssetTypeOption[]> {
  const types: AssetTypeOption[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const result = await adamrms().functions.call<{
      assetTypes: AssetTypeOption[];
      nextCursor: string | null;
    }>("asset-types.list", { limit: 100, ...(cursor ? { cursor } : {}) });
    types.push(
      ...result.assetTypes.map(
        ({ uuid, name, categoryName, thumbnailUUID }) => ({
          uuid,
          name,
          categoryName,
          thumbnailUUID,
        }),
      ),
    );
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return types;
}

export interface Stock {
  /** Pieces owned of each part, from the stock of its asset type. */
  owned: Record<string, number>;
  /** Pieces not booked elsewhere during the project, where the project has dates. */
  free: Record<string, number> | null;
}

/** What the organisation owns of each mapped part, and what's free for the project. */
export async function loadStock(
  map: PartMap,
  projectUUID: string | null,
): Promise<Stock> {
  const uuids = [...new Set(Object.values(map))];
  if (!uuids.length) return { owned: {}, free: null };
  const result = await adamrms().functions.call<{
    start: string | null;
    assetTypes: { assetTypeUUID: string; total: number; booked: number }[];
  }>("availability.check", {
    assetTypeUUIDs: uuids.slice(0, 100),
    ...(projectUUID ? { projectUUID } : {}),
  });
  const byType = new Map(result.assetTypes.map((t) => [t.assetTypeUUID, t]));
  const owned: Record<string, number> = {};
  const free: Record<string, number> = {};
  for (const [no, uuid] of Object.entries(map)) {
    const type = byType.get(uuid);
    owned[no] = type?.total ?? 0;
    free[no] = Math.max(0, (type?.total ?? 0) - (type?.booked ?? 0));
  }
  return { owned, free: result.start ? free : null };
}

// --- Each member's own settings ---

export interface Prefs {
  gridCm: number;
  allowOverInventory: boolean;
  seenHelp: boolean;
}

const DEFAULT_PREFS: Prefs = {
  gridCm: 50,
  allowOverInventory: false,
  seenHelp: false,
};

export async function loadPrefs(): Promise<Prefs> {
  const stored = await adamrms().storage.member.get<Partial<Prefs>>("prefs");
  return { ...DEFAULT_PREFS, ...(stored.value ?? {}) };
}

export async function savePrefs(prefs: Prefs) {
  await adamrms().storage.member.put("prefs", prefs);
}
