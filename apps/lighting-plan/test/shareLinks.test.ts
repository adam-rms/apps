import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for AdamRMS. This member sees only their own public links, as a member without
// permission to see everyone's does.
const rms = vi.hoisted(() => ({
  files: new Set<string>(),
  notes: new Map<string, unknown>(),
  visibleLinks: [] as { uuid: string; fileUUID: string; state: string }[],
  revoked: [] as string[],
  refuseDelete: null as string | null,
}));
vi.mock("../src/bridge", () => {
  class AdamRMSError extends Error {
    constructor(
      public code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    AdamRMSError,
    adamrms: () => ({
      context: { storage: { app: "read-write" }, publicLinks: {} },
      files: {
        delete: async (uuid: string) => {
          if (uuid === rms.refuseDelete)
            throw new AdamRMSError("PERMISSION_DENIED", "Not allowed.");
          if (!rms.files.delete(uuid))
            throw new AdamRMSError("NOT_FOUND", "File not found.");
        },
      },
      storage: {
        app: {
          list: async ({ prefix }: { prefix: string }) => ({
            keys: [...rms.notes.keys()]
              .filter((key) => key.startsWith(prefix))
              .map((key) => ({ key, version: 1 })),
          }),
          get: async (key: string) => ({
            value: rms.notes.get(key) ?? null,
            version: 1,
          }),
          delete: async (key: string) => void rms.notes.delete(key),
        },
      },
      publicLinks: {
        list: async () => ({ links: rms.visibleLinks }),
        revoke: async (uuid: string) => void rms.revoked.push(uuid),
      },
    }),
  };
});

import { stopPlanLinks } from "../src/share/links";

const note = (planId: string, fileUuid?: string) => ({
  planId,
  ...(fileUuid ? { fileUuid } : {}),
  paperwork: false,
  issuedAt: "2026-01-01T00:00:00.000Z",
});

beforeEach(() => {
  rms.files = new Set(["copy-mine", "copy-theirs", "copy-other-plan"]);
  rms.notes = new Map<string, unknown>([
    ["public-link:mine", note("plan-1", "copy-mine")],
    ["public-link:theirs", note("plan-1", "copy-theirs")],
    ["public-link:other", note("plan-2", "copy-other-plan")],
    ["report-layouts", []],
  ]);
  rms.visibleLinks = [{ uuid: "mine", fileUUID: "copy-mine", state: "ACTIVE" }];
  rms.revoked = [];
  rms.refuseDelete = null;
});

describe("stopping a plan's public links", () => {
  it("deletes the copy behind every link to the plan, including links this member can't see", async () => {
    await stopPlanLinks("plan-1");
    expect([...rms.files]).toEqual(["copy-other-plan"]);
    expect([...rms.notes.keys()]).toEqual([
      "public-link:other",
      "report-layouts",
    ]);
  });

  it("carries on when a copy is already gone", async () => {
    rms.files.delete("copy-theirs");
    await stopPlanLinks("plan-1");
    expect([...rms.files]).toEqual(["copy-other-plan"]);
  });

  it("stops, leaving the rest alone, when a copy can't be deleted", async () => {
    rms.refuseDelete = "copy-mine";
    await expect(stopPlanLinks("plan-1")).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });
    expect(rms.files.has("copy-theirs")).toBe(true);
    expect(rms.notes.has("public-link:mine")).toBe(true);
  });

  it("revokes a link whose note doesn't say which copy it shows", async () => {
    rms.notes.set("public-link:mine", note("plan-1"));
    await stopPlanLinks("plan-1");
    expect(rms.revoked).toEqual(["mine"]);
    expect(rms.files.has("copy-theirs")).toBe(false);
  });
});
