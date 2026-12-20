// Types for adamrms-app.js. The bridge itself is untyped JavaScript, copied from AdamRMS; each App
// describes the parts it uses (see apps/stage-planner/src/bridge.ts).

export interface BridgeError {
  code: string;
  message: string;
  issues?: { path: string; message: string }[];
}

/** An error from AdamRMS, with a `code` to branch on, such as `PERMISSION_DENIED` or `CONFLICT`. */
export class AdamRMSError extends Error {
  constructor(error: BridgeError);
  code: string;
  issues: { path: string; message: string }[];
  /** For `CONFLICT`: the version stored now. */
  current?: number | null;
}

/** Waits for AdamRMS to hand the page its bridge, then reads the page's context. */
export function connect(): Promise<unknown>;
