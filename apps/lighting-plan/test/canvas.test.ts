import { TILE_OVERLAP, tiling } from "../src/canvas/tiles";
import {
  addressesTaken,
  cellAddresses,
  cellsOf,
  spaceCells,
  joined,
  fieldText,
  labelText as cellLabelText,
  numberCells,
  withCell,
} from "../src/canvas/cells";
import { describe, expect, it } from "vitest";
import { newPlan, planDocumentSchema, type PlanDocument } from "../src/model";
import {
  copyItems,
  deleteItems,
  moveItems,
  movePathData,
  nearestPosition,
  pasteClip,
  rotateItems,
  withGroups,
} from "../src/canvas/edit";
import {
  alignItems,
  anchorNear,
  dimensionEnds,
  distributeItems,
  groupItems,
  mirrorItems,
  reorderItems,
  ungroupItems,
} from "../src/canvas/arrange";
import { place, project, rotate, sub } from "../src/canvas/geometry";
import { commit, redo, startHistory, undo } from "../src/canvas/history";
import { fixturePlace, positionsById, sheet } from "../src/canvas/layout";
import { drawnBox, fitSheet, outsideBorder } from "../src/canvas/fit";
import { titleBlockPaperSize } from "../src/canvas/Sheet";
import {
  noteBox,
  planTexts,
  positionNames,
  textLines,
  textWidth,
} from "../src/canvas/texts";
import { positionNameText } from "../src/canvas/units";
import { movedLabels } from "../src/canvas/labelPlaces";

/** A 10 m bar at y = 2000 with two lights on it, and a free light. */
function rig(): PlanDocument {
  const base = newPlan("Test");
  const layerId = base.layers[0].id;
  return planDocumentSchema.parse({
    ...base,
    fixtureTypes: [{ id: "type", name: "Profile", symbol: { path: "M0 0" } }],
    positions: [
      {
        id: "bar",
        layerId,
        name: "LX 1",
        kind: "bar",
        path: [
          { x: -5000, y: 2000 },
          { x: 5000, y: 2000 },
        ],
      },
    ],
    fixtures: [
      {
        id: "a",
        layerId,
        typeId: "type",
        positionId: "bar",
        at: { x: -4000, y: 2000 },
      },
      {
        id: "b",
        layerId,
        typeId: "type",
        positionId: "bar",
        at: { x: 1000, y: 2000 },
        rotation: 30,
      },
      { id: "free", layerId, typeId: "type", at: { x: 0, y: 0 } },
    ],
  });
}

const fixture = (plan: PlanDocument, id: string) =>
  plan.fixtures.find((f) => f.id === id)!;
import { gelColour, isDark } from "../src/canvas/gels";
import { pathBounds } from "../src/canvas/geometry";
import { placeLabel, placeOf, symbolReach } from "../src/canvas/labels";
import { formatHeight, formatLength, parseLength } from "../src/canvas/units";
import { fixtureTypeSchema, shapeSchema } from "../src/model";

describe("geometry", () => {
  const bent = [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
    { x: 1000, y: 1000 },
  ];

  it("measures a point along a path and to its left", () => {
    expect(project(bent, { x: 400, y: 50 })).toMatchObject({
      along: 400,
      side: 50,
      angle: 0,
    });
    expect(project(bent, { x: 900, y: 600 })).toMatchObject({
      along: 1600,
      side: 100,
      angle: 90,
    });
  });

  it("keeps the overhang of a point past the end of a bar", () => {
    const bar = [bent[0], bent[1]];
    const on = project(bar, { x: 1200, y: 0 });
    expect(on.along).toBe(1200);
    expect(place(bar, on.along, on.side).point).toEqual({ x: 1200, y: 0 });
  });

  it("places back where it projected from", () => {
    for (const p of [
      { x: 400, y: 50 },
      { x: 900, y: 600 },
      { x: -200, y: -30 },
    ]) {
      const on = project(bent, p);
      const back = place(bent, on.along, on.side).point;
      expect(back.x).toBeCloseTo(p.x);
      expect(back.y).toBeCloseTo(p.y);
    }
  });
});

describe("the two layouts", () => {
  it("draws a fixture where it really is until its position has a schematic line", () => {
    const plan = rig();
    expect(
      fixturePlace(fixture(plan, "a"), "schematic", positionsById(plan)),
    ).toEqual({ at: { x: -4000, y: 2000 }, rotation: 0 });
  });

  it("carries fixtures onto their position's schematic line, turning with it", () => {
    const plan = rig();
    plan.positions[0].schematic = {
      path: [
        { x: 0, y: 0 },
        { x: 0, y: 10000 },
      ],
    };
    const drawn = fixturePlace(
      fixture(plan, "b"),
      "schematic",
      positionsById(plan),
    );
    expect(drawn.at.x).toBeCloseTo(0);
    expect(drawn.at.y).toBeCloseTo(6000);
    expect(drawn.rotation).toBeCloseTo(120);
    // The real place is untouched.
    expect(
      fixturePlace(fixture(plan, "b"), "scaled", positionsById(plan)),
    ).toEqual({ at: { x: 1000, y: 2000 }, rotation: 30 });
  });

  it("moving a position in the schematic layout stores nothing on its fixtures", () => {
    const plan = rig();
    const moved = moveItems(plan, ["bar"], { x: 0, y: 3000 }, "schematic");
    expect(moved.positions[0].path).toEqual(plan.positions[0].path);
    expect(moved.positions[0].schematic?.path[0]).toEqual({
      x: -5000,
      y: 5000,
    });
    expect(fixture(moved, "a").schematic).toBeNull();
    expect(
      fixturePlace(fixture(moved, "a"), "schematic", positionsById(moved)).at,
    ).toEqual({ x: -4000, y: 5000 });
  });

  it("moving a fixture in the schematic layout leaves its real place alone", () => {
    const plan = rig();
    const moved = moveItems(plan, ["a"], { x: 100, y: 200 }, "schematic");
    expect(fixture(moved, "a").at).toEqual({ x: -4000, y: 2000 });
    expect(fixture(moved, "a").positionId).toBe("bar");
    expect(fixture(moved, "a").schematic).toEqual({
      at: { x: -3900, y: 2200 },
      rotation: 0,
    });
  });
});

describe("edits", () => {
  it("leaves the plan it was given as it was", () => {
    const plan = rig();
    const before = JSON.stringify(plan);
    moveItems(plan, ["bar", "free"], { x: 10, y: 10 }, "scaled");
    rotateItems(plan, ["a"], 15, "scaled");
    deleteItems(plan, ["bar"]);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it("moves a position's fixtures with it", () => {
    const moved = moveItems(rig(), ["bar"], { x: 0, y: -500 }, "scaled");
    expect(fixture(moved, "a").at).toEqual({ x: -4000, y: 1500 });
    expect(fixture(moved, "a").positionId).toBe("bar");
    expect(fixture(moved, "free").at).toEqual({ x: 0, y: 0 });
  });

  it("hangs a fixture on the position it's dropped on, and takes it off when it leaves", () => {
    const plan = rig();
    const hung = moveItems(plan, ["free"], { x: 0, y: 1990 }, "scaled", 60);
    expect(fixture(hung, "free").positionId).toBe("bar");
    const off = moveItems(plan, ["a"], { x: 0, y: -900 }, "scaled", 60);
    expect(fixture(off, "a").positionId).toBeNull();
  });

  it("finds the nearest position only within reach", () => {
    const plan = rig();
    expect(
      nearestPosition(plan, { x: 0, y: 1900 }, "scaled", 150)?.on.point,
    ).toEqual({ x: 0, y: 2000 });
    expect(nearestPosition(plan, { x: 0, y: 1000 }, "scaled", 150)).toBeNull();
  });

  it("deleting a position leaves its fixtures in place, on none", () => {
    const left = deleteItems(rig(), ["bar"]);
    expect(left.positions).toHaveLength(0);
    expect(left.fixtures).toHaveLength(3);
    expect(fixture(left, "a").positionId).toBeNull();
  });

  it("copies a position with its fixtures, hung on the copy", () => {
    const plan = rig();
    const pasted = pasteClip(
      plan,
      copyItems(plan, ["bar"]),
      { x: 0, y: 1000 },
      "scaled",
    );
    expect(pasted.plan.positions).toHaveLength(2);
    expect(pasted.plan.fixtures).toHaveLength(5);
    const copy = pasted.plan.positions[1];
    expect(copy.id).not.toBe("bar");
    expect(copy.path[0]).toEqual({ x: -5000, y: 3000 });
    const copies = pasted.plan.fixtures.slice(3);
    expect(copies.every((f) => f.positionId === copy.id)).toBe(true);
    expect(copies.map((f) => f.at.y)).toEqual([3000, 3000]);
    expect(new Set(pasted.plan.fixtures.map((f) => f.id)).size).toBe(5);
  });

  it("keeps a copied fixture on its original position when the position isn't copied", () => {
    const plan = rig();
    const pasted = pasteClip(
      plan,
      copyItems(plan, ["a"]),
      { x: 500, y: 0 },
      "scaled",
    );
    const copy = pasted.plan.fixtures[3];
    expect(copy.at).toEqual({ x: -3500, y: 2000 });
    expect(copy.positionId).toBe("bar");
  });

  it("selects the rest of a group", () => {
    const plan = rig();
    plan.fixtures[0].groupId = "g";
    plan.fixtures[2].groupId = "g";
    expect(withGroups(plan, ["a"]).sort()).toEqual(["a", "free"]);
    expect(withGroups(plan, ["b"])).toEqual(["b"]);
  });

  it("moves absolute path data and leaves relative commands alone", () => {
    expect(
      movePathData("M0 0 L10 0 l5 5 H20 V7 A5 5 0 0 1 30 10 Z", {
        x: 100,
        y: 1,
      }),
    ).toBe("M100 1L110 1l5 5 H120V8A5 5 0 0 1 130 11Z");
  });
});

describe("history", () => {
  it("undoes and redoes, and drops what was undone after a new change", () => {
    let h = startHistory("a");
    h = commit(h, "b");
    h = commit(h, "c");
    h = undo(h);
    expect(h.present).toBe("b");
    expect(redo(h).present).toBe("c");
    h = commit(h, "d");
    expect(redo(h).present).toBe("d");
    expect(undo(undo(undo(h))).present).toBe("a");
  });

  it("doesn't record a change that changed nothing", () => {
    const h = startHistory("a");
    expect(commit(h, "a")).toBe(h);
  });
});

describe("arranging", () => {
  it("groups and ungroups", () => {
    const grouped = groupItems(rig(), ["a", "free"]);
    expect(fixture(grouped, "a").groupId).toBe(
      fixture(grouped, "free").groupId,
    );
    expect(fixture(grouped, "a").groupId).not.toBeNull();
    expect(fixture(ungroupItems(grouped, ["a"]), "a").groupId).toBeNull();
  });

  it("brings to the front and sends to the back", () => {
    const ids = (plan: PlanDocument) => plan.fixtures.map((f) => f.id);
    expect(ids(reorderItems(rig(), ["a"], "front"))).toEqual([
      "b",
      "free",
      "a",
    ]);
    expect(ids(reorderItems(rig(), ["free"], "back"))).toEqual([
      "free",
      "a",
      "b",
    ]);
  });

  it("mirrors across the centre line, turning fixtures the other way", () => {
    const mirrored = mirrorItems(rig(), ["bar"], "scaled");
    expect(mirrored.positions[0].path).toEqual([
      { x: 5000, y: 2000 },
      { x: -5000, y: 2000 },
    ]);
    expect(fixture(mirrored, "b")).toMatchObject({
      at: { x: -1000, y: 2000 },
      rotation: -30,
      positionId: "bar",
    });
    expect(fixture(mirrored, "free").at).toEqual({ x: 0, y: 0 });
  });

  it("lines things up, taking a bar's fixtures with it", () => {
    const aligned = alignItems(rig(), ["bar", "free"], "bottom", "scaled");
    expect(aligned.positions[0].path[0].y).toBe(0);
    expect(fixture(aligned, "a").at.y).toBe(0);
    expect(fixture(aligned, "free").at.y).toBe(0);
  });

  it("spaces things evenly between the first and last", () => {
    const plan = rig();
    const spaced = distributeItems(plan, ["a", "b", "free"], "x", "scaled");
    expect(plan.fixtures.map((f) => f.at.x)).toEqual([-4000, 1000, 0]);
    expect(spaced.fixtures.map((f) => f.at.x)).toEqual([-4000, 1000, -1500]);
  });
});

describe("lengths", () => {
  it("shows millimetres, or feet and inches to the half inch", () => {
    expect(formatLength(2400, "metric")).toBe("2400 mm");
    expect(formatLength(2400.25, "metric")).toBe("2400.3 mm");
    expect(formatLength(2590.8, "imperial")).toBe(`8' 6"`);
    expect(formatLength(-2400, "imperial")).toBe(`-7' 10 1/2"`);
    expect(formatLength(0, "imperial")).toBe(`0' 0"`);
    expect(formatHeight(6500, "metric")).toBe("6.5 m");
  });

  it("reads a length typed in either", () => {
    expect(parseLength("2400", "metric")).toBe(2400);
    expect(parseLength("2.4m", "metric")).toBe(2400);
    expect(parseLength("2,4 m", "metric")).toBe(2400);
    expect(parseLength("30 cm", "imperial")).toBe(300);
    expect(parseLength("8'", "metric")).toBeCloseTo(2438.4);
    expect(parseLength(`8' 6"`, "metric")).toBeCloseTo(2590.8);
    expect(parseLength("8ft 6in", "metric")).toBeCloseTo(2590.8);
    expect(parseLength("8' 6", "imperial")).toBeCloseTo(2590.8);
    expect(parseLength(`7' 10 1/2"`, "imperial")).toBeCloseTo(2400.3);
    expect(parseLength("8", "imperial")).toBeCloseTo(2438.4);
    expect(parseLength("-500mm", "imperial")).toBe(-500);
  });

  it("reads back what it shows", () => {
    for (const mm of [0, 304.8, 2590.8, -1524])
      expect(parseLength(formatLength(mm, "imperial"), "imperial")).toBeCloseTo(
        mm,
      );
    expect(parseLength(formatLength(1234.5, "metric"), "imperial")).toBe(
      1234.5,
    );
  });

  it("refuses what isn't a length", () => {
    for (const text of ["", "abc", "2 4", "5 furlongs", '1/0"', "m"])
      expect(parseLength(text, "metric")).toBeNull();
  });
});

describe("labels round a symbol", () => {
  const type = fixtureTypeSchema.parse({
    id: "t",
    name: "Profile",
    // 300 wide, reaching 400 in front of its hanging point and 200 behind.
    symbol: { path: "M-150 -200 H150 V400 h-300 Z" },
  });

  it("measures a symbol from its path, relative commands and all", () => {
    expect(pathBounds(type.symbol.path)).toEqual({
      x0: -150,
      y0: -200,
      x1: 150,
      y1: 400,
    });
    expect(pathBounds("M0 0 C10 20 30 40 50 0 a5 5 0 0 1 10 10")).toEqual({
      x0: 0,
      y0: 0,
      x1: 60,
      y1: 40,
    });
    expect(pathBounds("")).toBeNull();
    expect(symbolReach(type)).toEqual({ front: 400, back: 200, side: 150 });
  });

  it("puts a label clear of the symbol on the side asked for", () => {
    for (const place of [
      "front",
      "behind",
      "left",
      "right",
      "inside",
    ] as const) {
      const [slot] = placeLabel(type, "channel", place, 50);
      expect(placeOf(type, slot)).toBe(place);
    }
    expect(
      placeLabel(type, "channel", "front", 50)[0].offset.y,
    ).toBeGreaterThan(400);
  });

  it("stacks labels that share a side, and keeps the others where they were", () => {
    let labels = placeLabel(type, "channel", "front", 50);
    labels = placeLabel({ ...type, labels }, "colour", "front", 50);
    labels = placeLabel({ ...type, labels }, "unit", "behind", 50);
    const at = (field: string) => labels.find((l) => l.field === field)!.offset;
    expect(at("colour").y).toBeGreaterThan(at("channel").y);
    expect(at("unit").y).toBeLessThan(-200);

    const moved = placeLabel({ ...type, labels }, "channel", "left", 50);
    expect(moved.map((l) => l.field).sort()).toEqual([
      "channel",
      "colour",
      "unit",
    ]);
    // The colour closes up to where the channel was.
    expect(moved.find((l) => l.field === "colour")!.offset).toEqual(
      at("channel"),
    );
  });

  it("takes a label off, keeping a frame it was given when it moves", () => {
    const labels = placeLabel(type, "channel", "front", 50).map((l) => ({
      ...l,
      frame: "hexagon" as const,
    }));
    expect(
      placeLabel({ ...type, labels }, "channel", "behind", 50)[0].frame,
    ).toBe("hexagon");
    expect(placeLabel({ ...type, labels }, "channel", null, 50)).toEqual([]);
  });
});

describe("gel colours", () => {
  it("reads the usual ways of writing a gel number", () => {
    const lee = gelColour("L201");
    expect(lee).toMatch(/^#[0-9a-f]{6}$/);
    for (const written of ["201", "l201", "Lee 201", "L 201", "E201", "L-201"])
      expect(gelColour(written)).toBe(lee);
    expect(gelColour("R02")).toBe(gelColour("Rosco 2"));
    expect(gelColour("R02")).not.toBe(gelColour("L002"));
    expect(gelColour("L079")).toBe(gelColour("79"));
  });

  it("uses the first gel it knows of several", () => {
    expect(gelColour("L201 + L253")).toBe(gelColour("L201"));
    expect(gelColour("L9999 / R80")).toBe(gelColour("R80"));
    expect(gelColour("L201 and frost")).toBe(gelColour("L201"));
  });

  it("gives nothing for what it doesn't know", () => {
    for (const written of ["", "O/W", "N/C", "L9999", "G990", "warm", "L20x"])
      expect(gelColour(written)).toBeNull();
  });

  it("knows a dark colour from a light one", () => {
    expect(isDark(gelColour("L181")!)).toBe(true);
    expect(isDark(gelColour("L201")!)).toBe(false);
    expect(isDark("#ffffff")).toBe(false);
  });
});

describe("dimensions", () => {
  it("fixes an end to the nearest point of a thing, and follows it", () => {
    const plan = rig();
    const [a, b] = plan.fixtures;
    const near = anchorNear(
      plan,
      { x: a.at.x + 30, y: a.at.y - 20 },
      "scaled",
      100,
    );
    expect(near).toEqual({ ref: { id: a.id, point: 0 }, at: a.at });
    expect(
      anchorNear(plan, { x: a.at.x + 300, y: a.at.y }, "scaled", 100)?.ref.id,
    ).not.toBe(a.id);

    const dimension = shapeSchema.parse({
      id: "d",
      layerId: plan.layers[0].id,
      kind: "dimension",
      from: a.at,
      to: { x: 9, y: 9 },
      fromRef: near!.ref,
      toRef: { id: b.id, point: 0 },
    });
    if (dimension.kind !== "dimension") throw new Error("not a dimension");
    const moved = moveItems(
      { ...plan, shapes: [dimension] },
      [b.id],
      { x: 500, y: 0 },
      "scaled",
      60,
    );
    const ends = dimensionEnds(moved, dimension, "scaled");
    expect(ends.from).toEqual(a.at);
    expect(ends.to.x).toBeCloseTo(b.at.x + 500);
    // Moving the dimension itself leaves fixed ends where they are.
    const dragged = moveItems(moved, ["d"], { x: 100, y: 100 }, "scaled", 60);
    expect(dragged.shapes[0]).toMatchObject({ from: a.at, to: { x: 9, y: 9 } });
  });

  it("falls back to where an end was when its thing has gone", () => {
    const plan = rig();
    const dimension = shapeSchema.parse({
      id: "d",
      layerId: plan.layers[0].id,
      kind: "dimension",
      from: { x: 1, y: 2 },
      to: { x: 3, y: 4 },
      fromRef: { id: "gone", point: 0 },
    });
    if (dimension.kind !== "dimension") throw new Error("not a dimension");
    expect(dimensionEnds(plan, dimension, "scaled")).toEqual({
      from: { x: 1, y: 2 },
      to: { x: 3, y: 4 },
    });
  });
});

describe("cells of a fixture", () => {
  const batten = (over: Record<string, unknown> = {}) =>
    ({
      channel: "11",
      dimmer: "",
      circuit: "",
      universe: 2,
      address: 101,
      colour: "L201",
      otherCells: [],
      ...over,
    }) as unknown as Parameters<typeof cellsOf>[0];

  it("gives a fixture its type's cells, the first from its own fields", () => {
    const cells = cellsOf(batten(), 3);
    expect(cells).toHaveLength(3);
    expect(cells[0]).toMatchObject({ channel: "11", address: 101 });
    expect(cells[2]).toMatchObject({ channel: "", address: null });
  });

  const batten4 = (modes: { name: string; addresses: number }[]) =>
    ({ cells: 4, modes }) as unknown as Parameters<typeof numberCells>[1];

  it("numbers later cells on from the first", () => {
    const numbered = numberCells(batten(), batten4([]));
    expect(numbered.otherCells.map((cell) => cell.channel)).toEqual([
      "12",
      "13",
      "14",
    ]);
    expect(numbered.otherCells[2]).toMatchObject({ universe: 2, address: 104 });
    expect(fieldText(numbered, "channel")).toBe("11-14");
    expect(fieldText(numbered, "address")).toBe("2/101-104");
  });

  it("leaves a cell that would pass the end of the universe without an address", () => {
    const numbered = numberCells(batten({ address: 511 }), batten4([]));
    expect(numbered.otherCells.map((cell) => cell.address)).toEqual([
      512,
      null,
      null,
    ]);
  });

  it("spaces cells by their share of the mode's addresses", () => {
    const type = batten4([
      { name: "12-channel", addresses: 12 },
      { name: "14-channel", addresses: 14 },
      { name: "Grouped", addresses: 3 },
    ]);
    expect(addressesTaken(type, "12-channel")).toEqual({
      all: 12,
      each: 3,
      stride: 3,
    });
    const spaced = spaceCells(batten({ mode: "12-channel" }), type);
    expect(spaced.otherCells.map((cell) => cell.address)).toEqual([
      104, 107, 110,
    ]);
    expect(spaced.otherCells[0].channel).toBe("");
    expect(fieldText(spaced, "address")).toBe("2/101");
    // Addresses left over go with the last cell, so the whole fixture is covered.
    expect(cellAddresses(type, "14-channel", 0)).toBe(3);
    expect(cellAddresses(type, "14-channel", 3)).toBe(5);
    // Fewer addresses than cells: the cells run as one.
    expect(addressesTaken(type, "Grouped")).toEqual({
      all: 3,
      each: 3,
      stride: 0,
    });
    const grouped = spaceCells(batten({ mode: "Grouped" }), type);
    expect(grouped.otherCells.map((cell) => cell.address)).toEqual([
      101, 101, 101,
    ]);
    expect(fieldText(grouped, "address")).toBe("2/101");
    // No mode chosen among several: one address for each cell, as a dimmed batten.
    expect(addressesTaken(type, "")).toEqual({ all: 4, each: 1, stride: 1 });
  });

  it("lists what isn't a run once each", () => {
    const changed = withCell(
      withCell(batten(), 1, { colour: "L201", channel: "20" }),
      2,
      { colour: "L106" },
    );
    expect(fieldText(changed, "colour")).toBe("L201, L106");
    expect(fieldText(changed, "channel")).toBe("11, 20");
    expect(joined(["", "5", ""])).toBe("5");
  });
});

describe("a sheet across several pages", () => {
  it("covers the whole sheet, each page repeating the edge of the last", () => {
    // A1 landscape on A4.
    const grid = tiling(841, 594, [210, 297]);
    expect(grid.tiles).toHaveLength(grid.rows * grid.columns);
    const first = grid.tiles[0];
    const last = grid.tiles[grid.tiles.length - 1];
    expect(first.x).toBeLessThanOrEqual(0);
    expect(first.y).toBeLessThanOrEqual(0);
    expect(last.x + grid.printWidth).toBeGreaterThanOrEqual(841);
    expect(last.y + grid.printHeight).toBeGreaterThanOrEqual(594);
    expect(grid.tiles[1].x - first.x).toBe(grid.printWidth - TILE_OVERLAP);
  });

  it("turns the paper whichever way needs fewer pages", () => {
    // A3 landscape fits two A4 pages upright, not three turned.
    const grid = tiling(420, 297, [210, 297]);
    expect(grid.tiles.length).toBeLessThanOrEqual(4);
    const other = tiling(297, 420, [210, 297]);
    expect(other.tiles).toHaveLength(grid.tiles.length);
  });

  it("puts a sheet that fits on one page", () => {
    expect(tiling(150, 100, [210, 297]).tiles).toHaveLength(1);
  });
});

describe("fitting the sheet to the drawing", () => {
  const wide = (): PlanDocument => {
    const plan = newPlan("Fit");
    return planDocumentSchema.parse({
      ...plan,
      positions: [
        {
          id: "far",
          layerId: plan.layers[0].id,
          name: "LX 9",
          kind: "bar",
          path: [
            { x: 20000, y: 30000 },
            { x: 38000, y: 30000 },
          ],
          nameOffset: { x: -1500, y: 600 },
          nameSizePaperMm: 5,
          nameItalic: true,
          heightShown: false,
          z: 6000,
          nameShown: "both",
        },
      ],
    });
  };

  it("writes a moved name where it was put, mirrored at the far end", () => {
    const [position] = wide().positions;
    const [start, end] = positionNames(position, "scaled", "metric", 50);
    expect(start).toMatchObject({
      text: "LX 9",
      at: { x: 18500, y: 30600 },
      anchor: "middle",
      size: 250,
      italic: true,
    });
    expect(end.at).toEqual({ x: 39500, y: 30600 });
  });

  it("moves and scales the sheet so everything is inside the border", () => {
    const plan = wide();
    expect(outsideBorder(plan, "scaled")).toBe(true);
    const fitted = fitSheet(plan, "scaled");
    expect(outsideBorder(fitted, "scaled")).toBe(false);
    // 21 m of bar and its names don't fit A1 at 1:25 beside the title block, and do at 1:50.
    expect(fitted.page.scale).toBe(50);
    // The drawing is clear of the title block's column or strip.
    const box = drawnBox(fitted, "scaled")!;
    const { centre, widthMm, heightMm } = sheet(fitted, "scaled");
    const block = titleBlockPaperSize(fitted, 50);
    const margin = fitted.page.marginPaperMm * 50;
    const clearOfColumn =
      box.x1 <= centre.x + widthMm / 2 - margin - block.width * 50;
    const clearOfStrip =
      box.y0 >= centre.y - heightMm / 2 + margin + block.height * 50;
    expect(clearOfColumn || clearOfStrip).toBe(true);
  });

  it("fits the schematic layout without moving the scaled one", () => {
    const plan = wide();
    const fitted = fitSheet(plan, "schematic");
    expect(fitted.page.centre).toEqual(plan.page.centre);
    expect(fitted.page.schematic).not.toBeNull();
  });
});

describe("a number that would hide a small symbol", () => {
  /** Lights 300 mm apart up a vertical bar, each with a plain channel number inside it. */
  const boom = (path: string, sizePaperMm: number, apart = 300) => {
    const plan = newPlan("Boom");
    return planDocumentSchema.parse({
      ...plan,
      positions: [
        {
          id: "rail",
          layerId: plan.layers[0].id,
          name: "Rail",
          kind: "bar",
          path: [
            { x: 0, y: 0 },
            { x: 0, y: 3000 },
          ],
        },
      ],
      fixtureTypes: [
        {
          id: "t",
          name: "Light",
          symbol: { path },
          labels: [
            {
              field: "channel",
              offset: { x: 0, y: 0 },
              sizePaperMm,
            },
          ],
        },
      ],
      fixtures: ["(42)", "2", "(45)", "(45)", "46"].map((channel, i) => ({
        id: `f${i}`,
        layerId: plan.layers[0].id,
        typeId: "t",
        positionId: "rail",
        at: { x: 0, y: 500 + i * apart },
        // Pointing across the stage, so "behind" is along the row of lights' backs.
        rotation: 90,
        channel,
      })),
    });
  };
  const PROFILE = "M-80 -350 H80 V350 H-80 Z";
  const LED = "M-60 -40 H60 V40 H-60 Z";
  /** Each fixture's channel label, as the plan's point it's written at. */
  const written = (plan: PlanDocument) =>
    planTexts(plan, "scaled")
      .filter((text) => text.kind === "label")
      .map((text) => ({ id: text.ownerId, text: text.text, at: text.at }));

  it("leaves a bracketed number on a profile long enough to hold it", () => {
    const plan = boom(PROFILE, 2.5);
    expect(movedLabels(plan, "scaled").size).toBe(0);
    for (const [i, label] of written(plan).entries())
      expect(label).toMatchObject({ id: `f${i}`, at: plan.fixtures[i].at });
  });

  it("writes a number beside a symbol too small for it, clear of every other fixture", () => {
    const plan = boom(LED, 2.5);
    const moved = movedLabels(plan, "scaled");
    expect(moved.size).toBe(5);
    const reach = { side: 60, front: 40, back: 40 };
    for (const label of written(plan))
      for (const other of plan.fixtures) {
        if (other.id === label.id) continue;
        const local = rotate(sub(label.at, other.at), -other.rotation);
        const on =
          Math.abs(local.x) < reach.side &&
          local.y < reach.front &&
          local.y > -reach.back;
        expect(on, `${label.text} on ${other.channel}`).toBe(false);
      }
  });

  it("keeps a number on its own symbol when there's no clear side", () => {
    // Packed solid in a block: every side of the middle light has a neighbour.
    const plan = boom(LED, 2.5, 90);
    const packed: PlanDocument = {
      ...plan,
      fixtures: [
        ...plan.fixtures,
        ...plan.fixtures.flatMap((fixture, i) =>
          [-1, 1].flatMap((n) =>
            [1, 2, 3].map((k) => ({
              ...fixture,
              id: `g${i}${n}${k}`,
              at: { x: fixture.at.x + n * k * 85, y: fixture.at.y },
            })),
          ),
        ),
      ],
    };
    const middle = packed.fixtures[2];
    expect(movedLabels(packed, "scaled").get(middle.id)).toBeUndefined();
    expect(written(packed).find((label) => label.id === middle.id)!.at).toEqual(
      middle.at,
    );
  });

  it("leaves a dragged label where it was put", () => {
    const plan = boom(LED, 2.5);
    plan.fixtures[0].labelOffsets = { channel: { x: 5, y: 5 } };
    expect(movedLabels(plan, "scaled").has("f0")).toBe(false);
  });
});

describe("a note's background", () => {
  const note = {
    at: { x: 1000, y: 2000 },
    text: "35\n36",
    sizePaperMm: 2,
    bold: false,
    rotation: 0,
    align: "right" as const,
  };

  it("covers every line of the text, and a little more", () => {
    // At 1:50 the text is 100 mm high, two digits are 111.2 mm wide and the box reaches 15 mm past.
    const [a, , c] = noteBox(note, 50);
    expect(c.x).toBeCloseTo(1015);
    expect(a.x).toBeCloseTo(1000 - 111.2 - 15);
    expect(c.y - a.y).toBeCloseTo(2 * 120 + 30);
    expect((a.y + c.y) / 2).toBeCloseTo(2000);
  });

  it("turns with the note", () => {
    const [a, b] = noteBox({ ...note, rotation: 90 }, 50);
    expect(a.x).toBeCloseTo(b.x);
    expect(b.y - a.y).toBeCloseTo(111.2 + 30);
  });

  it("reads lines broken the way text from elsewhere breaks them", () => {
    expect(textLines("a\u2028b\r\nc\nd")).toEqual(["a", "b", "c", "d"]);
  });

  it("measures text by each character's own width", () => {
    expect(textWidth("29 30", 10)).toBeCloseTo(4 * 5.56 + 2.78);
    expect(textWidth("IND", 10)).toBeCloseTo(2.78 + 7.22 + 7.22);
  });

  it("is none for a note saved before notes had one", () => {
    const plan = newPlan("Old");
    const saved = {
      ...plan,
      notes: [{ id: "n", layerId: plan.layers[0].id, at: note.at, text: "x" }],
    };
    expect(planDocumentSchema.parse(saved).notes[0].background).toBeNull();
  });
});

describe("heights on a boom", () => {
  /** A boom with one light beside it, and a bar across the stage. */
  function boomRig(): PlanDocument {
    const plan = rig();
    const layerId = plan.layers[0].id;
    return planDocumentSchema.parse({
      ...plan,
      fixtureTypes: [
        {
          id: "type",
          name: "Profile",
          symbol: { path: "M0 0" },
          labels: [{ field: "height", offset: { x: 300, y: 0 } }],
        },
      ],
      positions: [
        ...plan.positions,
        {
          id: "boom",
          layerId,
          name: "Boom SL",
          kind: "boom",
          path: [{ x: -6000, y: 0 }],
          z: 3000,
          zBottom: 1200,
        },
      ],
      fixtures: [
        ...plan.fixtures,
        {
          id: "low",
          layerId,
          typeId: "type",
          positionId: "boom",
          at: { x: -6300, y: 0 },
          z: 1500,
        },
      ],
    });
  }

  it("writes a boom's bottom and top after its name", () => {
    const [boom] = boomRig().positions.slice(-1);
    expect(positionNameText(boom, "metric")).toBe("Boom SL (1.2 m to 3 m)");
    expect(positionNameText({ ...boom, zBottom: null }, "metric")).toBe(
      "Boom SL (3 m)",
    );
    expect(positionNameText({ ...boom, heightShown: false }, "metric")).toBe(
      "Boom SL",
    );
  });

  it("opens a plan saved before booms had a bottom height", () => {
    const { zBottom: _, ...old } = boomRig().positions.slice(-1)[0];
    expect(
      planDocumentSchema.parse({ ...boomRig(), positions: [old] }).positions[0]
        .zBottom,
    ).toBeNull();
  });

  it("labels a fixture with its own height, or its position's", () => {
    const plan = boomRig();
    expect(cellLabelText(fixture(plan, "low"), "height", plan)).toBe("1.5 m");
    const own = { ...fixture(plan, "low"), z: null };
    expect(cellLabelText(own, "height", plan)).toBe("3 m");
    // A bar with no height known, and a fixture on nothing, have none to write.
    expect(cellLabelText(fixture(plan, "a"), "height", plan)).toBe("");
    expect(cellLabelText(fixture(plan, "free"), "height", plan)).toBe("");
    expect(
      cellLabelText(fixture(plan, "low"), "height", {
        ...plan,
        page: { ...plan.page, units: "imperial" },
      }),
    ).toMatch(/'/);
  });

  it("draws the height label, and follows the height when it changes", () => {
    const plan = boomRig();
    const heights = (p: PlanDocument) =>
      planTexts(p, "scaled")
        .filter((text) => text.field === "height")
        .map((text) => text.text);
    expect(heights(plan)).toEqual(["1.5 m"]);
    const raised = {
      ...plan,
      fixtures: plan.fixtures.map((f) =>
        f.id === "low" ? { ...f, z: 2400 } : f,
      ),
    };
    expect(heights(raised)).toEqual(["2.4 m"]);
  });

  it("keeps a fixture on its boom when it's dragged a short way", () => {
    const plan = boomRig();
    const nudged = moveItems(
      plan,
      ["low"],
      { x: -400, y: 200 },
      "scaled",
      60,
      2000,
    );
    expect(fixture(nudged, "low").positionId).toBe("boom");
    // Dragged well away, it comes off. Dropped on a bar, it hangs there.
    const away = moveItems(
      plan,
      ["low"],
      { x: 0, y: -5000 },
      "scaled",
      60,
      2000,
    );
    expect(fixture(away, "low").positionId).toBeNull();
    const hung = moveItems(
      plan,
      ["low"],
      { x: 3000, y: 2000 },
      "scaled",
      60,
      2000,
    );
    expect(fixture(hung, "low").positionId).toBe("bar");
    // A fixture on a bar still comes off it when dragged clear.
    const off = moveItems(plan, ["a"], { x: 0, y: -900 }, "scaled", 60, 2000);
    expect(fixture(off, "a").positionId).toBeNull();
  });
});
