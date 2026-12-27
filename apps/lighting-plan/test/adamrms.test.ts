import { beforeEach, describe, expect, it, vi } from "vitest";
import { newPlan, type PlanDocument } from "../src/model";

// A stand-in for AdamRMS: nothing here reaches a real organisation.
const bridge = vi.hoisted(() => ({
  record: { type: "project", uuid: "project-1" },
  canCall: {} as Record<string, boolean>,
  call: vi.fn<(key: string, input: any) => Promise<unknown>>(),
}));
vi.mock("../src/bridge", () => ({
  adamrms: () => ({
    context: { record: bridge.record, canCall: bridge.canCall },
    functions: { call: bridge.call },
  }),
}));

import {
  addEquipmentToProject,
  loadFaults,
  loadPlanStock,
} from "../src/adamrms/calls";
import {
  compareWithStock,
  equipmentNeeded,
  linkAssetType,
  type AssetTypeOption,
} from "../src/adamrms/equipment";
import { faultsByFixture } from "../src/adamrms/faults";
import { planFromVenuePlan } from "../src/adamrms/houseRig";

/** A plan with 3 profiles and 2 fresnels linked to stock, and a follow spot that isn't. */
function rigged(): PlanDocument {
  const plan = newPlan("Rig plan");
  const layerId = plan.layers[2].id;
  const type = (id: string, name: string, assetTypeUuid: string | null) =>
    plan.fixtureTypes.push({
      id,
      name,
      shortName: "",
      manufacturer: "",
      wattage: null,
      weightKg: null,
      lamp: "",
      frameSize: "",
      beamAngle: null,
      fieldAngle: null,
      modes: [],
      symbol: { key: null, path: "M-150 -200H150V200H-150Z", detailPath: "" },
      labels: [],
      assetTypeUuid,
    });
  type("profile", "Source Four 26°", "at-profile");
  type("fresnel", "Rama Fresnel", "at-fresnel");
  type("spot", "Follow spot", null);
  type("unused", "Par 64", "at-par");
  const fixture = (id: string, typeId: string, assetUuid: string | null) =>
    plan.fixtures.push({
      id,
      layerId,
      groupId: null,
      typeId,
      positionId: null,
      at: { x: 0, y: 0 },
      z: null,
      rotation: 0,
      schematic: null,
      focus: null,
      inUse: true,
      labelOffsets: {},
      unit: "",
      channel: id,
      dimmer: "",
      universe: null,
      address: null,
      mode: "",
      circuit: "",
      colour: "",
      frost: "",
      gobo: "",
      purpose: "",
      focusNote: "",
      accessories: [],
      notes: "",
      custom: {},
      assetUuid,
      venueOwned: false,
      fill: null,
      hiddenLabels: [],
    });
  fixture("1", "profile", "asset-1");
  fixture("2", "profile", "asset-2");
  fixture("3", "profile", null);
  fixture("4", "fresnel", null);
  fixture("5", "fresnel", null);
  fixture("6", "spot", null);
  return plan;
}

const stock = (
  assetTypeUUID: string,
  name: string,
  total: number,
  available: number,
  blocked = 0,
) => ({ assetTypeUUID, name, total, available, blocked, held: 0 });

beforeEach(() => {
  bridge.record = { type: "project", uuid: "project-1" };
  bridge.canCall = {
    "availability.check": true,
    "project-lines.list": true,
    "project-lines.add": true,
    "maintenance-jobs.list": true,
  };
  bridge.call.mockReset();
});

describe("what a plan needs", () => {
  it("counts fixtures by asset type, and lists types with none", () => {
    expect(equipmentNeeded(rigged())).toEqual({
      rows: [
        {
          assetTypeUuid: "at-profile",
          fixtureTypeIds: ["profile"],
          name: "Source Four 26°",
          needed: 3,
        },
        {
          assetTypeUuid: "at-fresnel",
          fixtureTypeIds: ["fresnel"],
          name: "Rama Fresnel",
          needed: 2,
        },
      ],
      unlinked: [{ fixtureTypeId: "spot", name: "Follow spot", needed: 1 }],
    });
  });

  it("leaves out the venue's own fixtures", () => {
    const plan = rigged();
    plan.fixtures[0].venueOwned = true;
    plan.fixtures[3].venueOwned = true;
    plan.fixtures[4].venueOwned = true;
    plan.fixtures[5].venueOwned = true;
    expect(equipmentNeeded(plan)).toEqual({
      rows: [
        expect.objectContaining({ assetTypeUuid: "at-profile", needed: 2 }),
      ],
      unlinked: [],
    });
  });

  it("adds up fixture types that are the same asset type", () => {
    const plan = rigged();
    plan.fixtureTypes[1].assetTypeUuid = "at-profile";
    expect(equipmentNeeded(plan).rows).toEqual([
      expect.objectContaining({
        assetTypeUuid: "at-profile",
        fixtureTypeIds: ["profile", "fresnel"],
        needed: 5,
      }),
    ]);
  });

  it("works out what's short and what the project still needs", () => {
    const rows = compareWithStock(
      equipmentNeeded(rigged()),
      [stock("at-profile", "ETC Source Four 26°", 10, 2, 1)],
      [
        { assetTypeUUID: "at-profile", quantity: 1 },
        { assetTypeUUID: "at-profile", quantity: 1 },
        { assetTypeUUID: "at-fresnel", quantity: 5 },
        { assetTypeUUID: null, quantity: 9 },
      ],
    );
    expect(rows[0]).toMatchObject({
      name: "ETC Source Four 26°",
      found: true,
      needed: 3,
      available: 2,
      blocked: 1,
      short: 1,
      onProject: 2,
      toAdd: 1,
    });
    // Deleted in AdamRMS since it was chosen: nothing to check, and nothing to add.
    expect(rows[1]).toMatchObject({ found: false, short: 0, toAdd: 0 });
  });

  it("never asks to take anything off a project that has more than the plan", () => {
    const [row] = compareWithStock(
      equipmentNeeded(rigged()),
      [stock("at-profile", "Profile", 10, 10)],
      [{ assetTypeUUID: "at-profile", quantity: 8 }],
    );
    expect(row.toAdd).toBe(0);
  });
});

describe("choosing an asset type", () => {
  const option = (
    uuid: string,
    name: string,
    manufacturerName: string | null = null,
  ): AssetTypeOption => ({
    uuid,
    name,
    manufacturerName,
    categoryName: null,
    massMg: 6_400_000,
    thumbnailUUID: null,
  });

  it("fills in the manufacturer and weight a fixture type doesn't have", () => {
    const type = rigged().fixtureTypes[2];
    expect(
      linkAssetType(type, option("a", "Follow spot", "Robert Juliat")),
    ).toMatchObject({
      assetTypeUuid: "a",
      manufacturer: "Robert Juliat",
      weightKg: 6.4,
    });
    expect(
      linkAssetType(
        { ...type, manufacturer: "Ours", weightKg: 30 },
        option("a", "Follow spot", "Robert Juliat"),
      ),
    ).toMatchObject({ manufacturer: "Ours", weightKg: 30 });
    expect(
      linkAssetType({ ...type, assetTypeUuid: "a" }, null).assetTypeUuid,
    ).toBeNull();
  });
});

describe("stock for the project", () => {
  it("checks availability for the project and reads its lines", async () => {
    bridge.call.mockImplementation(async (key) =>
      key === "availability.check"
        ? {
            start: "2027-03-01T09:00:00.000Z",
            end: "2027-03-08T18:00:00.000Z",
            assetTypes: [
              stock("at-profile", "Profile", 12, 2),
              stock("at-fresnel", "Fresnel", 6, 6),
            ],
          }
        : { lines: [{ assetTypeUUID: "at-fresnel", quantity: 2 }] },
    );
    const result = await loadPlanStock(rigged());
    expect(bridge.call).toHaveBeenCalledWith("availability.check", {
      assetTypeUUIDs: ["at-profile", "at-fresnel"],
      projectUUID: "project-1",
    });
    expect(bridge.call).toHaveBeenCalledWith("project-lines.list", {
      projectUUID: "project-1",
      includeSubProjects: false,
    });
    expect(result.period?.start).toBe("2027-03-01T09:00:00.000Z");
    expect(result.linesRead).toBe(true);
    expect(result.rows.map((row) => [row.short, row.toAdd])).toEqual([
      [1, 3],
      [0, 0],
    ]);
  });

  it("asks about more than 100 asset types 100 at a time", async () => {
    const plan = rigged();
    for (let i = 0; i < 150; i++) {
      plan.fixtureTypes.push({
        ...plan.fixtureTypes[0],
        id: `t${i}`,
        assetTypeUuid: `at-${i}`,
      });
      plan.fixtures.push({ ...plan.fixtures[0], id: `f${i}`, typeId: `t${i}` });
    }
    bridge.call.mockImplementation(async (key) =>
      key === "availability.check"
        ? { start: null, end: null, assetTypes: [] }
        : { lines: [] },
    );
    await loadPlanStock(plan);
    const sizes = bridge.call.mock.calls
      .filter(([key]) => key === "availability.check")
      .map(([, input]) => input.assetTypeUUIDs.length);
    expect(sizes).toEqual([100, 52]);
  });

  it("shows stock on a location's page, where there is no project", async () => {
    bridge.record = { type: "location", uuid: "location-1" };
    bridge.call.mockResolvedValue({ start: null, end: null, assetTypes: [] });
    const result = await loadPlanStock(rigged());
    expect(bridge.call).toHaveBeenCalledTimes(1);
    expect(bridge.call.mock.calls[0][1]).not.toHaveProperty("projectUUID");
    expect(result).toMatchObject({ period: null, linesRead: false });
  });

  it("calls nothing for a plan with no linked fixtures", async () => {
    await loadPlanStock(newPlan("Empty"));
    expect(bridge.call).not.toHaveBeenCalled();
  });
});

describe("adding equipment to the project", () => {
  it("adds one line for each asset type, and only those it's given", async () => {
    bridge.call.mockResolvedValue({ lines: [], skipped: [] });
    const result = await addEquipmentToProject([
      { assetTypeUuid: "at-profile", quantity: 3 },
      { assetTypeUuid: "at-fresnel", quantity: 0 },
    ]);
    expect(result).toEqual({ added: 1, error: null });
    expect(bridge.call.mock.calls).toEqual([
      [
        "project-lines.add",
        {
          projectUUID: "project-1",
          kind: "ASSET_TYPE",
          assetTypeUUID: "at-profile",
          quantity: 3,
        },
      ],
    ]);
  });

  it("stops at the first one AdamRMS refuses, and says how far it got", async () => {
    const refused = new Error("Asset type not found, or it has been deleted.");
    bridge.call
      .mockResolvedValueOnce({ lines: [], skipped: [] })
      .mockRejectedValueOnce(refused);
    const result = await addEquipmentToProject([
      { assetTypeUuid: "at-profile", quantity: 3 },
      { assetTypeUuid: "at-gone", quantity: 1 },
      { assetTypeUuid: "at-fresnel", quantity: 2 },
    ]);
    expect(result).toEqual({ added: 1, error: refused });
    expect(bridge.call).toHaveBeenCalledTimes(2);
  });

  it("refuses from a location's page", async () => {
    bridge.record = { type: "location", uuid: "location-1" };
    await expect(
      addEquipmentToProject([{ assetTypeUuid: "at-profile", quantity: 1 }]),
    ).rejects.toThrow();
    expect(bridge.call).not.toHaveBeenCalled();
  });
});

describe("faults", () => {
  const job = (
    number: number,
    assets: { assetUUID: string; released: boolean }[],
    blockAssets = false,
  ) => ({
    uuid: `job-${number}`,
    number,
    title: "Lamp blown",
    priority: { name: "High" },
    blockAssets,
    assets,
  });

  it("shows open jobs on the fixtures whose asset they cover", () => {
    const faults = faultsByFixture(rigged(), [
      job(7, [{ assetUUID: "asset-1", released: false }], true),
      job(8, [
        { assetUUID: "asset-1", released: false },
        { assetUUID: "asset-2", released: true },
        { assetUUID: "asset-9", released: false },
      ]),
    ]);
    expect([...faults.keys()]).toEqual(["1"]);
    expect(faults.get("1")).toEqual([
      {
        jobUuid: "job-7",
        number: 7,
        title: "Lamp blown",
        priority: "High",
        blocks: true,
      },
      expect.objectContaining({ number: 8, blocks: false }),
    ]);
  });

  it("reads every page of open jobs", async () => {
    bridge.call
      .mockResolvedValueOnce({
        jobs: [job(1, [{ assetUUID: "asset-9", released: false }])],
        nextCursor: "next",
      })
      .mockResolvedValueOnce({
        jobs: [job(2, [{ assetUUID: "asset-2", released: false }])],
        nextCursor: null,
      });
    const faults = await loadFaults(rigged());
    expect(bridge.call.mock.calls[1]).toEqual([
      "maintenance-jobs.list",
      { state: "OPEN", limit: 100, cursor: "next" },
    ]);
    expect([...faults.keys()]).toEqual(["2"]);
  });

  it("asks nothing when no fixture names its asset", async () => {
    const plan = rigged();
    for (const fixture of plan.fixtures) fixture.assetUuid = null;
    expect((await loadFaults(plan)).size).toBe(0);
    expect(bridge.call).not.toHaveBeenCalled();
  });
});

describe("starting from a venue's plan", () => {
  it("copies the rig and its links to stock, as a new plan", () => {
    const venue = rigged();
    venue.info.revision = "Rev C";
    venue.info.date = "2026";
    venue.page.titleBlock.logoFileUuid = "logo";
    venue.backdrops.push({
      id: "b1",
      layerId: venue.layers[0].id,
      groupId: null,
      shownIn: "both",
      file: { on: "project", fileUuid: "ground-plan" },
      at: { x: 0, y: 0 },
      widthMm: 20_000,
      heightMm: 15_000,
      rotation: 0,
      opacity: 1,
    });
    const plan = planFromVenuePlan(venue, "Spring show");
    expect(plan.id).not.toBe(venue.id);
    expect(plan.name).toBe("Spring show");
    expect(plan.fixtures).toEqual(
      venue.fixtures.map((fixture) => ({ ...fixture, venueOwned: true })),
    );
    expect(equipmentNeeded(plan)).toEqual({ rows: [], unlinked: [] });
    expect(plan.fixtureTypes).toEqual(venue.fixtureTypes);
    expect(plan.info).toMatchObject({
      venue: "Rig plan",
      revision: "",
      date: "",
    });
    expect(plan.backdrops[0].file).toEqual({
      on: "venue",
      fileUuid: "ground-plan",
    });
    expect(plan.page.titleBlock.logoFileUuid).toBeNull();
    // The venue's own plan is left as it was.
    plan.fixtures[0].channel = "99";
    expect(venue.fixtures[0].channel).toBe("1");
    expect(venue.backdrops[0].file.on).toBe("project");
  });
});
