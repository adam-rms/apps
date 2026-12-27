import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { importLxxplot } from "../src/exchange/lxxplot";
import { matchLibrarySymbol } from "../src/exchange/lxxplot/librarySymbols";
import { parsePlot } from "../src/exchange/lxxplot/parsePlot";
import { toPlan } from "../src/exchange/lxxplot/toPlan";
import type * as Parsed from "../src/exchange/lxxplot/types";
import { pathBounds } from "../src/canvas/geometry";

// A made-up plan. Nothing in it comes from a real show.
const source = readFileSync(
  new URL("./example.lxxplot", import.meta.url),
  "utf8",
);

/** The example, parsed afresh, with its rig layer and the one fixture on it that has a type. */
function example() {
  const parsed = parsePlot(source);
  const rig = parsed.layers.find((layer) => layer.name === "Rig")!;
  const fixture = rig.items.find(
    (item): item is Parsed.FixtureItem =>
      item.type === "fixture" && item.fixtureTypeId === "fres-1k",
  )!;
  const bar = rig.items.find(
    (item): item is Parsed.PositionItem => item.type === "position",
  )!;
  return { parsed, rig, fixture, bar };
}

const label = (
  from: Parsed.FieldLabel,
  key: string,
  bounds: Parsed.Rect,
): Parsed.FieldLabel => ({ ...from, key, bounds, align: "centre" });

describe("a key made by hand", () => {
  const { parsed, rig, fixture } = example();
  // One fixture off the rig, with how many there are and what it is typed where its dimmer goes.
  rig.items.push({
    ...fixture,
    uuid: "22222222-2222-4333-8444-555555555555",
    centre: { x: 500, y: 1000 },
    rotation: 0,
    positionName: undefined,
    data: { dim: "4x Strand Cantata Fresnel" },
    labels: [
      label(fixture.labels[0], "dim", {
        x: 460,
        y: 1020,
        width: 80,
        height: 12,
      }),
    ],
  });
  const asked: Parsed.FixtureType[] = [];
  const { plan } = toPlan(parsed, {
    chooseSymbol: (type) => {
      asked.push(type);
      return undefined;
    },
  });

  it("isn't a fixture in the rig", () => {
    expect(plan.fixtures).toHaveLength(
      toPlan(example().parsed).plan.fixtures.length,
    );
    expect(
      plan.fixtures.every(
        (each) => each.dimmer !== "4x Strand Cantata Fresnel",
      ),
    ).toBe(true);
  });

  it("is drawn where it was, as the type's symbol with its words beside it", () => {
    const note = plan.notes.find(
      (each) => each.text === "4x Strand Cantata Fresnel",
    )!;
    expect(note).toMatchObject({ align: "centre" });
    const symbol = plan.shapes.filter(
      (shape) => shape.groupId === note.groupId,
    );
    expect(symbol.length).toBeGreaterThanOrEqual(1);
    const [outline] = symbol;
    expect(outline).toMatchObject({ kind: "path", fill: "#ffffff" });
    // The plain box is 300 by 400 mm about the fixture's place: 100 points right of the origin
    // and 410 below it, at 56.6929 points to the metre.
    const box = pathBounds(outline.kind === "path" ? outline.d : "")!;
    expect((box.x0 + box.x1) / 2).toBeCloseTo((100 / 56.6929) * 1000, 0);
    expect((box.y0 + box.y1) / 2).toBeCloseTo((-410 / 56.6929) * 1000, 0);
    expect(box.x1 - box.x0).toBeCloseTo(300, 0);
  });

  it("names its type, for the plan and for choosing the symbol", () => {
    const type = plan.fixtureTypes.find((each) => each.id === "fres-1k")!;
    expect(type.name).toBe("Strand Cantata Fresnel");
    expect(asked.find((each) => each.id === "fres-1k")?.keyName).toBe(
      "Strand Cantata Fresnel",
    );
  });
});

describe("what a key calls a type", () => {
  const type = (
    kind: string,
    name: string,
    fullName: string,
    keyName: string,
  ): Parsed.FixtureType => ({
    id: "t",
    kind,
    name,
    fullName,
    keyName,
    data: {},
  });
  const key = (t: Parsed.FixtureType) =>
    matchLibrarySymbol(t).fixture?.key ?? null;

  it("wins over the entry the type was made from, even its class", () => {
    expect(
      key(
        type("zers", "Cantata 11/26", "Strand #2271", "Strand Cantata Fresnel"),
      ),
    ).toBe("strand-cantata-f");
  });

  it("is enough without the last words of a fixture's full name", () => {
    expect(
      key(
        type(
          "rgb",
          "PAR Quad 18",
          "Another maker's PAR",
          "Cameo FLAT PAR CAN TRI",
        ),
      ),
    ).toBe("cameo-flat-par-can-tri-3w");
  });

  it("falls back to the type's own names only where they agree with it", () => {
    expect(
      key(type("fres", '6" Fres', "Selecon Rama 150 Fresnel", "Selecon Rama")),
    ).toBe("selecon-rama-150-fresnel");
    // Nothing in the library is called this, and the entry it was made from is another fixture.
    expect(
      key(
        type("par", "Medium", "Source Four PAR EA M", "Harbour Hall house can"),
      ),
    ).toBe("generic-par-64");
  });

  it("chooses between symbols of a class", () => {
    expect(key(type("par", "par64mfl", "MFL", "PAR64 Short"))).toBe(
      "generic-par-64-short",
    );
    expect(key(type("par", "par64mfl", "MFL", "PAR64"))).toBe("generic-par-64");
  });
});

describe("importing what the file drew", () => {
  it("keeps a long channel whole, and says when something had to be cut", () => {
    const { parsed, fixture } = example();
    fixture.data.chan = "Special for the piano lid";
    fixture.data.cir = "c".repeat(150);
    const { plan, warnings } = toPlan(parsed);
    const made = plan.fixtures.find((each) => each.id === fixture.uuid)!;
    expect(made.channel).toBe("Special for the piano lid");
    expect(made.circuit).toHaveLength(100);
    expect(warnings).toContain(
      "1 value was too long for its field, so its end was cut off.",
    );
  });

  it("gives a smoke machine drawn as a practical a type of its own", () => {
    const { parsed, rig, fixture } = example();
    parsed.fixtureTypes.push({
      id: "prac",
      kind: "fl",
      name: "Practical",
      data: {},
    });
    const practical = (uuid: string, chan: string): Parsed.FixtureItem => ({
      ...fixture,
      uuid,
      fixtureTypeId: "prac",
      data: { chan },
      labels: [],
    });
    rig.items.push(practical("a", "Haze"), practical("b", "61"));
    const text = (id: string) => {
      const { plan } = toPlan(parsed);
      const made = plan.fixtures.find((each) => each.id === id)!;
      return plan.fixtureTypes.find((each) => each.id === made.typeId)!.name;
    };
    expect(text("a")).toBe("Hazer");
    expect(text("b")).toBe("Practical");
  });

  it("writes a bar's name where the file had it, in its lettering, without a height", () => {
    const { parsed, bar } = example();
    bar.name = "Ladder 2";
    const [made] = toPlan(parsed).plan.positions;
    // Every position is a plain line in the file, whatever it's called.
    expect(made).toMatchObject({
      kind: "bar",
      nameShown: "start",
      nameBold: true,
      nameItalic: true,
      heightShown: false,
    });
    expect(made.nameSizePaperMm).toBeCloseTo(4.23, 2);
    const box = bar.labels[0].bounds;
    expect(made.nameOffset!.x).toBeCloseTo(
      ((box.x + box.width / 2 - bar.start.x) / 56.6929) * 1000,
      0,
    );
    expect(made.nameOffset!.y).toBeCloseTo(
      (-(box.y + box.height / 2 - bar.start.y) / 56.6929) * 1000,
      0,
    );

    bar.labels = [];
    expect(toPlan(parsed).plan.positions[0]).toMatchObject({
      nameShown: "none",
      nameOffset: null,
    });
  });

  it("keeps the title block's date and the drawing's title", () => {
    const dated = source.replace(
      "<text>Drawn for the get-in\nNot to scale</text>",
      "<text>14/02/2026</text>",
    );
    expect(importLxxplot(dated).plan.info.date).toBe("14/02/2026");
    const titled = source.replace(
      "<text>Drawn for the get-in\nNot to scale</text>",
      "<text>Lighting plan</text>",
    );
    expect(importLxxplot(titled).plan.info).toMatchObject({
      title: "Lighting plan",
      date: "",
    });
  });

  it("keeps the page's border clear of what's drawn near the edge", () => {
    // The example's picture and shapes come within a few millimetres of the paper's edge.
    expect(importLxxplot(source).plan.page.marginPaperMm).toBeLessThan(10);
  });
});

describe("text on a filled box", () => {
  // A text box 4 points wide at the page's left edge, 10 points down, as the example has one.
  const text = (written: string, more = "") =>
    importLxxplot(
      source.replace(
        "<class>LXHologram</class>",
        `<class>LXTextfield</class>\n<text>${written}</text>\n<align>1</align>\n<font_name>Helvetica</font_name>\n<font_size>10.000000</font_size>\n<stColor>1.000000 , 1.000000 , 1.000000 , 1.000000</stColor>\n${more}`,
      ),
    ).plan;
  const filled = (colour: string) =>
    `<drawFl>y</drawFl>\n<flColor>${colour} , 1.000000</flColor>`;

  it("keeps the box's colour as the note's background", () => {
    const plan = text("22", filled("0.501967 , 0.000000 , 1.000000"));
    expect(plan.notes[0]).toMatchObject({
      text: "22",
      colour: "#ffffff",
      background: "#8000ff",
    });
    // Nothing else is drawn for it: the background is the note's own.
    expect(plan.shapes).toHaveLength(text("22").shapes.length);
  });

  it("doesn't take the file's usual white box, or no box, for a background", () => {
    expect(
      text("22", filled("1.000000 , 1.000000 , 1.000000")).notes[0].background,
    ).toBeNull();
    expect(text("22").notes[0].background).toBeNull();
  });

  it("breaks lines where the file does, and drops the empty ones at each end", () => {
    expect(text("\n35\u202836\n").notes[0].text).toBe("35\n36");
  });

  it("draws a box much bigger than its words as a rectangle with the note on it", () => {
    const box = source.replace(
      "<class>LXHologram</class>",
      `<class>LXTextfield</class>\n<brectx>100.000000</brectx>\n<brecty>100.000000</brecty>\n<brectw>90.000000</brectw>\n<brecth>20.000000</brecth>\n<text>Row J</text>\n<align>1</align>\n<font_name>Helvetica</font_name>\n<font_size>12.000000</font_size>\n${filled("0.000000 , 0.000000 , 0.000000")}`,
    );
    const before = importLxxplot(source).plan.shapes.length;
    const plan = importLxxplot(box).plan;
    const note = plan.notes.find((each) => each.text === "Row J")!;
    expect(note).toMatchObject({ background: null, align: "right" });
    expect(note.groupId).not.toBeNull();
    expect(plan.shapes).toHaveLength(before + 1);
    const bar = plan.shapes.find((shape) => shape.groupId === note.groupId)!;
    expect(bar).toMatchObject({ kind: "rectangle", fill: "#000000" });
    expect(bar.kind === "rectangle" && bar.widthMm).toBeCloseTo(
      (90 / 56.6929) * 1000,
      0,
    );
  });
});

describe("a picture the file also keeps as a PDF", () => {
  const withPdf = source.replace(
    "<img_data_type>",
    "<pdf>JVBERi0x\nLjQK</pdf>\n<img_data_type>",
  );

  it("hands the PDF back too, so a sharper picture can be made from it", () => {
    expect(importLxxplot(source).pendingBackdrops[0].pdfBase64).toBeUndefined();
    expect(importLxxplot(withPdf).pendingBackdrops[0].pdfBase64).toBe(
      "JVBERi0xLjQK",
    );
  });

  it("keeps to the file's picture when only part of it is shown", () => {
    const cropped = withPdf.replace(
      "<img_data_type>",
      "<srect_x>10.000000</srect_x>\n<srect_y>10.000000</srect_y>\n<srect_w>50.000000</srect_w>\n<srect_h>50.000000</srect_h>\n<img_data_type>",
    );
    expect(
      importLxxplot(cropped).pendingBackdrops[0].pdfBase64,
    ).toBeUndefined();
  });
});
