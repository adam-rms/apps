// The AdamRMS App page bridge (@adamrms/app-bridge), with the types this page uses.
// Everything the planner keeps goes through it: it has no network and no browser storage.
import { AdamRMSError, connect as connectBridge } from "@adamrms/app-bridge";

export { AdamRMSError };

export interface PageFile {
  uuid: string;
  name: string;
  extension: string | null;
  mimeType: string | null;
  sizeBytes: number;
  version: number;
  appInstallationUUID: string | null;
}

export interface PageContext {
  organisation: { uuid: string; name: string; slug: string };
  member: { uuid: string; name: string };
  locale: string;
  colourScheme: "light" | "dark";
  record: { type: "project" | "location"; uuid: string };
  canCall: Record<string, boolean>;
  storage: { app: string; member: string; files: string; venueFiles: string };
  canWriteFiles: boolean;
}

interface Stored<T> {
  value: T | null;
  version: number | null;
}

interface Values {
  get<T>(key: string): Promise<Stored<T>>;
  put(
    key: string,
    value: unknown,
    options?: { ifVersion?: number | null },
  ): Promise<{ version: number }>;
  delete(key: string, options?: { ifVersion?: number }): Promise<unknown>;
}

export interface Bridge {
  context: PageContext;
  functions: { call<T>(key: string, input?: unknown): Promise<T> };
  storage: { app: Values; member: Values };
  files: {
    list(options?: {
      mine?: boolean;
      on?: "venue";
    }): Promise<{ files: PageFile[] }>;
    get(
      fileUuid: string,
      options?: { on?: "venue" },
    ): Promise<{ file: PageFile; data: ArrayBuffer }>;
    put(file: {
      name: string;
      contentType: string;
      data: ArrayBuffer;
      fileUuid?: string;
      ifVersion?: number;
    }): Promise<{ file: PageFile }>;
    delete(
      fileUuid: string,
      options?: { ifVersion?: number },
    ): Promise<unknown>;
  };
  thumbnails: { get(uuid: string): Promise<Blob> };
  ui: {
    openLink(url: string): Promise<unknown>;
    unsaved(unsaved: boolean): Promise<unknown>;
  };
}

let bridge: Bridge | null = null;

export async function connect(): Promise<Bridge> {
  bridge = (await connectBridge()) as unknown as Bridge;
  return bridge;
}

/** The bridge, once `connect` has finished. */
export function adamrms(): Bridge {
  if (!bridge) throw new Error("Not connected to AdamRMS yet");
  return bridge;
}

/** A message for an error from the bridge, or anything else thrown. */
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
