import { describe, expect, it } from "vitest";
import {
  backdropSchema,
  fixtureSchema,
  fixtureTypeSchema,
  newPlan,
  type PlanDocument,
} from "../src/model";
import {
  issuedCopy,
  planPictures,
  readIssue,
  writeIssue,
} from "../src/share/issue";

/** A plan with a profile linked to AdamRMS stock, labelled with its channel and colour, over a ground plan. */
function plan(): PlanDocument {
  const plan = newPlan("Winter Revue");
  const [venue, , rig] = plan.layers;
  plan.fixtureTypes.push(
    fixtureTypeSchema.parse({
      id: "profile",
      name: "Profile 26°",
      symbol: { path: "M0 0h100v100z" },
      assetTypeUuid: "asset-type-1",
      labels: [
        { field: "channel", offset: { x: 0, y: 300 } },
        { field: "colour", offset: { x: 0, y: -300 } },
      ],
    }),
  );
  plan.fixtures.push(
    fixtureSchema.parse({
      id: "f1",
      layerId: rig.id,
      typeId: "profile",
      at: { x: 0, y: 2000 },
      channel: "12",
      colour: "L201",
      dimmer: "34",
      circuit: "B7",
      universe: 2,
      address: 101,
      purpose: "Front wash",
      notes: "Borrowed from the studio",
      focusNote: "Soft edge",
      accessories: ["Iris"],
      custom: { Cost: "40" },
      assetUuid: "asset-9",
      hiddenLabels: ["colour"],
    }),
  );
  plan.backdrops.push(
    backdropSchema.parse({
      id: "b1",
      layerId: venue.id,
      file: { on: "venue", fileUuid: "file-ground-plan" },
      at: { x: 0, y: 0 },
      widthMm: 10_000,
      heightMm: 8000,
    }),
  );
  plan.page.titleBlock.logoFileUuid = "file-logo";
  return plan;
}

describe("the copy of a plan a public link shows", () => {
  it("takes out the links to AdamRMS stock, and leaves the plan itself alone", () => {
    const original = plan();
    const copy = issuedCopy(original, { paperwork: true });
    expect(copy.fixtureTypes[0].assetTypeUuid).toBeNull();
    expect(copy.fixtures[0].assetUuid).toBeNull();
    expect(original.fixtureTypes[0].assetTypeUuid).toBe("asset-type-1");
    expect(original.fixtures[0].assetUuid).toBe("asset-9");
    // With the paperwork, the fixture's own details all stay.
    expect(copy.fixtures[0]).toMatchObject({
      channel: "12",
      colour: "L201",
      dimmer: "34",
      purpose: "Front wash",
      notes: "Borrowed from the studio",
      custom: { Cost: "40" },
    });
  });

  it("keeps only what the drawing shows when the paperwork isn't shared", () => {
    const [fixture] = issuedCopy(plan(), { paperwork: false }).fixtures;
    // Its type labels the channel and the colour, and this fixture hides its colour.
    expect(fixture.channel).toBe("12");
    expect(fixture).toMatchObject({
      colour: "",
      dimmer: "",
      circuit: "",
      universe: null,
      address: null,
      purpose: "",
      notes: "",
      focusNote: "",
      accessories: [],
      custom: {},
    });
  });

  it("leaves out everything on a layer that isn't printed, and shows the rest", () => {
    const original = plan();
    const [venue, set, rig] = original.layers;
    venue.printed = false;
    rig.visible = false;
    const copy = issuedCopy(original, { paperwork: true });
    expect(copy.layers.map((layer) => layer.id)).toEqual([set.id, rig.id]);
    expect(copy.layers.every((layer) => layer.visible)).toBe(true);
    expect(copy.backdrops).toHaveLength(0);
    expect(copy.fixtures).toHaveLength(original.fixtures.length);
    expect(JSON.stringify(copy)).not.toContain(venue.id);
  });

  it("names pictures by their place in the copy, not by the organisation's files", () => {
    const original = plan();
    expect(planPictures(original)).toEqual([
      { on: "venue", fileUuid: "file-ground-plan" },
      { on: "project", fileUuid: "file-logo" },
    ]);
    const copy = issuedCopy(
      original,
      { paperwork: true },
      new Map([
        ["file-ground-plan", "picture-1"],
        ["file-logo", "picture-2"],
      ]),
    );
    expect(copy.backdrops[0].file).toEqual({
      on: "project",
      fileUuid: "picture-1",
    });
    expect(copy.page.titleBlock.logoFileUuid).toBe("picture-2");
    expect(JSON.stringify(copy)).not.toContain("file-");
  });
});

describe("the file a public link shows", () => {
  const issued = {
    plan: issuedCopy(plan(), { paperwork: false }),
    paperwork: false,
    issuedAt: "2026-12-27T14:00:00.000Z",
    pictures: { "picture-1": "data:image/png;base64,AAAA" },
  };

  it("reads back what was written", () => {
    const read = readIssue(JSON.parse(JSON.stringify(writeIssue(issued))));
    expect(read).toMatchObject({
      ok: true,
      paperwork: false,
      issuedAt: issued.issuedAt,
      pictures: issued.pictures,
    });
    if (read.ok) expect(read.plan.name).toBe("Winter Revue");
  });

  it("refuses a file that isn't one, or is from a newer version", () => {
    expect(readIssue(null)).toEqual({ ok: false, reason: "NOT_A_PLAN" });
    expect(readIssue({ format: "something-else" })).toEqual({
      ok: false,
      reason: "NOT_A_PLAN",
    });
    expect(readIssue({ ...writeIssue(issued), version: 99 })).toEqual({
      ok: false,
      reason: "NEWER_VERSION",
    });
    expect(readIssue({ ...writeIssue(issued), document: {} })).toEqual({
      ok: false,
      reason: "NOT_A_PLAN",
    });
  });

  it("drops any picture that isn't image data", () => {
    const read = readIssue({
      ...writeIssue(issued),
      pictures: {
        ok: "data:image/jpeg;base64,AAAA",
        remote: "https://example.com/tracker.png",
        page: "data:text/html;base64,AAAA",
        svg: "data:image/svg+xml;base64,AAAA",
        other: 7,
      },
    });
    expect(read.ok && Object.keys(read.pictures)).toEqual(["ok"]);
  });
});
