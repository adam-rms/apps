import { describe, expect, it } from "vitest";
import {
  PLAN_FORMAT,
  PLAN_VERSION,
  newPlan,
  planProblem,
  readPlan,
  shapeSchema,
  writePlan,
  type PlanDocument,
} from "../src/model";

/** A small plan with one of everything: LX 1 with a profile on it, the stage edge, a note and a ground plan. */
function rigged(): PlanDocument {
  const plan = newPlan("Rig plan");
  const [venue, set, rig] = plan.layers;
  plan.positions.push({
    id: "lx1",
    layerId: rig.id,
    name: "LX 1",
    kind: "bar",
    path: [
      { x: -5000, y: 2000 },
      { x: 5000, y: 2000 },
    ],
    schematic: {
      path: [
        { x: -5000, y: 1000 },
        { x: 5000, y: 1000 },
      ],
    },
    z: 6500,
    widthMm: 48,
    stroke: { colour: "#000000", widthPaperMm: 0.25, dashPaperMm: [] },
    nameShown: "start",
    numberedFrom: "start",
    rulerEveryMm: 500,
    nameOffset: { x: -900, y: 150 },
    nameSizePaperMm: 4,
    nameBold: false,
    nameItalic: true,
    heightShown: false,
    zBottom: 1200,
    safeWorkingLoadKg: 250,
    groupId: null,
    notes: "",
  });
  plan.fixtureTypes.push({
    id: "s4-26",
    name: "ETC Source Four 26°",
    manufacturer: "ETC",
    shortName: "S4 26",
    wattage: 750,
    weightKg: 6.4,
    lamp: "HPL 750",
    frameSize: "159 x 159 mm",
    beamAngle: 26,
    fieldAngle: null,
    modes: [],
    symbol: {
      key: "etc-source-four-26",
      path: "M-150 0H150V600H-150Z",
      detailPath: "M-150 500H150",
    },
    labels: [
      {
        field: "channel",
        offset: { x: 0, y: 900 },
        frame: "circle",
        sizePaperMm: 2.5,
        bold: false,
        italic: true,
      },
    ],
    cells: 2,
    assetTypeUuid: "asset-type-1",
  });
  plan.fixtures.push({
    id: "f1",
    layerId: rig.id,
    typeId: "s4-26",
    positionId: "lx1",
    at: { x: -1500, y: 2000 },
    z: null,
    rotation: 180,
    schematic: { at: { x: -1500, y: 1000 }, rotation: 180 },
    focus: { x: -1000, y: -500 },
    unit: "1",
    channel: "101",
    dimmer: "12",
    universe: 1,
    address: 12,
    mode: "",
    circuit: "A4",
    colour: "L201",
    frost: "",
    gobo: "",
    purpose: "Front wash SR",
    focusNote: "",
    inUse: true,
    fill: "#ffd24d",
    hiddenLabels: ["purpose"],
    venueOwned: false,
    labelOffsets: { channel: { x: 200, y: 900 } },
    otherCells: [
      {
        channel: "12",
        dimmer: "",
        circuit: "B",
        universe: 1,
        address: 12,
        colour: "L202",
      },
    ],
    groupId: null,
    accessories: ["Iris"],
    notes: "",
    custom: { Phase: "L2" },
    assetUuid: "asset-1",
  });
  plan.shapes.push({
    id: "edge",
    layerId: set.id,
    kind: "polyline",
    points: [
      { x: -6000, y: 0 },
      { x: 6000, y: 0 },
    ],
    closed: false,
    arrows: "none",
    shownIn: "both",
    stroke: { colour: "#000000", widthPaperMm: 0.5, dashPaperMm: [] },
    fill: null,
    opacity: 1,
    groupId: null,
  });
  plan.notes.push({
    id: "n1",
    layerId: set.id,
    at: { x: 0, y: -1000 },
    text: "Setting line",
    background: null,
    sizePaperMm: 3,
    bold: false,
    italic: true,
    shownIn: "schematic",
    groupId: null,
    rotation: 0,
    align: "centre",
    colour: "#000000",
  });
  plan.backdrops.push({
    id: "b1",
    layerId: venue.id,
    file: { on: "venue", fileUuid: "file-1" },
    at: { x: 0, y: 4000 },
    widthMm: 20_000,
    heightMm: 15_000,
    rotation: 0,
    opacity: 0.5,
    shownIn: "scaled",
    groupId: null,
  });
  return plan;
}

const saved = (plan: unknown, version = PLAN_VERSION) =>
  JSON.parse(JSON.stringify({ format: PLAN_FORMAT, version, plan }));

describe("the plan document", () => {
  it("starts with layers and an A1 page at 1:50", () => {
    const plan = newPlan("Rig plan");
    expect(plan.layers.map((layer) => layer.name)).toEqual([
      "Venue",
      "Set",
      "Rig",
    ]);
    expect(plan.page).toMatchObject({
      widthPaperMm: 841,
      heightPaperMm: 594,
      scale: 50,
    });
    expect(plan.fixtures).toEqual([]);
  });

  it("reads back exactly what it wrote", () => {
    const plan = rigged();
    const result = readPlan(JSON.parse(JSON.stringify(writePlan(plan))));
    expect(result).toEqual({ ok: true, plan });
  });

  it("fills in what an older plan doesn't have", () => {
    const result = readPlan(
      saved({
        id: "p1",
        name: "Old plan",
        layers: [{ id: "l1", name: "Rig" }],
        fixtures: [
          { id: "f1", layerId: "l1", typeId: "t1", at: { x: 0, y: 0 } },
        ],
      }),
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.plan.fixtures[0]).toMatchObject({
      channel: "",
      address: null,
      inUse: true,
      rotation: 0,
      positionId: null,
      schematic: null,
      assetUuid: null,
      accessories: [],
    });
    expect(result.plan.page.scale).toBe(50);
    expect(result.plan.positions).toEqual([]);
  });

  it("puts right anything pointing at a layer or position that's gone", () => {
    const plan = rigged();
    plan.fixtures[0].layerId = "gone";
    plan.fixtures[0].positionId = "gone";
    const result = readPlan(saved(plan));
    if (!result.ok) throw new Error(result.reason);
    expect(result.plan.fixtures[0].layerId).toBe(plan.layers[0].id);
    expect(result.plan.fixtures[0].positionId).toBeNull();
  });

  it("keeps a dimension, a ruler, further sheets and a fixture's other cells", () => {
    const plan = rigged();
    const layerId = plan.layers[0].id;
    plan.shapes.push(
      shapeSchema.parse({
        id: "d1",
        layerId,
        kind: "dimension",
        from: { x: 0, y: 0 },
        to: { x: 3000, y: 2000 },
        toRef: { id: plan.fixtures[0].id, point: 0 },
        offsetMm: 500,
      }),
    );
    plan.sheets.push({
      id: "s2",
      name: "Front of house",
      page: { ...plan.page, scale: 25, centre: { x: 0, y: -6000 } },
    });
    const result = readPlan(saved(plan));
    if (!result.ok) throw new Error(result.reason);
    expect(result.plan).toEqual(plan);
    expect(result.plan.positions[0].rulerEveryMm).toBe(500);
    expect(result.plan.fixtures[0].otherCells).toHaveLength(1);
  });

  it("frees a dimension from a thing that's gone, and trims cells a type doesn't have", () => {
    const plan = rigged();
    plan.shapes.push(
      shapeSchema.parse({
        id: "d1",
        layerId: plan.layers[0].id,
        kind: "dimension",
        from: { x: 0, y: 0 },
        to: { x: 3000, y: 2000 },
        fromRef: { id: "gone", point: 0 },
        toRef: { id: plan.fixtures[0].id, point: 0 },
      }),
    );
    plan.fixtureTypes[0].cells = 1;
    const result = readPlan(saved(plan));
    if (!result.ok) throw new Error(result.reason);
    const dimension = result.plan.shapes.find((shape) => shape.id === "d1");
    expect(dimension).toMatchObject({
      fromRef: null,
      toRef: { id: plan.fixtures[0].id, point: 0 },
    });
    expect(result.plan.fixtures[0].otherCells).toEqual([]);
  });

  it("refuses other files, damaged plans and plans from a later version", () => {
    expect(readPlan({ format: "adamrms-stage-plan", plan: {} })).toEqual({
      ok: false,
      reason: "NOT_A_PLAN",
    });
    expect(readPlan(null)).toEqual({ ok: false, reason: "NOT_A_PLAN" });
    expect(readPlan(saved({ id: "p1", name: "No layers" }))).toEqual({
      ok: false,
      reason: "INVALID",
    });
    expect(readPlan(saved(rigged(), PLAN_VERSION + 1))).toEqual({
      ok: false,
      reason: "NEWER_VERSION",
    });
  });

  it("keeps a full rig small enough to save in one file", () => {
    const plan = rigged();
    for (let i = 0; i < 2000; i++)
      plan.fixtures.push({ ...plan.fixtures[0], id: `f${i + 2}` });
    const bytes = new TextEncoder().encode(
      JSON.stringify(writePlan(plan)),
    ).length;
    expect(bytes).toBeLessThan(2_000_000);
  });
});

describe("planProblem", () => {
  it("passes a plan that reads back", () => {
    expect(planProblem(newPlan("Winter revue"))).toBeNull();
  });

  it("says what to change in a plan that wouldn't read back", () => {
    const plan = newPlan("Winter revue");
    const long = { ...plan, info: { ...plan.info, date: "x".repeat(41) } };
    expect(readPlan(writePlan(long)).ok).toBe(false);
    expect(planProblem(long)).toBe(
      'The "date" of the title block is longer than 40 characters. Change it, or undo, and the plan saves again.',
    );
    expect(planProblem({ ...plan, name: "" })).toMatch(/^The plan /);
  });
});
