import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTypedLength } from "../src/exchange/lxxplot/lengths";
import {
  allItems,
  parsePlot,
  PlotFormatError,
  toMetres,
} from "../src/exchange/lxxplot/parsePlot";
import type { FixtureItem, Item } from "../src/exchange/lxxplot/types";
import { parseXml, XmlParseError } from "../src/exchange/lxxplot/xml";

// A made-up plan. Nothing in it comes from a real show.
const source = readFileSync(
  new URL("./example.lxxplot", import.meta.url),
  "utf8",
);
const plan = parsePlot(source);
const layer = (name: string) =>
  plan.layers.find((candidate) => candidate.name === name)!;
const only = <T extends Item["type"]>(name: string, type: T) =>
  layer(name).items.filter(
    (item): item is Extract<Item, { type: T }> => item.type === type,
  );

describe("parsePlot", () => {
  it("reads the plan's details, page and origin", () => {
    expect(plan.show).toBe("The Winter Revue");
    expect(plan.venue).toBe("Harbour Hall");
    expect(plan.designer).toBe("Sam Example");
    expect(plan.fileVersion).toBe("4.200000");
    expect(plan.page).toEqual({ width: 841, height: 1190, singlePage: true });
    // The file's origin is 600 points up from the bottom of a 1190 point page.
    expect(plan.origin).toEqual({ x: 400, y: 590 });
    expect(plan.grid).toEqual({ show: false, snap: true });
  });

  it("measures the scale from a fixture's drop", () => {
    // The type hangs 40cm down, and the fixture holds that as 22.677 points: 1:50.
    expect(plan.scale).toMatchObject({
      ratio: 50,
      source: "measured",
      unitsLabel: "Scale Meters",
    });
    expect(plan.scale.pointsPerMetre).toBeCloseTo(56.6929, 3);
    expect(plan.defaultHeightMetres).toBeCloseTo(5, 3);
  });

  it("falls back to the units' name, then to 1:50 with a warning", () => {
    const noDrops = source.replace(/<info k="adj_z"[^>]*>\n/g, "");
    expect(parsePlot(noDrops).scale.source).toBe("units");
    const unknown = parsePlot(noDrops.replace("Scale Meters", "Cubits"));
    expect(unknown.scale).toMatchObject({ ratio: 50, source: "assumed" });
    expect(unknown.warnings.join(" ")).toContain("Cubits");
  });

  it("reads layers in order with their flags", () => {
    expect(
      plan.layers.map((l) => [l.name, l.visible, l.selectable, l.dimmed]),
    ).toEqual([
      ["Set & masking", true, false, true],
      ["Rig", true, true, false],
      ["Title", false, false, false],
    ]);
  });

  it("turns shapes over so y runs down the page", () => {
    const [rect] = only("Set & masking", "rect");
    expect(rect.bounds).toEqual({ x: 100, y: 940, width: 300, height: 50 });
    expect(rect.locked).toBe(true);
    expect(rect.style).toEqual({
      stroke: true,
      strokeColour: { r: 1, g: 0, b: 0, a: 1 },
      strokeWidth: 2,
      lineStyle: 0,
      fill: true,
      fillColour: { r: 0.5, g: 0.5, b: 0.5, a: 0.25 },
    });
    const [line] = only("Set & masking", "line");
    expect([line.start, line.end]).toEqual([
      { x: 10, y: 1170 },
      { x: 30, y: 1150 },
    ]);
    const [curve] = only("Set & masking", "curve");
    expect(curve.control1).toEqual({ x: 25, y: 1140 });
    expect(curve.control2).toEqual({ x: 75, y: 1140 });
  });

  it("reads paths inside groups", () => {
    const [group] = only("Set & masking", "group");
    expect(group.role).toBe("group");
    const path = group.items[0];
    expect(path.type === "path" && path.segments).toEqual([
      { op: "move", to: { x: 0, y: 1190 } },
      { op: "line", to: { x: 10, y: 1190 } },
      {
        op: "curve",
        control1: { x: 15, y: 1190 },
        control2: { x: 20, y: 1185 },
        to: { x: 20, y: 1180 },
      },
    ]);
  });

  it("reads pictures, and leaves their data out when asked", () => {
    const [image] = only("Set & masking", "image");
    expect(image.bounds).toEqual({ x: 0, y: 1090, width: 200, height: 100 });
    expect(image.rotation).toBe(-90);
    expect(image.opacity).toBe(0.5);
    expect(image.naturalSize).toEqual({ width: 1, height: 1 });
    expect(image.crop).toBeUndefined();
    expect(image.image?.type).toBe("png");
    expect(image.image?.base64.startsWith("iVBORw0KGgo")).toBe(true);
    expect(image.image?.base64).not.toMatch(/\s/);

    const light = parsePlot(source, { includeImageData: false });
    const lightImage = light.layers[0].items.find(
      (item) => item.type === "image",
    );
    expect(lightImage?.type === "image" && lightImage.image).toBeUndefined();
  });

  it("keeps what it can of a shape it doesn't know, and warns", () => {
    const [unknown] = only("Set & masking", "unknown");
    expect(unknown.className).toBe("LXHologram");
    expect(unknown.bounds).toEqual({ x: 1, y: 1184, width: 3, height: 4 });
    expect(
      plan.warnings.some((warning) => warning.includes("LXHologram")),
    ).toBe(true);
  });

  it("reads positions with their height and label", () => {
    const [bar] = only("Rig", "position");
    expect(bar.name).toBe("LX 1");
    expect(bar.start).toEqual({ x: 100, y: 490 });
    expect(bar.end.x).toBeCloseTo(666.929, 3);
    expect(bar.heightMetres).toBeCloseTo(5, 3);
    expect(bar.spacingMetres).toBeCloseTo(0.2, 3);
    // A 10m bar.
    expect((bar.end.x - bar.start.x) / plan.scale.pointsPerMetre).toBeCloseTo(
      10,
      3,
    );
    expect(bar.labels).toHaveLength(1);
    expect(bar.labels[0]).toMatchObject({
      key: "pname",
      align: "right",
      bounds: { x: 40, y: 481, width: 30, height: 15 },
      font: { name: "Helvetica-BoldOblique", size: 12 },
    });
  });

  it("reads fixtures with their data and labels", () => {
    const [fixture] = only("Rig", "fixture");
    expect(fixture).toMatchObject({
      uuid: "11111111-2222-4333-8444-555555555555",
      fixtureTypeId: "fres-1k",
      centre: { x: 456.692913, y: 490 },
      rotation: 90,
      positionName: "LX 1",
      unitNumber: "3",
      channel: "12",
      address: "1/101",
      colour: "L201",
      purpose: "Front wash <warm>",
    });
    expect(fixture.circuit).toBeUndefined();
    expect(fixture.data.foc_x).toBe("400");
    // 56.69 points right of the origin and 100 points up the page from it.
    expect(fixture.positionMetres.x).toBeCloseTo(1, 3);
    expect(fixture.positionMetres.y).toBeCloseTo(100 / 56.6929, 3);
    expect(toMetres(plan, fixture.centre).y).toBeCloseTo(
      fixture.positionMetres.y,
      6,
    );
    expect(fixture.style.fill && fixture.style.fillColour).toEqual({
      r: 0,
      g: 0,
      b: 1,
      a: 1,
    });
    expect(fixture.labels[0]).toMatchObject({
      key: "num",
      align: "centre",
      font: { size: 6 },
    });
  });

  it("warns about a fixture whose type is missing, and drops blank values", () => {
    const fixture = only("Rig", "fixture")[1] as FixtureItem;
    expect(fixture.fixtureTypeId).toBe("missing-type");
    expect(fixture.unitNumber).toBeUndefined();
    expect(fixture.labels).toEqual([]);
    expect(
      plan.warnings.some((warning) => warning.includes("missing-type")),
    ).toBe(true);
  });

  it("reads fixture types without their symbol artwork", () => {
    expect(plan.fixtureTypes).toHaveLength(2);
    const [fresnel, led] = plan.fixtureTypes;
    expect(fresnel).toMatchObject({
      id: "fres-1k",
      kind: "fres",
      kindLabel: "Fresnel / PC",
      name: '6" Fresnel',
      fullName: "Example 1kW Fresnel",
      symbolId: "235",
      lamp: "T/19",
      watts: 1000,
      weight: "5.3kg",
      frameSize: "185mm",
    });
    expect(fresnel.defaultDropMetres).toBeCloseTo(-0.4, 6);
    expect(fresnel.dmx).toBeUndefined();
    expect(led.defaultDropMetres).toBeCloseTo(-0.3048, 6);
    expect(led.dmx).toEqual({
      mode: "4ch",
      mixType: "rgba",
      channels: [
        { offset: 0, key: "mixRd", bytes: 1, min: 0, max: 100 },
        {
          offset: 1,
          key: "intensity",
          bytes: 2,
          min: 0,
          max: 100,
          fineOffset: 2,
        },
      ],
    });
    expect(JSON.stringify(plan.fixtureTypes)).not.toContain("points");
    expect(JSON.stringify(plan.fixtureTypes)).not.toContain('"custom"');
  });

  it("reads what the data keys mean", () => {
    expect(plan.fields).toEqual([
      {
        key: "num",
        label: "#",
        numeric: true,
        font: { name: "Helvetica", size: 6 },
      },
      {
        key: "chan",
        label: "Channel",
        numeric: true,
        font: { name: "Helvetica-Bold", size: 9 },
      },
    ]);
    expect(plan.positionFields[0]).toMatchObject({
      key: "pname",
      label: "Name",
      numeric: false,
    });
  });

  it("reads the title block's texts and the key's frame only", () => {
    const [title] = only("Title", "group");
    expect(title.role).toBe("titleBlock");
    const [show, note] = title.items;
    expect(show).toMatchObject({
      type: "text",
      text: "The Winter Revue",
      documentField: "show",
      align: "centre",
    });
    expect(note).toMatchObject({
      type: "text",
      text: "Drawn for the get-in\nNot to scale",
      align: "left",
    });
    expect(note.type === "text" && note.documentField).toBeUndefined();

    const [key] = only("Title", "key");
    expect(key.bounds).toEqual({ x: 260, y: 970, width: 440, height: 200 });
    expect(key.vertical).toBe(false);
    expect(JSON.stringify(key)).not.toContain("segments");
  });

  it("walks every item, going into groups", () => {
    const types = [...allItems(plan)].map(({ item }) => item.type);
    expect(types.filter((type) => type === "path")).toHaveLength(1);
    expect(types.filter((type) => type === "text")).toHaveLength(2);
  });

  it("refuses a file that isn't a plan", () => {
    expect(() => parsePlot("<svg></svg>")).toThrow(PlotFormatError);
    expect(() => parsePlot("<lxplot><show>Cut off")).toThrow(XmlParseError);
    expect(() => parsePlot("")).toThrow(XmlParseError);
  });
});

describe("parseXml", () => {
  it("decodes entities in text and attributes", () => {
    const root = parseXml(
      '<a k="x &amp; &quot;y&quot;">1 &lt; 2 &#233; &#x41;<b/><!-- note --></a>',
    );
    expect(root.attributes.k).toBe('x & "y"');
    expect(root.text).toBe("1 < 2 é A");
    expect(root.children.map((element) => element.tag)).toEqual(["b"]);
  });

  it("refuses tags that close out of order", () => {
    expect(() => parseXml("<a><b></a></b>")).toThrow(XmlParseError);
  });
});

describe("parseTypedLength", () => {
  it.each([
    ["-40cm", -0.4],
    ["-.015m", -0.015],
    ["-0.280m", -0.28],
    ["190mm", 0.19],
    ["-1'-0\"", -0.3048],
    ["-1'-9\"", -0.5334],
    ['0-6"', 0.1524],
    ['6"', 0.1524],
    ["2'", 0.6096],
  ])("reads %s", (typed, metres) => {
    expect(parseTypedLength(typed)).toBeCloseTo(metres, 6);
  });

  it.each(["", "-1", "2", "5.3kg", "abc", undefined])(
    "gives nothing for %s",
    (typed) => {
      expect(parseTypedLength(typed)).toBeUndefined();
    },
  );
});
