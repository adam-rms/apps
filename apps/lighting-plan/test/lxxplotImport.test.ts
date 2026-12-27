import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { importLxxplot } from "../src/exchange/lxxplot";
import { planDocumentSchema, readPlan, writePlan } from "../src/model";

// A made-up plan. Nothing in it comes from a real show.
const source = readFileSync(
  new URL("./example.lxxplot", import.meta.url),
  "utf8",
);
const { plan, pendingBackdrops, warnings, symbols } = importLxxplot(source);
const layerId = (name: string) =>
  plan.layers.find((layer) => layer.name === name)!.id;

describe("importLxxplot", () => {
  it("makes a plan document that saves and opens again", () => {
    expect(planDocumentSchema.safeParse(plan).success).toBe(true);
    const opened = readPlan(JSON.parse(JSON.stringify(writePlan(plan))));
    expect(opened).toEqual({ ok: true, plan });
  });

  it("brings the plan's details and page across", () => {
    expect(plan.name).toBe("The Winter Revue");
    expect(importLxxplot(source, { name: "House rig" }).plan.name).toBe(
      "House rig",
    );
    expect(plan.info).toMatchObject({
      show: "The Winter Revue",
      venue: "Harbour Hall",
      designer: "Sam Example",
    });
    expect(plan.page).toMatchObject({
      widthPaperMm: 296.7,
      heightPaperMm: 419.8,
      scale: 50,
      keyShown: true,
    });
    // The origin is 400 points across and 590 down a page whose centre is at 420.5, 595.
    expect(plan.page.centre.x).toBeCloseTo((20.5 / 56.6929) * 1000, 0);
    expect(plan.page.centre.y).toBeCloseTo((-5 / 56.6929) * 1000, 0);
    // The file's title block is drawn as it was, so the editor's own is off.
    expect(plan.page.titleBlock).toMatchObject({
      shown: false,
      corner: "bottom-left",
    });
  });

  it("brings layers across in order", () => {
    expect(
      plan.layers.map((l) => [
        l.name,
        l.visible,
        l.locked,
        l.printed,
        l.greyed,
      ]),
    ).toEqual([
      ["Set & masking", true, true, true, true],
      ["Rig", true, false, true, false],
      ["Title", false, true, false, false],
    ]);
  });

  it("turns a position into a bar in millimetres", () => {
    expect(plan.positions).toHaveLength(1);
    const [bar] = plan.positions;
    expect(bar).toMatchObject({
      name: "LX 1",
      kind: "bar",
      layerId: layerId("Rig"),
      z: 5000,
      nameShown: "start",
    });
    // It starts 300 points left of the origin and 100 points upstage of it, and is 10m long.
    expect(bar.path[0].x).toBeCloseTo(-5291.7, 0);
    expect(bar.path[0].y).toBeCloseTo(1763.9, 0);
    expect(bar.path[1].x - bar.path[0].x).toBeCloseTo(10_000, 0);
  });

  it("brings a fixture's place, direction and paperwork across", () => {
    const fixture = plan.fixtures[0];
    expect(fixture).toMatchObject({
      id: "11111111-2222-4333-8444-555555555555",
      typeId: "fres-1k",
      layerId: layerId("Rig"),
      unit: "3",
      channel: "12",
      dimmer: "1/101",
      universe: 1,
      address: 101,
      colour: "L201",
      purpose: "Front wash <warm>",
    });
    expect(fixture.at.x).toBeCloseTo(1000, 0);
    expect(fixture.at.y).toBeCloseTo(1763.9, 0);
    // 90 degrees clockwise in the file is 270 anticlockwise here.
    expect(fixture.rotation).toBe(270);
    // Focused at 400, 600 in the file, which is the origin, so it has no focus point.
    expect(fixture.focus).toBeNull();
  });

  it("hangs a fixture on the nearest bar, and drops it below", () => {
    const [onBar, free] = plan.fixtures;
    expect(onBar.positionId).toBe(plan.positions[0].id);
    // The bar is at 5m and the fixture hangs 40cm below it.
    expect(onBar.z).toBeCloseTo(4600, 0);
    // The second fixture is 3.5m downstage of the bar, out of reach.
    expect(free.positionId).toBeNull();
    expect(free.z).toBeNull();
    expect(
      importLxxplot(source, { attachWithinMm: 4000 }).plan.fixtures[1]
        .positionId,
    ).not.toBeNull();
  });

  it("puts a label where the file had it, in the symbol's own frame", () => {
    const type = plan.fixtureTypes.find(
      (candidate) => candidate.id === "fres-1k",
    )!;
    expect(type.labels).toHaveLength(1);
    // The label's box is centred 0.7 points left of the fixture on the page. The fixture
    // points stage left, so that's behind it: -y in its own frame.
    expect(type.labels[0]).toMatchObject({
      field: "unit",
      frame: "none",
      bold: false,
    });
    expect(type.labels[0].offset.x).toBeCloseTo(0, 0);
    expect(type.labels[0].offset.y).toBeCloseTo(-12.2, 0);
    expect(type.labels[0].sizePaperMm).toBeCloseTo(2.12, 2);
    expect(plan.fixtures[0].labelOffsets).toEqual({});
  });

  it("keeps a fixture's colour-coding, and hides labels the file didn't draw", () => {
    // The first fixture is filled blue. The second has no fill.
    expect(plan.fixtures[0].fill).toBe("#0000ff");
    expect(plan.fixtures[1].fill).toBeNull();
    expect(plan.fixtures[0].hiddenLabels).toEqual([]);

    // A second fixture of the same type with a unit number but no label drawn for it.
    const twice = source
      .replace("<kid>missing-type</kid>", "<kid>fres-1k</kid>")
      .replace('<info k="num" v="" />', '<info k="num" v="4" />');
    const [first, second] = importLxxplot(twice).plan.fixtures;
    expect(first.hiddenLabels).toEqual([]);
    expect(second.unit).toBe("4");
    expect(second.hiddenLabels).toEqual(["unit"]);
  });

  it("brings fixture types across with this editor's symbols, never the file's", () => {
    const [fresnel, led, unknown] = plan.fixtureTypes;
    expect(fresnel).toMatchObject({
      id: "fres-1k",
      name: "Example 1kW Fresnel",
      shortName: '6" Fresnel',
      wattage: 1000,
      weightKg: 5.3,
      lamp: "T/19",
      frameSize: "185mm",
      modes: [],
    });
    // A 1 kW fresnel the library doesn't know by name gets the symbol for its class.
    expect(fresnel.symbol.key).toBe("generic-fresnel-1200");
    expect(fresnel.symbol.path).not.toBe("");
    expect(led.symbol.key).toBe("generic-par-led");
    // A type the file doesn't describe has nothing to go on, so it's a plain box.
    expect(unknown.symbol.key).toBeNull();
    expect(led.modes).toEqual([{ name: "4ch", addresses: 3 }]);
    expect(unknown).toMatchObject({
      id: "missing-type",
      name: "Unknown fixture",
    });
    expect(plan.fixtures[1].typeId).toBe("missing-type");
    expect(warnings.some((warning) => warning.includes("missing-type"))).toBe(
      true,
    );

    const chosen = importLxxplot(source, {
      chooseSymbol: (type) => ({
        key: `library/${type.kind}`,
        path: "M 0 0 H 10",
      }),
    }).plan.fixtureTypes;
    expect(chosen[0].symbol).toEqual({
      key: "library/fres",
      path: "M 0 0 H 10",
      detailPath: "",
    });
    expect(chosen[1].symbol.key).toBe("library/rgb");
    // The outline drawn inside the file for the LED type is nowhere in the plan.
    expect(JSON.stringify(plan)).not.toContain("-5 -5");
  });

  it("brings drawn shapes across", () => {
    const kinds = plan.shapes.map((shape) => shape.kind);
    expect(kinds).toEqual(["rectangle", "polyline", "path", "path"]);
    const [rectangle, line, curve, path] = plan.shapes;
    expect(rectangle).toMatchObject({
      kind: "rectangle",
      layerId: layerId("Set & masking"),
      fill: "rgba(128,128,128,0.25)",
      stroke: { colour: "#ff0000", widthPaperMm: 0.706 },
      groupId: null,
    });
    expect(rectangle.kind === "rectangle" && rectangle.widthMm).toBeCloseTo(
      5291.7,
      0,
    );
    expect(line.kind === "polyline" && line.points).toHaveLength(2);
    expect(curve.kind === "path" && curve.d).toMatch(/^M \S+ \S+ C /);
    // The path was in a group, so it carries the group's id.
    expect(path.groupId).not.toBeNull();
    expect(path.kind === "path" && path.d).toMatch(/^M .* L .* C /);
  });

  it("draws the title block as the file had it, and nothing from inside the key", () => {
    const drawn = plan.notes.filter(
      (note) => note.layerId === layerId("Title"),
    );
    expect(drawn.map((note) => note.text)).toEqual([
      "The Winter Revue",
      "Drawn for the get-in\nNot to scale",
    ]);
    // They're one group, so the member can move or delete the block as one thing.
    expect(drawn[0].groupId).not.toBeNull();
    expect(drawn[1].groupId).toBe(drawn[0].groupId);
    expect(
      plan.shapes.every((shape) => shape.layerId !== layerId("Title")),
    ).toBe(true);
  });

  it("hands pictures back to be saved as files", () => {
    expect(plan.backdrops).toEqual([]);
    expect(pendingBackdrops).toHaveLength(1);
    const [picture] = pendingBackdrops;
    expect(picture.type).toBe("png");
    expect(picture.base64.startsWith("iVBORw0KGgo")).toBe(true);
    expect(picture.backdrop).toMatchObject({
      layerId: layerId("Set & masking"),
      opacity: 0.5,
      rotation: 90,
    });
    expect(picture.backdrop.widthMm).toBeCloseTo(3527.8, 0);
  });

  it("says how each type in use found its symbol", () => {
    // Only the fresnel has a fixture of a type the file describes.
    expect(symbols).toEqual([
      {
        typeId: "fres-1k",
        name: "Example 1kW Fresnel",
        fixtures: 1,
        how: "generic",
        symbolKey: "generic-fresnel-1200",
      },
    ]);
    // A type nothing fits is named, so the member knows to choose its symbol.
    const odd = importLxxplot(
      source
        .replace("<kind>fres</kind>", "<kind>misc</kind>")
        .replace("Example 1kW Fresnel", "Glitter cannon"),
    );
    expect(odd.symbols[0]).toMatchObject({ how: "none", symbolKey: null });
    expect(odd.plan.fixtureTypes[0].symbol.key).toBeNull();
    expect(odd.warnings.join(" ")).toContain(
      'The symbol library has nothing for "Glitter cannon", so it\'s drawn as a plain box.',
    );
  });

  it("says what it couldn't bring across", () => {
    expect(warnings.some((warning) => warning.includes("LXHologram"))).toBe(
      true,
    );
  });

  it("turns free text into notes", () => {
    const withNote = source.replace(
      "<class>LXHologram</class>",
      "<class>LXTextfield</class>\n<text>Tab line</text>\n<align>1</align>\n<font_name>Helvetica-BoldOblique</font_name>\n<font_size>12.000000</font_size>\n<stColor>1.000000 , 0.000000 , 0.000000 , 1.000000</stColor>",
    );
    const [note] = importLxxplot(withNote).plan.notes;
    expect(note).toMatchObject({
      text: "Tab line",
      align: "right",
      bold: true,
      italic: true,
      colour: "#ff0000",
    });
    expect(note.sizePaperMm).toBeCloseTo(4.23, 2);
    // Its box is 1 to 4 points across, so its right edge is 396 points left of the origin.
    expect(note.at.x).toBeCloseTo((-396 / 56.6929) * 1000, 0);
  });
});
