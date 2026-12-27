// Where the editor keeps plans in AdamRMS, through the page bridge: each plan is a JSON file on
// the project (src/model), so it sits with the project's other files and goes wherever the
// project goes.
import { readPlan, writePlan, type PlanDocument } from "./model";
import { adamrms, type PageFile } from "./bridge";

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

/** The plans this App has saved on the project, oldest first. Files that aren't plans are left out. */
export async function loadPlans(): Promise<LoadedPlan[]> {
  const { files } = await adamrms().files.list({ mine: true });
  const loaded = await Promise.all(
    files.filter(isJson).map(async (file) => {
      const { data } = await adamrms().files.get(file.uuid);
      let result;
      try {
        result = readPlan(decode(data));
      } catch {
        return null;
      }
      return result.ok
        ? {
            plan: result.plan,
            file: { fileUuid: file.uuid, version: file.version },
          }
        : null;
    }),
  );
  return loaded.filter((x): x is LoadedPlan => x !== null);
}

/**
 * Saves a plan as a file on the project. A plan already saved is replaced only if nobody has
 * changed it since `file.version`; otherwise this throws an AdamRMSError with code CONFLICT.
 */
export async function savePlan(
  plan: PlanDocument,
  file: PlanFile | null,
): Promise<PlanFile> {
  const { file: saved } = await adamrms().files.put({
    name: `${plan.name}.json`,
    contentType: "application/json",
    data: encode(writePlan(plan)),
    ...(file ? { fileUuid: file.fileUuid, ifVersion: file.version } : {}),
  });
  return { fileUuid: saved.uuid, version: saved.version };
}
