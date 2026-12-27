import { describe, expect, it } from "vitest";
import { newPlan, planDocumentSchema } from "../src/model";
import { hintFor, isEmpty } from "../src/help/hints";
import {
  GUIDE,
  SELECTION_HINTS,
  SHORTCUTS,
  TOOL_HINTS,
  TOOL_TIPS,
} from "../src/help/text";

const TOOLS = [
  "select",
  "pan",
  "position",
  "fixture",
  "line",
  "rectangle",
  "ellipse",
  "note",
  "dimension",
];

function plan() {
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
        id: "light",
        layerId,
        typeId: "type",
        positionId: "bar",
        at: { x: 0, y: 2000 },
      },
    ],
    shapes: [
      {
        id: "wall",
        layerId,
        kind: "polyline",
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
      {
        id: "rostrum",
        layerId,
        kind: "rectangle",
        at: { x: 0, y: 0 },
        widthMm: 2000,
        heightMm: 1000,
      },
    ],
    notes: [{ id: "note", layerId, at: { x: 0, y: 0 }, text: "Tabs" }],
  });
}

describe("help text", () => {
  it("has a tooltip and a hint for every tool", () => {
    for (const tool of TOOLS) {
      expect(TOOL_TIPS[tool], tool).toBeTruthy();
      expect(TOOL_HINTS[tool], tool).toBeTruthy();
    }
  });

  it("closes every bold and key mark it opens", () => {
    const all = [
      ...Object.values(TOOL_HINTS),
      ...Object.values(SELECTION_HINTS),
      ...GUIDE.flatMap((section) => section.body.flat()),
    ];
    for (const text of all) {
      expect((text.match(/\*\*/g) ?? []).length % 2, text).toBe(0);
      expect((text.match(/`/g) ?? []).length % 2, text).toBe(0);
    }
  });

  it("gives each guide section its own id and each shortcut one line", () => {
    const ids = GUIDE.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    const does = SHORTCUTS.flatMap((group) => group.items.map((i) => i.does));
    expect(new Set(does).size).toBe(does.length);
  });
});

describe("hintFor", () => {
  const p = plan();
  const hint = (tool: string, selection: string[] = [], readOnly = false) =>
    hintFor({ tool, plan: p, selection, readOnly });

  it("shows the tool's hint while a drawing tool is in hand", () => {
    expect(hint("fixture", ["light"])).toBe(TOOL_HINTS.fixture);
    expect(hint("measure")).toBe(TOOL_HINTS.measure);
  });

  it("follows what's selected with the select tool", () => {
    expect(hint("select")).toBe(TOOL_HINTS.select);
    expect(hint("select", ["light"])).toBe(SELECTION_HINTS.fixture);
    expect(hint("select", ["bar"])).toBe(SELECTION_HINTS.position);
    expect(hint("select", ["wall"])).toBe(SELECTION_HINTS.line);
    expect(hint("select", ["rostrum"])).toBe(SELECTION_HINTS.sized);
    expect(hint("select", ["note"])).toBe(SELECTION_HINTS.note);
    expect(hint("select", ["light", "bar"])).toBe(SELECTION_HINTS.several);
  });

  it("tells a member who can't change the plan why", () => {
    expect(hint("select", ["light"], true)).toBe(SELECTION_HINTS.readOnly);
  });

  it("knows an empty plan", () => {
    expect(isEmpty(newPlan("Empty"))).toBe(true);
    expect(isEmpty(p)).toBe(false);
  });
});
