import { describe, expect, it } from "vitest";
import { planTexts, textCorners } from "../src/canvas/texts";
import {
  newPlan,
  noteSchema,
  planDocumentSchema,
  type Fixture,
  type PlanDocument,
} from "../src/model";
import { checkPlan } from "../src/paperwork/checks";
import { reportToCsv } from "../src/paperwork/csv";
import {
  fillSequence,
  orderForSequence,
  parseAddress,
  renumberUnits,
  setFixtureField,
} from "../src/paperwork/edits";
import { checkReadability } from "../src/paperwork/readability";
import { reportToPdf } from "../src/paperwork/pdf";
import {
  buildCustomReport,
  buildReport,
  cutsPerSheet,
  newLayout,
  parseFrameSize,
  readLayouts,
} from "../src/paperwork/reports";
import { checkSpacing, crowdedFixtureIds } from "../src/paperwork/spacing";
import { compareText, planColumns, planRows } from "../src/paperwork/rows";

/**
 * Two bars and a boom. LX 1 has three profiles and a spare, LX 2 has two 16-address LED washes
 * and a fresnel, and a hazer stands on no position.
 */
function rig(): PlanDocument {
  const plan = newPlan("Rig plan");
  const layerId = plan.layers[2].id;
  const fixture = (
    id: string,
    typeId: string,
    positionId: string | null,
    x: number,
    rest: Partial<Fixture> = {},
  ) => ({ id, layerId, typeId, positionId, at: { x, y: 0 }, ...rest });
  return planDocumentSchema.parse({
    ...plan,
    info: { show: "Winter show", venue: "Town Hall", designer: "A Designer" },
    positions: [
      {
        id: "lx1",
        layerId,
        name: "LX 1",
        kind: "bar",
        path: [
          { x: -4000, y: 0 },
          { x: 4000, y: 0 },
        ],
        safeWorkingLoadKg: 20,
        z: 6000,
      },
      {
        id: "lx2",
        layerId,
        name: "LX 2",
        kind: "bar",
        numberedFrom: "end",
        path: [
          { x: -4000, y: 2000 },
          { x: 4000, y: 2000 },
        ],
      },
    ],
    fixtureTypes: [
      {
        id: "profile",
        name: "Profile 26°",
        manufacturer: "Acme",
        wattage: 750,
        weightKg: 6.4,
        frameSize: "159 x 159 mm",
        symbol: { path: "M0 0" },
      },
      {
        id: "fresnel",
        name: "Fresnel 1.2 kW",
        wattage: 1200,
        weightKg: 5,
        frameSize: "185 mm",
        symbol: { path: "M0 0" },
      },
      {
        id: "wash",
        name: "LED wash",
        wattage: 180,
        weightKg: 8,
        modes: [
          { name: "Standard", addresses: 16 },
          { name: "Extended", addresses: 24 },
        ],
        symbol: { path: "M0 0" },
      },
      { id: "hazer", name: "Hazer", symbol: { path: "M0 0" } },
    ],
    fixtures: [
      fixture("a", "profile", "lx1", 3000, {
        unit: "3",
        channel: "10",
        dimmer: "12",
        address: 12,
        circuit: "A1",
        colour: "L201",
        purpose: "Front warm",
      }),
      fixture("b", "profile", "lx1", -3000, {
        unit: "1",
        channel: "2",
        dimmer: "5",
        address: 5,
        circuit: "A1",
        colour: "L201 + R119",
        gobo: "Breakup",
        accessories: ["Iris"],
      }),
      fixture("c", "profile", "lx1", 0, {
        unit: "2",
        channel: "(45)",
        address: 6,
        colour: "L201",
      }),
      fixture("d", "profile", "lx1", 3500, { unit: "4", inUse: false }),
      fixture("e", "wash", "lx2", -2000, {
        channel: "101",
        universe: 2,
        address: 1,
        mode: "Standard",
      }),
      fixture("f", "wash", "lx2", 2000, {
        channel: "102",
        universe: 2,
        address: 17,
        mode: "Standard",
      }),
      fixture("g", "fresnel", "lx2", 0, {
        channel: "11",
        dimmer: "20",
        colour: "L201",
        custom: { Phase: "L2" },
      }),
      fixture("h", "hazer", null, 0, { channel: "201", address: 100 }),
    ],
  });
}

const column = (report: { sections: { rows: string[][] }[] }, index: number) =>
  report.sections.flatMap((section) => section.rows.map((row) => row[index]));

describe("sorting", () => {
  it("reads numbers as numbers, ignores brackets and puts blanks last", () => {
    const sorted = ["10", "", "2", "(45)", "12a", "12"].sort(compareText);
    expect(sorted).toEqual(["2", "10", "12", "12a", "(45)", ""]);
  });
});

describe("reports", () => {
  it("lists the lights in use by channel in the channel hookup", () => {
    const report = buildReport(rig(), "channel-hookup");
    expect(report.columns.slice(0, 3)).toEqual([
      "Channel",
      "Dimmer",
      "Address",
    ]);
    expect(column(report, 0)).toEqual([
      "2",
      "10",
      "11",
      "(45)",
      "101",
      "102",
      "201",
    ]);
    expect(report.sections[0].rows[0].slice(0, 6)).toEqual([
      "2",
      "5",
      "1/5",
      "LX 1",
      "1",
      "Profile 26°",
    ]);
  });

  it("lists every light by position and unit in the instrument schedule, marking spares", () => {
    const report = buildReport(rig(), "instrument-schedule");
    expect(report.sections.map((section) => section.heading)).toEqual([
      "LX 1",
      "LX 2",
      "No position",
    ]);
    expect(report.sections[0].rows.map((row) => row[0])).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(report.sections[0].rows[3].at(-1)).toBe("Spare");
  });

  it("shows free addresses between the ones in use", () => {
    const report = buildReport(rig(), "address-schedule");
    const [one, two, dimmers] = report.sections;
    expect(one.heading).toBe("Universe 1");
    expect(one.rows.map((row) => row[0])).toEqual([
      "1 to 4",
      "5",
      "6",
      "7 to 11",
      "12",
      "13 to 99",
      "100",
      "101 to 512",
    ]);
    expect(one.footer![0]).toBe("4 used, 508 free");
    expect(two.rows.map((row) => row[0])).toEqual([
      "1 to 16",
      "17 to 32",
      "33 to 512",
    ]);
    expect(dimmers.heading).toBe("Dimmers with no address");
    expect(dimmers.rows).toHaveLength(1);
  });

  it("counts each type with its spares, power and weight in the equipment list", () => {
    const report = buildReport(rig(), "equipment-list");
    expect(
      report.sections[0].rows.find((row) => row[0] === "Profile 26°"),
    ).toEqual(["Profile 26°", "Acme", "3", "1", "4", "3000", "25.6"]);
    // The hazer has no wattage or weight, so the totals are the least they can be.
    expect(report.footer).toEqual([
      "Total",
      "",
      "7",
      "1",
      "8",
      "At least 4560 (1 not known)",
      "At least 46.6 (1 not known)",
    ]);
  });

  it("adds up the load on each circuit", () => {
    const report = buildReport(rig(), "circuit-schedule");
    expect(report.sections).toHaveLength(1);
    expect(report.sections[0].heading).toBe("Circuit A1");
    expect(report.sections[0].footer!.at(-1)).toBe("1500");
  });

  it("works out the sheets of colour from frame sizes", () => {
    expect(parseFrameSize("159 x 159 mm")).toEqual({
      widthMm: 159,
      heightMm: 159,
    });
    expect(parseFrameSize('7.5"')).toEqual({ widthMm: 190.5, heightMm: 190.5 });
    expect(parseFrameSize("big")).toBeNull();
    expect(
      cutsPerSheet(
        { widthMm: 159, heightMm: 159 },
        { widthMm: 1220, heightMm: 530 },
      ),
    ).toBe(21);
    expect(
      cutsPerSheet(
        { widthMm: 600, heightMm: 300 },
        { widthMm: 1220, heightMm: 530 },
      ),
    ).toBe(2);

    const report = buildReport(rig(), "colour-cut-list");
    // The spare's colour isn't cut. L201 is in three profiles and the fresnel.
    expect(report.sections[0].rows).toEqual([
      ["L201", "159 x 159 mm", "3", "21", "0.14", "1"],
      ["L201", "185 mm", "1", "12", "0.08", ""],
      ["R119", "159 x 159 mm", "1", "21", "0.05", "1"],
    ]);
    expect(report.footer!.at(-1)).toBe("2");
  });

  it("counts gobos and accessories", () => {
    const report = buildReport(rig(), "gobo-accessory-list");
    expect(report.sections).toEqual([
      { heading: "Gobos", rows: [["Breakup", "Profile 26°", "1"]] },
      { heading: "Accessories", rows: [["Iris", "Profile 26°", "1"]] },
    ]);
  });

  it("totals each position against its safe working load", () => {
    const report = buildReport(rig(), "position-summary");
    expect(report.sections[0].rows[0]).toEqual([
      "LX 1",
      "6",
      "4",
      "25.6",
      "20",
      "Over",
      "3000",
    ]);
    expect(report.sections[0].rows[2][0]).toBe("No position");
  });

  it("never counts a fixture with no weight or wattage as nothing", () => {
    const plan = rig();
    plan.fixtures.find((f) => f.id === "h")!.positionId = "lx2";
    plan.positions[1].safeWorkingLoadKg = 100;
    const summary = buildReport(plan, "position-summary");
    expect(summary.sections[0].rows[1]).toEqual([
      "LX 2",
      "",
      "4",
      "At least 21 (1 not known)",
      "100",
      "Not known",
      "At least 1560 (1 not known)",
    ]);
    expect(summary.footer!.slice(3)).toEqual([
      "At least 46.6 (1 not known)",
      "",
      "",
      "At least 4560 (1 not known)",
    ]);
    // The known weight alone is over 20 kg, so it still says so.
    plan.positions[1].safeWorkingLoadKg = 20;
    expect(buildReport(plan, "position-summary").sections[0].rows[1][5]).toBe(
      "Over",
    );

    const equipment = buildReport(plan, "equipment-list");
    expect(
      equipment.sections[0].rows.find((row) => row[0] === "Hazer")!.slice(5),
    ).toEqual(["Not known", "Not known"]);
    expect(equipment.footer!.slice(5)).toEqual([
      "At least 4560 (1 not known)",
      "At least 46.6 (1 not known)",
    ]);

    plan.fixtures.find((f) => f.id === "h")!.circuit = "A1";
    const circuits = buildReport(plan, "circuit-schedule");
    expect(circuits.sections[0].footer!.at(-1)).toBe(
      "At least 1500 (1 not known)",
    );
  });

  it("lists the patch with each fixture's address count", () => {
    const report = buildReport(rig(), "patch");
    expect(
      report.sections[0].rows.find((row) => row[0] === "102")!.slice(0, 6),
    ).toEqual(["102", "2", "17", "16", "LED wash", "Standard"]);
  });

  it("builds a custom report with groups, totals and custom fields", () => {
    const plan = rig();
    expect(planColumns(plan).at(-1)!.key).toBe("custom:Phase");
    const report = buildCustomReport(plan, {
      ...newLayout("x"),
      name: "By type",
      columns: ["channel", "custom:Phase", "wattage"],
      sortBy: ["channel"],
      groupBy: "type",
      totals: true,
      includeSpares: true,
    });
    expect(report.columns).toEqual(["Channel", "Phase", "Wattage"]);
    expect(report.sections.map((section) => section.heading)).toEqual([
      "Type: Fresnel 1.2 kW",
      "Type: Hazer",
      "Type: LED wash",
      "Type: Profile 26°",
    ]);
    expect(report.sections[0].rows).toEqual([["11", "L2", "1200"]]);
    expect(report.sections[3].footer).toEqual(["4 fixtures", "", "3000"]);
    // The hazer has no wattage, so the totals it's in are the least they can be.
    expect(report.sections[1].footer).toEqual(["1 fixture", "", "Not known"]);
    expect(report.footer).toEqual([
      "8 fixtures",
      "",
      "At least 4560 (1 not known)",
    ]);
  });

  it("drops anything that isn't a layout when reading saved layouts", () => {
    expect(readLayouts("nonsense")).toEqual([]);
    expect(
      readLayouts([{ id: "a", name: "Mine", columns: ["unit", 3] }, null, {}]),
    ).toEqual([
      { ...newLayout("a"), name: "Mine", columns: ["unit"], sortBy: [] },
    ]);
  });
});

describe("output", () => {
  it("writes CSV with a section column and quotes what needs it", () => {
    const plan = rig();
    plan.fixtures[0].purpose = 'Front, "warm"';
    const csv = reportToCsv(buildReport(plan, "instrument-schedule"));
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe(
      "Section,Unit,Type,Purpose,Channel,Dimmer,Address,Circuit,Colour,Frost,Gobo,Accessories,Notes",
    );
    expect(lines[3]).toBe(
      'LX 1,3,Profile 26°,"Front, ""warm""",10,12,1/12,A1,L201,,,,',
    );
    expect(lines).toHaveLength(1 + 8 + 1);
    // No totals rows, so every line is a fixture.
    expect(reportToCsv(buildReport(plan, "equipment-list"))).not.toContain(
      "\r\nTotal,",
    );
  });

  it("writes a PDF, onto more pages when the table is long", () => {
    const plan = rig();
    const one = reportToPdf(buildReport(plan, "channel-hookup"), plan, {
      paper: "a4",
      landscape: false,
    });
    expect(new TextDecoder().decode(one.slice(0, 5))).toBe("%PDF-");
    const pages = (pdf: ArrayBuffer) =>
      new TextDecoder("latin1").decode(pdf).match(/\/Type \/Page\b/g)!.length;
    expect(pages(one)).toBe(1);

    const template = plan.fixtures[0];
    plan.fixtures = Array.from({ length: 300 }, (_, index) => ({
      ...template,
      id: `f${index}`,
      channel: String(index + 1),
    }));
    const long = reportToPdf(buildReport(plan, "channel-hookup"), plan, {
      paper: "letter",
      landscape: true,
    });
    expect(pages(long)).toBeGreaterThan(3);
    // An empty report still prints.
    plan.fixtures = [];
    expect(
      pages(
        reportToPdf(buildReport(plan, "patch"), plan, {
          paper: "a3",
          landscape: false,
        }),
      ),
    ).toBe(1);
  });
});

describe("edits", () => {
  it("sets a field on several fixtures and leaves the plan it was given alone", () => {
    const plan = rig();
    const result = setFixtureField(plan, ["a", "b"], "colour", " L202 ");
    expect(
      result.ok && result.plan.fixtures.map((f) => f.colour).slice(0, 3),
    ).toEqual(["L202", "L202", "L201"]);
    expect(plan.fixtures[0].colour).toBe("L201");
    expect(result.ok && planDocumentSchema.safeParse(result.plan).success).toBe(
      true,
    );
  });

  it("reads addresses with or without a universe", () => {
    expect(parseAddress("101")).toEqual({ universe: null, address: 101 });
    expect(parseAddress("2/101")).toEqual({ universe: 2, address: 101 });
    expect(parseAddress("")).toEqual({ universe: null, address: null });
    expect(parseAddress("513")).toBeNull();
    expect(parseAddress("one")).toBeNull();

    const plan = rig();
    const moved = setFixtureField(plan, ["e"], "address", "40");
    expect(moved.ok && moved.plan.fixtures[4]).toMatchObject({
      universe: 2,
      address: 40,
    });
    const cleared = setFixtureField(plan, ["e"], "address", "");
    expect(cleared.ok && cleared.plan.fixtures[4]).toMatchObject({
      universe: null,
      address: null,
    });
    expect(setFixtureField(plan, ["e"], "address", "600")).toMatchObject({
      ok: false,
    });
  });

  it("sets position, type, spare, accessories and custom fields as typed", () => {
    let plan = rig();
    const set = (key: string, value: string) => {
      const result = setFixtureField(plan, ["h"], key, value);
      if (!result.ok) throw new Error(result.message);
      plan = result.plan;
      return plan.fixtures[7];
    };
    expect(set("position", "LX 2").positionId).toBe("lx2");
    expect(set("position", "").positionId).toBeNull();
    expect(set("type", "fresnel").typeId).toBe("fresnel");
    expect(set("inUse", "Spare").inUse).toBe(false);
    expect(set("accessories", "Barn door, Top hat").accessories).toEqual([
      "Barn door",
      "Top hat",
    ]);
    expect(set("custom:Phase", "L3").custom).toEqual({ Phase: "L3" });
    expect(set("custom:Phase", "").custom).toEqual({});
    expect(setFixtureField(plan, ["h"], "position", "Nowhere")).toMatchObject({
      ok: false,
    });
    expect(setFixtureField(plan, ["h"], "unit", "x".repeat(101))).toMatchObject(
      {
        ok: false,
      },
    );
    expect(setFixtureField(plan, ["h"], "wattage", "5")).toMatchObject({
      ok: false,
    });
  });

  it("numbers units along each position, from the end it numbers from", () => {
    const plan = renumberUnits(rig(), ["lx1", "lx2"]);
    const units = Object.fromEntries(plan.fixtures.map((f) => [f.id, f.unit]));
    // LX 1 from its start (x -4000): b, c, a, d. LX 2 from its end: f, g, e.
    expect(units).toMatchObject({
      b: "1",
      c: "2",
      a: "3",
      d: "4",
      f: "1",
      g: "2",
      e: "3",
      h: "",
    });
    const continuous = renumberUnits(rig(), ["lx1", "lx2"], true);
    expect(continuous.fixtures.find((f) => f.id === "e")!.unit).toBe("7");
  });

  it("fills channels in sequence by position and unit", () => {
    const plan = rig();
    const rows = orderForSequence(plan, ["a", "b", "c"], "position");
    expect(rows.map((row) => row.fixture.id)).toEqual(["b", "c", "a"]);
    const result = fillSequence(plan, rows, {
      field: "channel",
      start: 21,
      step: 2,
    });
    expect(
      result.ok && result.plan.fixtures.slice(0, 3).map((f) => f.channel),
    ).toEqual(["25", "21", "23"]);
    expect(
      fillSequence(plan, rows, { field: "channel", start: 1.5, step: 1 }),
    ).toMatchObject({ ok: false });
  });

  it("fills addresses by each fixture's address count, into the next universe when one is full", () => {
    const plan = rig();
    const rows = orderForSequence(plan, ["e", "f", "g"], "plan");
    const result = fillSequence(plan, rows, {
      field: "address",
      universe: 3,
      start: 490,
    });
    expect(
      result.ok &&
        result.plan.fixtures.slice(4, 7).map((f) => [f.universe, f.address]),
    ).toEqual([
      [3, 490],
      [4, 1],
      [4, 17],
    ]);
  });
});

describe("checks", () => {
  it("finds nothing wrong with a tidy patch", () => {
    const plan = rig();
    plan.fixtures = plan.fixtures.filter((f) => ["e", "f"].includes(f.id));
    expect(checkPlan(renumberUnits(plan, ["lx2"]))).toEqual([]);
  });

  it("flags what the example rig gets wrong", () => {
    const kinds = checkPlan(rig()).map((issue) => issue.kind);
    // LX 1 is over its load, the hazer is on no position and LX 2 has no unit numbers.
    expect(kinds).toEqual(["OVER_LOAD", "NO_POSITION", "NO_UNIT"]);
  });

  // The hazer's type has no weight or wattage.
  const hazerOn = (positionId: string, safeWorkingLoadKg: number) => {
    const plan = rig();
    plan.fixtures.find((f) => f.id === "h")!.positionId = positionId;
    plan.positions.find((p) => p.id === positionId)!.safeWorkingLoadKg =
      safeWorkingLoadKg;
    return plan;
  };
  const loadIssues = (plan: PlanDocument, position: string) =>
    checkPlan(plan).filter(
      (issue) =>
        ["OVER_LOAD", "WEIGHT_UNKNOWN"].includes(issue.kind) &&
        issue.message.startsWith(position),
    );

  it("doesn't pass a position's load while a fixture on it has no weight", () => {
    // LX 2 carries 21 kg that is known, under its 100 kg, and a hazer of no known weight.
    expect(loadIssues(hazerOn("lx2", 100), "LX 2")).toEqual([
      {
        kind: "WEIGHT_UNKNOWN",
        level: "problem",
        message:
          "LX 2 can't be checked against its safe working load of 100 kg: 1 fixture on it has no weight. The rest weigh 21 kg. Give each fixture type a weight.",
        fixtureIds: ["h"],
      },
    ]);
  });

  it("still says a position is over when the known weight alone is", () => {
    const [issue, ...others] = loadIssues(hazerOn("lx1", 20), "LX 1");
    expect(others).toEqual([]);
    expect(issue.kind).toBe("OVER_LOAD");
    expect(issue.message).toBe(
      "LX 1 carries at least 25.6 kg of fixtures, and 1 fixture on it has no weight. Its safe working load is 20 kg.",
    );
  });

  it("counts a fixture whose type is lost as having no weight", () => {
    const plan = hazerOn("lx2", 100);
    plan.fixtureTypes = plan.fixtureTypes.filter((t) => t.id !== "hazer");
    expect(loadIssues(plan, "LX 2").map((issue) => issue.kind)).toEqual([
      "WEIGHT_UNKNOWN",
    ]);
  });

  it("says nothing about weight on a position with no safe working load", () => {
    const plan = hazerOn("lx2", 100);
    plan.positions[1].safeWorkingLoadKg = null;
    expect(loadIssues(plan, "LX 2")).toEqual([]);
  });

  it("flags shared channels, overlapping addresses and a universe that overflows", () => {
    const plan = rig();
    const [a, b, , , e, f] = plan.fixtures;
    b.channel = a.channel;
    f.address = 10;
    e.address = 500;
    const issues = checkPlan(plan);
    const by = (kind: string) => issues.filter((issue) => issue.kind === kind);
    expect(by("DUPLICATE_CHANNEL")[0]).toMatchObject({
      level: "warning",
      fixtureIds: ["a", "b"],
    });
    expect(by("OVER_512")[0].fixtureIds).toEqual(["e"]);
    expect(by("OVER_512")[0].message).toContain("2/500 to 515");
    expect(by("ADDRESS_OVERLAP")).toHaveLength(0);
    f.address = 490;
    expect(
      checkPlan(plan).find((issue) => issue.kind === "ADDRESS_OVERLAP")!
        .fixtureIds,
    ).toEqual(["f", "e"]);
  });

  it("treats fixtures sharing a channel and an address as one patch, and ignores spares", () => {
    const plan = rig();
    const [a, b, , d] = plan.fixtures;
    b.channel = a.channel;
    b.address = a.address;
    d.address = a.address;
    expect(
      checkPlan(plan).some((issue) => issue.kind === "ADDRESS_OVERLAP"),
    ).toBe(false);
    d.inUse = true;
    expect(
      checkPlan(plan).some((issue) => issue.kind === "ADDRESS_OVERLAP"),
    ).toBe(true);
  });

  it("flags missing channel, address, mode and type", () => {
    const plan = rig();
    const [a, , , , e] = plan.fixtures;
    a.channel = "";
    a.address = null;
    a.dimmer = "";
    e.mode = "";
    plan.fixtures[7].typeId = "gone";
    const kinds = checkPlan(plan).map((issue) => issue.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "NO_CHANNEL",
        "NO_ADDRESS",
        "NO_MODE",
        "NO_TYPE",
      ]),
    );
    expect(planRows(plan)[7].type).toBeUndefined();
  });
});

describe("readability", () => {
  /** The rig with a channel label on each profile, 900 mm in front of it. */
  function labelled(sizePaperMm = 2.5): PlanDocument {
    const plan = rig();
    plan.fixtureTypes[0].labels = [
      {
        field: "channel",
        offset: { x: 0, y: 900 },
        frame: "none",
        sizePaperMm,
        bold: false,
        italic: false,
      },
    ];
    for (const position of plan.positions) position.nameShown = "none";
    return plan;
  }
  const kinds = (plan: PlanDocument) =>
    checkReadability(plan).map((issue) => issue.kind);

  it("lists each text where the drawing puts it", () => {
    const plan = labelled();
    plan.positions[0].nameShown = "start";
    const texts = planTexts(plan, "scaled");
    expect(texts.map((text) => text.text)).toEqual([
      "LX 1 (6 m)",
      "10",
      "2",
      "(45)",
    ]);
    // Fixture a is at x 3000 on LX 1, at 1:50.
    expect(texts[1]).toMatchObject({
      ownerId: "a",
      kind: "label",
      field: "channel",
      at: { x: 3000, y: 900 },
      size: 125,
      sizePaperMm: 2.5,
    });
    // The bar's name is written beyond its start, towards stage right.
    expect(texts[0].at.x).toBeCloseTo(-4150);
    expect(texts[0].anchor).toBe("end");
    const [corner] = textCorners(texts[1]);
    expect(corner.x).toBeCloseTo(3000 - 0.556 * 125);
    expect(corner.y).toBeCloseTo(900 - 45);
  });

  it("finds nothing wrong when labels are apart and big enough", () => {
    expect(kinds(labelled())).toEqual([]);
  });

  it("flags text under the smallest size, once for a fixture type's labels", () => {
    const plan = labelled(1.2);
    const [issue, ...rest] = checkReadability(plan);
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({
      kind: "TEXT_TOO_SMALL",
      onPlan: true,
      fixtureIds: ["a", "b", "c"],
    });
    expect(issue.message).toBe(
      "Channel labels on Profile 26° are 1.2 mm high on paper. The smallest that reads is set to 1.8 mm.",
    );
    plan.page.minTextPaperMm = 1;
    expect(kinds(plan)).toEqual([]);
  });

  it("flags text written over other text, and not text that's only close", () => {
    const plan = labelled();
    const [a, , c] = plan.fixtures;
    // 2.5 mm text at 1:50 is 125 mm high and "10" about 140 mm wide.
    c.at = { x: a.at.x + 200, y: 0 };
    expect(kinds(plan)).toEqual([]);
    c.at = { x: a.at.x + 60, y: 0 };
    const [issue] = checkReadability(plan);
    expect(issue).toMatchObject({
      kind: "TEXT_OVERLAP",
      fixtureIds: ["a", "c"],
    });
    expect(issue.message).toBe(
      'The channel "10" on LX 1 unit 3 is written over the channel "(45)" on LX 1 unit 2.',
    );
    // A label hidden on one fixture no longer overlaps.
    c.hiddenLabels = ["channel"];
    expect(kinds(plan)).toEqual([]);
  });

  it("checks notes at their own angle", () => {
    const plan = labelled();
    const note = (id: string, at: { x: number; y: number }, rotation: number) =>
      noteSchema.parse({
        id,
        layerId: plan.layers[0].id,
        at,
        text: "Spare circuits",
        rotation,
      });
    // Side by side they'd overlap. One turned on end clears the other.
    plan.notes = [
      note("n1", { x: 0, y: 5000 }, 0),
      note("n2", { x: 700, y: 5000 }, 0),
    ];
    expect(kinds(plan)).toEqual(["TEXT_OVERLAP"]);
    plan.notes = [
      note("n1", { x: 0, y: 5000 }, 0),
      note("n2", { x: 1300, y: 5600 }, 90),
    ];
    expect(kinds(plan)).toEqual([]);
  });

  it("checks the layout that prints, and only printed layers", () => {
    const plan = labelled();
    const [a, , c] = plan.fixtures;
    c.at = { x: a.at.x + 60, y: 0 };
    // In the schematic layout fixture c has a place of its own, clear of a.
    c.schematic = { at: { x: 0, y: 0 }, rotation: 0 };
    plan.page.layout = "schematic";
    expect(kinds(plan)).toEqual([]);
    plan.page.layout = "scaled";
    expect(kinds(plan)).toEqual(["TEXT_OVERLAP"]);
    plan.layers[2].printed = false;
    expect(kinds(plan)).toEqual([]);
  });

  it("flags text that runs off the sheet", () => {
    const plan = labelled();
    // An A4 sheet at 1:50 shows 14.85 m by 10.5 m, so a note 8 m stage left is off it.
    plan.page = { ...plan.page, widthPaperMm: 297, heightPaperMm: 210 };
    plan.notes = [
      noteSchema.parse({
        id: "n1",
        layerId: plan.layers[0].id,
        at: { x: 8000, y: 0 },
        text: "Dimmer room",
      }),
    ];
    const [issue] = checkReadability(plan);
    expect(issue).toMatchObject({ kind: "TEXT_OFF_SHEET", fixtureIds: ["n1"] });
    expect(issue.message).toBe(
      'The note "Dimmer room" runs off the printed sheet.',
    );
  });
});

describe("many fixtures left on one address", () => {
  it("lists the first overlapping pairs and counts the rest", () => {
    const plan = rig();
    const first = plan.fixtures[0];
    const crowd = planDocumentSchema.parse({
      ...plan,
      fixtures: Array.from({ length: 40 }, (_, i) => ({
        ...first,
        id: `crowd-${i}`,
        channel: String(i + 1),
        universe: 7,
        address: 1,
      })),
    });
    const overlaps = checkPlan(crowd).filter(
      (issue) => issue.kind === "ADDRESS_OVERLAP",
    );
    expect(overlaps).toHaveLength(21);
    expect(overlaps.at(-1)!.message).toBe(
      "760 more pairs of fixtures overlap in universe 7.",
    );
  });
});

describe("fixtures with several cells", () => {
  /** The rig with a four-cell batten on LX 2, its cells on channels 31 to 34 from address 2/201. */
  function withBatten(): PlanDocument {
    const plan = rig();
    return planDocumentSchema.parse({
      ...plan,
      fixtureTypes: [
        ...plan.fixtureTypes,
        {
          id: "batten",
          name: "Batten",
          wattage: 2000,
          weightKg: 12,
          frameSize: "185 mm",
          cells: 4,
          symbol: { path: "M0 0" },
        },
      ],
      fixtures: [
        ...plan.fixtures,
        {
          id: "k",
          layerId: plan.layers[2].id,
          typeId: "batten",
          positionId: "lx2",
          at: { x: 3000, y: 2000 },
          unit: "4",
          channel: "31",
          universe: 2,
          address: 201,
          circuit: "B1",
          colour: "L119",
          otherCells: [
            {
              channel: "32",
              universe: 2,
              address: 202,
              circuit: "B2",
              colour: "L124",
            },
            {
              channel: "33",
              universe: 2,
              address: 203,
              circuit: "B3",
              colour: "L106",
            },
            {
              channel: "34",
              universe: 2,
              address: 204,
              circuit: "B4",
              colour: "L119",
            },
          ],
        },
      ],
    });
  }

  it("lays a fixture's cells out across its mode's addresses", () => {
    const base = withBatten();
    const moded: PlanDocument = {
      ...base,
      fixtureTypes: base.fixtureTypes.map((type) =>
        type.id === "batten"
          ? {
              ...type,
              modes: [
                { name: "12-channel", addresses: 12 },
                { name: "Grouped", addresses: 3 },
              ],
            }
          : type,
      ),
    };
    // Choosing the mode moves the cells: three addresses each.
    const set = setFixtureField(moded, ["k"], "mode", "12-channel");
    if (!set.ok) throw new Error(set.message);
    const batten = () => set.plan.fixtures.find((f) => f.id === "k")!;
    expect(batten().otherCells.map((cell) => cell.address)).toEqual([
      204, 207, 210,
    ]);
    expect(batten().otherCells.map((cell) => cell.channel)).toEqual([
      "32",
      "33",
      "34",
    ]);
    const kinds = (plan: PlanDocument) =>
      checkPlan(plan)
        .filter((issue) => issue.fixtureIds.includes("k"))
        .map((issue) => issue.kind);
    expect(kinds(set.plan)).not.toContain("ADDRESS_OVERLAP");
    // The whole fixture takes 12, so the next one patched starts 12 on.
    const rows = planRows(set.plan).filter((row) => row.fixture.id === "k");
    const patched = fillSequence(set.plan, [...rows, ...rows], {
      field: "address",
      universe: 3,
      start: 1,
    });
    if (!patched.ok) throw new Error(patched.message);
    const again = patched.plan.fixtures.find((f) => f.id === "k")!;
    expect(again.address).toBe(13);
    expect(again.otherCells.map((cell) => cell.address)).toEqual([16, 19, 22]);
    // Another fixture inside its 12 addresses clashes, which one address a cell would miss.
    const other = set.plan.fixtures.find((f) => f.id !== "k")!;
    const clash: PlanDocument = {
      ...set.plan,
      fixtures: set.plan.fixtures.map((f) =>
        f.id === other.id ? { ...f, universe: 2, address: 212 } : f,
      ),
    };
    expect(kinds(clash)).toContain("ADDRESS_OVERLAP");
    // Run as one, its cells share the fixture's addresses and don't clash with each other.
    const grouped = setFixtureField(set.plan, ["k"], "mode", "Grouped");
    if (!grouped.ok) throw new Error(grouped.message);
    expect(
      grouped.plan.fixtures
        .find((f) => f.id === "k")!
        .otherCells.map((cell) => cell.address),
    ).toEqual([201, 201, 201]);
    expect(kinds(grouped.plan)).not.toContain("ADDRESS_OVERLAP");
  });

  it("counts a fixture once in a custom report's totals, and shares its wattage between its cells", () => {
    const plan = withBatten();
    const report = buildCustomReport(plan, {
      ...newLayout("x"),
      columns: ["channel", "wattage"],
      groupBy: "type",
      totals: true,
    });
    const batten = report.sections.find(
      (section) => section.heading === "Type: Batten",
    )!;
    expect(batten.rows.map((row) => row[1])).toEqual([
      "500",
      "500",
      "500",
      "500",
    ]);
    expect(batten.footer).toEqual(["1 fixture", "2000"]);
  });

  it("gives each cell a row in the hookup, address schedule and patch", () => {
    const plan = withBatten();
    const hookup = buildReport(plan, "channel-hookup").sections[0].rows;
    expect(
      hookup
        .filter((row) => row[5] === "Batten")
        .map((row) => [row[0], row[2], row[4], row[7]]),
    ).toEqual([
      ["31", "2/201", "4 cell 1", "L119"],
      ["32", "2/202", "4 cell 2", "L124"],
      ["33", "2/203", "4 cell 3", "L106"],
      ["34", "2/204", "4 cell 4", "L119"],
    ]);
    const universe2 = buildReport(plan, "address-schedule").sections[1];
    expect(universe2.rows.map((row) => row[0])).toEqual([
      "1 to 16",
      "17 to 32",
      "33 to 200",
      "201",
      "202",
      "203",
      "204",
      "205 to 512",
    ]);
    expect(universe2.footer![0]).toBe("36 used, 476 free");
    const patch = buildReport(plan, "patch").sections[0].rows;
    expect(patch.find((row) => row[0] === "33")!.slice(0, 4)).toEqual([
      "33",
      "2",
      "203",
      "1",
    ]);
  });

  it("shows a fixture once, with every cell's numbers, where a row is a fixture", () => {
    const plan = withBatten();
    const row = buildReport(plan, "instrument-schedule").sections[1].rows.find(
      (row) => row[1] === "Batten",
    )!;
    // Unit, type, purpose, channel, dimmer, address, circuit, colour.
    expect(row.slice(0, 8)).toEqual([
      "4",
      "Batten",
      "",
      "31-34",
      "",
      "2/201-204",
      "B1, B2, B3, B4",
      "L119, L124, L106",
    ]);
    // Still one fixture in the counts, with its whole wattage and weight.
    expect(
      buildReport(plan, "equipment-list").sections[0].rows.find(
        (row) => row[0] === "Batten",
      ),
    ).toEqual(["Batten", "", "1", "0", "1", "2000", "12"]);
  });

  it("splits a fixture's load between its cells' circuits and cuts colour for each", () => {
    const plan = withBatten();
    const circuits = buildReport(plan, "circuit-schedule");
    const b2 = circuits.sections.find(
      (section) => section.heading === "Circuit B2",
    )!;
    expect(b2.footer!.at(-1)).toBe("500");
    expect(circuits.footer!.at(-1)).toBe("3500");
    const cuts = buildReport(plan, "colour-cut-list").sections[0].rows;
    expect(cuts.find((row) => row[0] === "L119")!.slice(0, 3)).toEqual([
      "L119",
      "185 mm",
      "2",
    ]);
    expect(cuts.find((row) => row[0] === "L124")![2]).toBe("1");
  });

  it("checks channels and addresses for each cell", () => {
    const plan = withBatten();
    const kinds = () => checkPlan(plan).map((issue) => issue.kind);
    expect(kinds()).not.toContain("ADDRESS_OVERLAP");
    // The batten's third cell lands on an LED wash, which runs from 2/17 to 2/32.
    plan.fixtures[8].otherCells[1].address = 20;
    const overlap = checkPlan(plan).find(
      (issue) => issue.kind === "ADDRESS_OVERLAP",
    )!;
    expect(overlap.fixtureIds).toEqual(["f", "k"]);
    expect(overlap.message).toContain("Batten, cell 3 (20 to 20)");
    plan.fixtures[8].otherCells[1].address = 203;
    plan.fixtures[8].otherCells[2].channel = "";
    plan.fixtures[8].otherCells[2].address = null;
    expect(kinds()).toEqual(
      expect.arrayContaining(["NO_CHANNEL", "NO_ADDRESS"]),
    );
    plan.fixtures[8].otherCells[2].channel = "10";
    const shared = checkPlan(plan).find(
      (issue) => issue.kind === "DUPLICATE_CHANNEL",
    )!;
    expect(shared.fixtureIds).toEqual(["a", "k"]);
  });

  it("numbers every cell when filling a sequence, and starts the next fixture clear of them", () => {
    const plan = withBatten();
    const rows = orderForSequence(plan, ["k", "g"], "plan");
    expect(rows.map((row) => row.fixture.id)).toEqual(["g", "k"]);
    const channels = fillSequence(plan, rows.reverse(), {
      field: "channel",
      start: 51,
      step: 1,
    });
    if (!channels.ok) throw new Error(channels.message);
    const [g, k] = [channels.plan.fixtures[6], channels.plan.fixtures[8]];
    expect([k.channel, ...k.otherCells.map((cell) => cell.channel)]).toEqual([
      "51",
      "52",
      "53",
      "54",
    ]);
    expect(g.channel).toBe("55");
    const addresses = fillSequence(plan, rows, {
      field: "address",
      universe: 1,
      start: 301,
    });
    if (!addresses.ok) throw new Error(addresses.message);
    const batten = addresses.plan.fixtures[8];
    expect([
      batten.address,
      ...batten.otherCells.map((cell) => cell.address),
    ]).toEqual([301, 302, 303, 304]);
    expect(batten.otherCells[0].universe).toBe(1);
    expect(addresses.plan.fixtures[6].address).toBe(305);
  });

  it("sets a colour on every cell", () => {
    const result = setFixtureField(withBatten(), ["k"], "colour", "L201");
    expect(
      result.ok &&
        result.plan.fixtures[8].otherCells.map((cell) => cell.colour),
    ).toEqual(["L201", "L201", "L201"]);
  });
});

describe("spacing", () => {
  /** Three profiles on LX 1, each 300 mm wide and 600 mm deep, 1 m apart. */
  function spaced(): PlanDocument {
    const plan = rig();
    plan.fixtureTypes[0].symbol.path = "M-150 0H150V600H-150Z";
    plan.fixtureTypes[0].shortName = "Prof";
    plan.fixtures = plan.fixtures.slice(0, 3);
    [-1000, 0, 1000].forEach((x, i) => (plan.fixtures[i].at = { x, y: 0 }));
    return plan;
  }

  it("finds nothing wrong when fixtures have room", () => {
    expect(checkSpacing(spaced())).toEqual([]);
  });

  it("flags fixtures that overlap at their real size", () => {
    const plan = spaced();
    plan.fixtures[1].at = { x: -750, y: 0 };
    const [issue, ...rest] = checkSpacing(plan);
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({
      kind: "FIXTURES_OVERLAP",
      onPlan: true,
      fixtureIds: ["a", "b"],
    });
    expect(issue.message).toBe(
      "On LX 1, unit 3 (Prof) and unit 1 (Prof) overlap at their real size. Their hanging points are 250 mm apart.",
    );
    expect([...crowdedFixtureIds(plan)]).toEqual(["a", "b"]);
    // Touching side by side isn't overlapping.
    plan.fixtures[1].at = { x: -700, y: 0 };
    expect(checkSpacing(plan)).toEqual([]);
  });

  it("allows for the way each fixture is turned", () => {
    const plan = spaced();
    // 500 mm apart they clear each other pointing upstage, but not with one turned side on,
    // when its 600 mm depth lies along the bar.
    plan.fixtures[1].at = { x: -500, y: 0 };
    expect(checkSpacing(plan)).toEqual([]);
    plan.fixtures[1].rotation = 90;
    expect(checkSpacing(plan).map((issue) => issue.kind)).toEqual([
      "FIXTURES_OVERLAP",
    ]);
  });

  it("flags fixtures closer than the smallest spacing", () => {
    const plan = spaced();
    plan.fixtures[1].at = { x: -600, y: 0 };
    expect(checkSpacing(plan)).toEqual([]);
    plan.page.minFixtureSpacingMm = 450;
    const [issue] = checkSpacing(plan);
    expect(issue.kind).toBe("FIXTURES_TOO_CLOSE");
    expect(issue.message).toBe(
      "On LX 1, unit 3 (Prof) and unit 1 (Prof) hang 400 mm apart. The smallest spacing is set to 450 mm.",
    );
  });

  it("only compares fixtures on the same position and at the same height", () => {
    const plan = spaced();
    plan.fixtures[1].at = plan.fixtures[0].at;
    plan.fixtures[1].positionId = "lx2";
    expect(checkSpacing(plan)).toEqual([]);
    plan.fixtures[1].positionId = "lx1";
    plan.fixtures[0].z = 3000;
    plan.fixtures[1].z = 4000;
    expect(checkSpacing(plan)).toEqual([]);
    plan.fixtures[1].z = 3000;
    expect(checkSpacing(plan)).toHaveLength(1);
  });

  it("judges where fixtures really are, not the schematic layout", () => {
    const plan = spaced();
    plan.page.layout = "schematic";
    plan.fixtures[1].schematic = { at: plan.fixtures[0].at, rotation: 0 };
    expect(checkSpacing(plan)).toEqual([]);
  });
});
