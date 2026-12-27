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
  distributeItems,
  groupItems,
  mirrorItems,
  reorderItems,
  ungroupItems,
} from "../src/canvas/arrange";
import { place, project } from "../src/canvas/geometry";
import { commit, redo, startHistory, undo } from "../src/canvas/history";
import { fixturePlace, positionsById } from "../src/canvas/layout";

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
