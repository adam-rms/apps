import { beforeEach, describe, expect, it, vi } from "vitest";
import { backdropSchema, newPlan, readPlan } from "../src/model";

// A stand-in for AdamRMS's files: nothing here reaches a real organisation.
const files = vi.hoisted(() => ({
  store: new Map<
    string,
    { name: string; version: number; data: ArrayBuffer }
  >(),
  refuseDelete: new Set<string>(),
  next: 1,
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
      files: {
        put: async (file: {
          name: string;
          data: ArrayBuffer;
          fileUuid?: string;
          ifVersion?: number;
        }) => {
          const uuid = file.fileUuid ?? `file-${files.next++}`;
          const before = files.store.get(uuid);
          if (file.fileUuid && !before)
            throw new AdamRMSError("NOT_FOUND", "File not found.");
          if (before && file.ifVersion !== before.version)
            throw new AdamRMSError("CONFLICT", "Changed.");
          const version = (before?.version ?? 0) + 1;
          files.store.set(uuid, { name: file.name, version, data: file.data });
          return { file: { uuid, version } };
        },
        delete: async (uuid: string, options?: { ifVersion?: number }) => {
          const before = files.store.get(uuid);
          if (!before || files.refuseDelete.has(uuid))
            throw new AdamRMSError("NOT_FOUND", "File not found.");
          if (
            options?.ifVersion !== undefined &&
            options.ifVersion !== before.version
          )
            throw new AdamRMSError("CONFLICT", "Changed.");
          files.store.delete(uuid);
        },
      },
    }),
  };
});

import {
  copyName,
  deletePlan,
  duplicatePlan,
  ownPictures,
  renamePlan,
  savePlan,
} from "../src/data";

const saved = (uuid: string) => {
  const file = files.store.get(uuid)!;
  const result = readPlan(JSON.parse(new TextDecoder().decode(file.data)));
  if (!result.ok) throw new Error(result.reason);
  return { name: file.name, plan: result.plan };
};

const withPicture = (name: string, fileUuid: string, on = "project") => {
  const plan = newPlan(name);
  plan.backdrops.push(
    backdropSchema.parse({
      id: `backdrop-${fileUuid}`,
      layerId: plan.layers[0].id,
      file: { on, fileUuid },
      at: { x: 0, y: 0 },
      widthMm: 1000,
      heightMm: 1000,
    }),
  );
  return plan;
};

beforeEach(() => {
  files.store.clear();
  files.refuseDelete.clear();
  files.next = 1;
});

describe("renaming a plan", () => {
  it("saves the plan and its file under the new name", async () => {
    const plan = newPlan("Winter Revue");
    const file = await savePlan(plan, null);
    const renamed = await renamePlan({ plan, file }, "Winter Revue tour");
    expect(renamed.plan.id).toBe(plan.id);
    expect(renamed.file).toEqual({ fileUuid: file.fileUuid, version: 2 });
    expect(saved(file.fileUuid)).toMatchObject({
      name: "Winter Revue tour.json",
      plan: { name: "Winter Revue tour" },
    });
  });

  it("is refused when the plan was changed since it was read", async () => {
    const plan = newPlan("Winter Revue");
    const file = await savePlan(plan, null);
    await savePlan({ ...plan, name: "Changed elsewhere" }, file);
    await expect(renamePlan({ plan, file }, "Mine")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(saved(file.fileUuid).plan.name).toBe("Changed elsewhere");
  });

  it("refuses a name a plan can't have", async () => {
    const plan = newPlan("Winter Revue");
    const file = await savePlan(plan, null);
    await expect(renamePlan({ plan, file }, "")).rejects.toThrow();
    expect(saved(file.fileUuid).plan.name).toBe("Winter Revue");
  });
});

describe("duplicating a plan", () => {
  it("saves a separate plan with its own id and the same contents", async () => {
    const plan = withPicture("Winter Revue", "ground");
    const file = await savePlan(plan, null);
    const copy = await duplicatePlan({ plan, file }, "Winter Revue (copy)");
    expect(copy.file.fileUuid).not.toBe(file.fileUuid);
    expect(copy.plan.id).not.toBe(plan.id);
    expect(saved(copy.file.fileUuid).plan).toEqual({
      ...plan,
      id: copy.plan.id,
      name: "Winter Revue (copy)",
    });
    expect(saved(file.fileUuid).plan).toEqual(plan);
  });

  it("names each copy apart, within a plan's longest name", () => {
    expect(copyName("Rig", ["Rig"])).toBe("Rig (copy)");
    expect(copyName("Rig", ["Rig", "Rig (copy)"])).toBe("Rig (copy 2)");
    const long = copyName("x".repeat(200), []);
    expect(long).toHaveLength(200);
    expect(long.endsWith(" (copy)")).toBe(true);
  });
});

describe("deleting a plan", () => {
  it("finds the pictures no other plan draws", () => {
    const plan = withPicture("A", "only-mine");
    plan.backdrops.push(
      ...withPicture("x", "shared").backdrops,
      ...withPicture("x", "venue-file", "venue").backdrops,
    );
    plan.page.titleBlock.logoFileUuid = "logo";
    const copy = withPicture("B", "shared");
    expect(ownPictures(plan, [copy])).toEqual(["only-mine", "logo"]);
    copy.page.titleBlock.logoFileUuid = "logo";
    expect(ownPictures(plan, [copy])).toEqual(["only-mine"]);
  });

  it("deletes the plan's file and the pictures given", async () => {
    const plan = newPlan("Winter Revue");
    const file = await savePlan(plan, null);
    const other = await savePlan(newPlan("Other"), null);
    const picture = await savePlan(newPlan("stands in for a picture"), null);
    await deletePlan({ plan, file }, [picture.fileUuid]);
    expect([...files.store.keys()]).toEqual([other.fileUuid]);
  });

  it("deletes nothing when the plan was changed since it was read", async () => {
    const plan = newPlan("Winter Revue");
    const file = await savePlan(plan, null);
    const picture = await savePlan(newPlan("stands in for a picture"), null);
    await savePlan({ ...plan, name: "Changed elsewhere" }, file);
    await expect(
      deletePlan({ plan, file }, [picture.fileUuid]),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(files.store.size).toBe(2);
  });

  it("still deletes the plan when a picture can't be deleted", async () => {
    const plan = newPlan("Winter Revue");
    const file = await savePlan(plan, null);
    const picture = await savePlan(newPlan("stands in for a picture"), null);
    files.refuseDelete.add(picture.fileUuid);
    await deletePlan({ plan, file }, [picture.fileUuid]);
    expect([...files.store.keys()]).toEqual([picture.fileUuid]);
  });

  it("saving a deleted plan again is refused, so the editor can offer a new plan", async () => {
    const plan = newPlan("Winter Revue");
    const file = await savePlan(plan, null);
    await deletePlan({ plan, file }, []);
    await expect(savePlan(plan, file)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await savePlan(plan, null)).fileUuid).not.toBe(file.fileUuid);
  });
});
