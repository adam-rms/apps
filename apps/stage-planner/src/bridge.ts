// The AdamRMS App page bridge (@adam-rms/app-bridge). Everything the planner keeps goes through
// it: a page has no network and no browser storage.
import {
  AdamRMSError,
  connect as connectBridge,
  type AdamRMSPage,
} from "@adam-rms/app-bridge";

export { AdamRMSError };
export type { PageContext, PageFile } from "@adam-rms/app-bridge";

let bridge: AdamRMSPage | null = null;

export async function connect(): Promise<AdamRMSPage> {
  bridge = await connectBridge();
  return bridge;
}

/** The bridge, once `connect` has finished. */
export function adamrms(): AdamRMSPage {
  if (!bridge) throw new Error("Not connected to AdamRMS yet");
  return bridge;
}

/** A message for an error from the bridge, or anything else thrown. */
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
