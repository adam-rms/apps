// Where the editor keeps plans in AdamRMS, through the page bridge: each plan is a JSON file
// (src/model) on the record the page is on. A project holds the plans for a show. A location
// holds its venue's plans, such as its house rig, which a project's plan can start from.
import {
  planProblem,
  readPlan,
  uid,
  writePlan,
  type PlanDocument,
} from "./model";
import { adamrms, AdamRMSError, type PageFile } from "./bridge";

const encode = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;
const decode = (data: ArrayBuffer) =>
  JSON.parse(new TextDecoder().decode(data));
const isJson = (file: PageFile) =>
  file.extension === "json" || file.mimeType === "application/json";

/** Where a plan is kept: its file and the version last read or written. */
export interface PlanFile {
  fileUuid: string;
  version: number;
}

export interface LoadedPlan {
  plan: PlanDocument;
  file: PlanFile;
}

/** A plan's file that couldn't be opened, to tell the member about instead of hiding it. */
export interface UnreadablePlan {
  name: string;
  /** NEWER_VERSION: saved by a later version of the App. INVALID: damaged, or it couldn't be fetched. */
  reason: "NEWER_VERSION" | "INVALID";
}

/**
 * The plans saved on the page's record, oldest first, or with `on: "venue"` those on a project's
 * venue. Files that aren't plans are left out. A plan that can't be opened is left out too, and
 * added to `unreadable` if that's given.
 */
export async function loadPlans(
  on?: "venue",
  unreadable?: UnreadablePlan[],
): Promise<LoadedPlan[]> {
  let files: PageFile[];
  try {
    ({ files } = await adamrms().files.list(on ? { on } : { mine: true }));
  } catch (error) {
    // No venue, or the member can't see it.
    if (
      on &&
      error instanceof AdamRMSError &&
      (error.code === "NOT_FOUND" || error.code === "PERMISSION_DENIED")
    )
      return [];
    throw error;
  }
  const loaded = await Promise.all(
    // On a venue, only files an App added: people's own JSON files aren't plans.
    files
      .filter((file) => isJson(file) && file.appInstallationUUID)
      .map(async (file) => {
        let result: ReturnType<typeof readPlan>;
        try {
          // One file that can't be fetched or read doesn't hide the others.
          const { data } = await adamrms().files.get(
            file.uuid,
            on ? { on } : {},
          );
          result = readPlan(decode(data));
        } catch {
          result = { ok: false, reason: "INVALID" };
        }
        if (result.ok)
          return {
            plan: result.plan,
            file: { fileUuid: file.uuid, version: file.version },
          };
        if (result.reason !== "NOT_A_PLAN")
          unreadable?.push({ name: file.name, reason: result.reason });
        return null;
      }),
  );
  return loaded.filter((x): x is LoadedPlan => x !== null);
}

/** Reads one plan again as it's saved now, or null if its file is no longer a plan. */
export async function loadPlan(fileUuid: string): Promise<LoadedPlan | null> {
  const { file, data } = await adamrms().files.get(fileUuid);
  const result = readPlan(decode(data));
  return result.ok
    ? { plan: result.plan, file: { fileUuid, version: file.version } }
    : null;
}

/** Thrown instead of saving a plan that couldn't be opened again. Its message says what to change. */
export class PlanInvalidError extends Error {}

/**
 * Saves a plan as a file on the page's record. A plan already saved is replaced only if nobody has
 * changed it since `file.version`; otherwise this throws an AdamRMSError with code CONFLICT. A
 * plan that couldn't be read back is never written: this throws a PlanInvalidError.
 */
export async function savePlan(
  plan: PlanDocument,
  file: PlanFile | null,
): Promise<PlanFile> {
  const problem = planProblem(plan);
  if (problem) throw new PlanInvalidError(problem);
  const { file: saved } = await adamrms().files.put({
    name: `${plan.name}.json`,
    contentType: "application/json",
    data: encode(writePlan(plan)),
    ...(file ? { fileUuid: file.fileUuid, ifVersion: file.version } : {}),
  });
  return { fileUuid: saved.uuid, version: saved.version };
}

/**
 * Saves a picture, given as base64, as a file on the page's record, and gives the file's UUID
 * for a backdrop to point to.
 */
export async function savePicture(
  name: string,
  type: string,
  base64: string,
): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const { file } = await adamrms().files.put({
    name: `${name}.${type}`,
    contentType: `image/${type === "jpg" ? "jpeg" : type}`,
    data: bytes.buffer as ArrayBuffer,
  });
  return file.uuid;
}

/** Saves a plan under a new name. Refused with CONFLICT if it was changed since it was read. */
export async function renamePlan(
  loaded: LoadedPlan,
  name: string,
): Promise<LoadedPlan> {
  const plan = { ...loaded.plan, name };
  return { plan, file: await savePlan(plan, loaded.file) };
}

/** Saves a copy of a plan as a new plan on the page's record. The copy shares the plan's pictures. */
export async function duplicatePlan(
  loaded: LoadedPlan,
  name: string,
): Promise<LoadedPlan> {
  const plan = { ...loaded.plan, id: uid(), name };
  return { plan, file: await savePlan(plan, null) };
}

/** A name for a copy of a plan that no plan in `taken` has, and that fits a plan's name. */
export function copyName(name: string, taken: string[]): string {
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? " (copy)" : ` (copy ${n})`;
    const candidate = name.slice(0, 200 - suffix.length) + suffix;
    if (!taken.includes(candidate)) return candidate;
  }
}

/** The files on the page's record that only this plan draws: its backdrops and title block logo. */
export function ownPictures(
  plan: PlanDocument,
  others: PlanDocument[],
): string[] {
  const pictures = (p: PlanDocument) => [
    ...p.backdrops
      .filter((backdrop) => backdrop.file.on === "project")
      .map((backdrop) => backdrop.file.fileUuid),
    ...(p.page.titleBlock.logoFileUuid ? [p.page.titleBlock.logoFileUuid] : []),
    ...p.sheets.flatMap((sheet) =>
      sheet.page.titleBlock.logoFileUuid
        ? [sheet.page.titleBlock.logoFileUuid]
        : [],
    ),
  ];
  const shared = new Set(others.flatMap(pictures));
  return [...new Set(pictures(plan))].filter((uuid) => !shared.has(uuid));
}

/**
 * Deletes a plan's file, which AdamRMS moves to its trash. Refused with CONFLICT if the plan was
 * changed since it was read. `pictures` are files only this plan draws (ownPictures), deleted
 * with it: one that can't be deleted is left where it is.
 */
export async function deletePlan(
  loaded: LoadedPlan,
  pictures: string[],
): Promise<void> {
  await adamrms().files.delete(loaded.file.fileUuid, {
    ifVersion: loaded.file.version,
  });
  await Promise.all(
    pictures.map((uuid) =>
      adamrms()
        .files.delete(uuid)
        .catch(() => undefined),
    ),
  );
}
