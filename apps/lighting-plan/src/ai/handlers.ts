// The handlers AdamRMS runs for the functions in manifest.ts. AdamRMS calls each as
// handler(event, ctx): event.input is the function's input, and ctx.files reaches the record's
// files as the member who called. This file is built into one module with no imports
// (vite.handlers.config.ts), because that's what a handler file must be.
import * as fn from "./functions";
import type { PlanFiles } from "./functions";
import { ToolError } from "./select";

interface Event {
  input: unknown;
}
interface Ctx {
  files: PlanFiles;
}

const handler =
  (run: (input: unknown, files: PlanFiles) => Promise<unknown>) =>
  async (event: Event, ctx: Ctx) => {
    try {
      return await run(event.input, ctx.files);
    } catch (error) {
      // A ToolError is already written for whoever called. Anything else from the files (not
      // found, no permission) carries AdamRMS's own message.
      if (error instanceof ToolError) throw new Error(error.message);
      throw error;
    }
  };

const planGuide = handler(fn.guide);
const planList = handler(fn.list);
const planRead = handler(fn.read);
const planFixtures = handler(fn.fixtures);
const planCheck = handler(fn.check);
const planPaperwork = handler(fn.paperwork);
const planSymbols = handler(fn.symbols);
const planPicture = handler(fn.picture);
const planCreate = handler(fn.create);
const planEdit = handler(fn.edit);

/** Kept from before the App had functions, so the App always has a handler to install. */
async function ping() {
  return { ok: true };
}

export {
  ping,
  planGuide,
  planList,
  planRead,
  planFixtures,
  planCheck,
  planPaperwork,
  planSymbols,
  planPicture,
  planCreate,
  planEdit,
};
