// The functions the App adds for AI tools: what an assistant can ask of a plan and do to one.
import { describe, expect, test } from "vitest";
import * as fn from "../src/ai/functions";
import { guide } from "../src/ai/guide";
import { ToolError } from "../src/ai/select";
import { STEP_NAMES } from "../src/ai/steps";
import { readPlan, writePlan } from "../src/model";
import { Conflict, fakeFiles } from "./aiFiles";

const on = { record: "project", uuid: "project-1" } as const;

/** The guide's own example, made on a project. */
async function example() {
  const { files, stored } = fakeFiles();
  const input = structuredClone(
    (guide("example") as { example: { input: Record<string, unknown> } })
      .example.input,
  );
  const made = await fn.create({ ...input, ...on }, files);
  const ref = { ...on, plan: made.plan };
  const plan = () => {
    const read = readPlan(JSON.parse(stored.get(made.plan)!.text));
    if (!read.ok) throw new Error(read.reason);
    return read.plan;
  };
  return { files, stored, made, ref, plan };
}

describe("the guide", () => {
  test("its example makes a plan with nothing wrong", async () => {
    const { made, plan } = await example();
    expect(made.saved).toBe(true);
    expect(made.version).toBe(1);
    expect(made.checks.problems).toBe(0);
    expect(made.checks.issues).toEqual([]);
    expect(plan().fixtures).toHaveLength(13);
    expect(plan().info.show).toBe("Studio show");
  });

  test("explains every step, and says which topics there are", () => {
    for (const name of STEP_NAMES) {
      const topic = guide(name) as { schema: { properties: object } };
      expect(topic.schema.properties).toHaveProperty("do");
    }
    expect(() => guide("nonsense")).toThrow(/add-fixtures/);
  });
});

describe("reading", () => {
  test("lists a record's plans", async () => {
    const { files, made } = await example();
    expect(await fn.list(on, files)).toEqual({
      plans: [expect.objectContaining({ plan: made.plan, name: "Studio rig" })],
    });
    expect(await fn.list({ ...on, uuid: "another" }, files)).toEqual({
      plans: [],
    });
  });

  test("lists a renamed plan by its new name, and won't make another with it", async () => {
    const { files, stored, made, plan } = await example();
    // As the editor renames a plan: the document changes, and the file keeps its first name.
    const entry = stored.get(made.plan)!;
    entry.text = JSON.stringify(writePlan({ ...plan(), name: "Tour rig" }));
    expect(entry.file.name).toBe("Studio rig");
    expect(await fn.list(on, files)).toEqual({
      plans: [expect.objectContaining({ plan: made.plan, name: "Tour rig" })],
    });
    await expect(fn.create({ ...on, name: "Tour rig" }, files)).rejects.toThrow(
      /already has a plan called "Tour rig"/,
    );
  });

  test("answers which channels have no colour", async () => {
    const { files, ref } = await example();
    const found = await fn.fixtures(
      {
        ...ref,
        fixtures: { where: [{ field: "colour", is: "empty" }] },
        fields: ["channel", "purpose"],
      },
      files,
    );
    expect(found.matched).toBe(1);
    expect(found.fixtures).toEqual([
      expect.objectContaining({ channel: "21", purpose: "Chair special" }),
    ]);
  });

  test("counts fixtures by a column", async () => {
    const { files, ref } = await example();
    const counted = await fn.fixtures({ ...ref, countBy: "colour" }, files);
    expect(counted.counts).toContainEqual({ colour: "L201", count: 6 });
    await expect(
      fn.fixtures({ ...ref, countBy: "shoe size" }, files),
    ).rejects.toThrow(/isn't a column.*channel/);
  });

  test("gives the paperwork as rows or CSV", async () => {
    const { files, ref } = await example();
    const hookup = await fn.paperwork(
      { ...ref, report: "channel-hookup", format: "csv" },
      files,
    );
    expect(hookup.csv).toContain("Front wash");
    await expect(
      fn.paperwork({ ...ref, report: "shopping" }, files),
    ).rejects.toThrow(/channel-hookup/);
  });

  test("searches the symbol library", async () => {
    const found = await fn.symbols({ search: "mac aura", limit: 3 });
    expect(found.symbols[0]).toMatchObject({
      key: "martin-mac-aura",
      category: "moving",
    });
    expect(found.symbols[0].lengthMm).toBeGreaterThan(0);
  });

  test("says when a file isn't a plan", async () => {
    const { files } = fakeFiles();
    const { file } = await files.put({
      ...on,
      name: "notes.json",
      contentType: "application/json",
      text: '{"hello":1}',
    });
    await expect(fn.read({ ...on, plan: file.uuid }, files)).rejects.toThrow(
      /isn't a lighting plan/,
    );
  });
});

/** A part of the saved plan, typed loosely: `read` answers in more than one shape. */
const readPart = async (input: unknown, files: Parameters<typeof fn.read>[1]) =>
  (await fn.read(input, files)) as {
    part: string;
    total?: number;
    offset?: number;
    items?: unknown[];
    more?: string;
    document?: unknown;
  };

describe("plans too big for one answer", () => {
  test("fixtures come with their layer and height, and by the page", async () => {
    const { files, ref } = await example();
    const listed = await fn.fixtures(
      {
        ...ref,
        fields: ["channel", "heightMm", "layer"],
        sortBy: ["heightMm"],
        limit: 5,
      },
      files,
    );
    expect(listed.fixtures).toHaveLength(5);
    expect(listed.more).toMatch(/8 more.*offset: 5/);
    // The lowest is the lower of the two on the boom, and the next the higher.
    expect(listed.fixtures!.slice(0, 2)).toEqual([
      expect.objectContaining({ heightMm: 1200, layer: "Rig" }),
      expect.objectContaining({ heightMm: 2400, layer: "Rig" }),
    ]);
    // A fixture with no height of its own is at its bar's.
    expect(listed.fixtures![2]).toMatchObject({ heightMm: 5000 });
    const rest = await fn.fixtures({ ...ref, offset: 5 }, files);
    expect(rest.fixtures).toHaveLength(8);
    expect(rest.more).toBeUndefined();
    const counted = await fn.fixtures({ ...ref, countBy: "layer" }, files);
    expect(counted.counts).toEqual([{ layer: "Rig", count: 13 }]);
  });

  test("the saved plan is read a part at a time", async () => {
    const { files, ref, plan } = await example();
    const first = await readPart(
      { ...ref, part: "fixtures", limit: 10 },
      files,
    );
    expect(first).toMatchObject({ part: "fixtures", total: 13, offset: 0 });
    expect(first.more).toMatch(/offset: 10/);
    const second = await readPart(
      { ...ref, part: "fixtures", offset: 10 },
      files,
    );
    expect([...first.items!, ...second.items!]).toEqual(plan().fixtures);
    const rest = await readPart({ ...ref, part: "rest" }, files);
    expect(rest.document).toMatchObject({ info: { show: "Studio show" } });
    expect(rest.document).not.toHaveProperty("fixtures");
  });

  test("a big plan says how to read it, and its parts fit", async () => {
    const { files, ref } = await example();
    await fn.edit(
      {
        ...ref,
        steps: [
          { do: "add-position", name: "Grid", y: 9000, length: 300000 },
          {
            do: "add-fixtures",
            type: "generic-par-64",
            position: "Grid",
            count: 400,
            set: { notes: "x".repeat(400) },
          },
        ],
      },
      files,
    );
    await expect(
      fn.read({ ...ref, include: ["document"] }, files),
    ).rejects.toThrow(/part.*fixtures \(413\)/s);
    const page = await readPart({ ...ref, part: "fixtures" }, files);
    expect(page.items!.length).toBeLessThan(413);
    expect(JSON.stringify(page).length).toBeLessThan(190_000);
    expect(page.more).toMatch(/more: ask again with `offset/);
    await expect(
      fn.fixtures({ ...ref, fields: ["notes"] }, files),
    ).rejects.toThrow(/limit/);
  });
});

describe("the picture", () => {
  test("draws the sheet as a PNG", async () => {
    const { files, ref } = await example();
    const drawn = await fn.picture({ ...ref, widthPx: 600 }, files);
    expect(drawn.picture.mimeType).toBe("image/png");
    expect(atob(drawn.picture.data).slice(1, 4)).toBe("PNG");
    // The full width asked for, with nothing said about it being smaller.
    const wide = await fn.picture({ ...ref, widthPx: 2400 }, files);
    expect(wide.widthPx).toBe(2400);
    expect(wide.smaller).toBeUndefined();
    expect(drawn.widthPx).toBe(600);
    // A3 landscape.
    expect(drawn.heightPx).toBe(Math.round((600 * 297) / 420));
    expect(drawn.reading).toContain("stage left is on the right");
  });

  test("draws a closer view of one position", async () => {
    const { files, ref } = await example();
    const drawn = await fn.picture(
      { ...ref, position: "LX 1", widthPx: 400 },
      files,
    );
    expect(drawn.shows.x[0]).toBeLessThan(-4000);
    expect(drawn.shows.x[1]).toBeGreaterThan(4000);
    expect(drawn.shows.y[0]).toBeGreaterThan(0);
    await expect(
      fn.picture({ ...ref, position: "LX 9" }, files),
    ).rejects.toThrow(/LX 1/);
  });
});

describe("editing", () => {
  test("a later step names what an earlier one made", async () => {
    const { files, ref, plan } = await example();
    const edited = await fn.edit(
      {
        ...ref,
        steps: [
          { do: "add-position", name: "LX 2", y: 6000, length: 8000 },
          {
            do: "add-fixtures",
            type: "generic-par-64",
            position: "LX 2",
            count: 4,
          },
          { do: "set-fixtures", fixtures: "$2", set: { colour: "L106" } },
        ],
      },
      files,
    );
    expect(edited.version).toBe(2);
    expect(edited.steps[1].ids).toHaveLength(4);
    const reds = plan().fixtures.filter((f) => f.colour === "L106");
    expect(reds.map((f) => f.at.x)).toEqual(
      [-3500, -1167, 1167, 3500].map((x) => expect.closeTo(x, 0)),
    );
  });

  test("adding fixtures leaves the units already on the position alone", async () => {
    const { files, ref, plan } = await example();
    const bar = plan().positions.find((p) => p.name === "LX 1")!;
    const before = plan().fixtures.filter((f) => f.positionId === bar.id);
    expect(before.length).toBeGreaterThan(1);
    // Units that aren't a plain count, such as dimmer numbers.
    await fn.edit(
      {
        ...ref,
        steps: before.map((fixture, index) => ({
          do: "set-fixtures",
          fixtures: { ids: [fixture.id] },
          set: { unit: `D${40 - index}` },
        })),
      },
      files,
    );
    const units = () =>
      Object.fromEntries(
        plan()
          .fixtures.filter((f) => f.positionId === bar.id)
          .map((f) => [f.id, f.unit]),
      );
    const kept = units();

    const add = {
      do: "add-fixtures",
      type: "generic-par-64",
      position: "LX 1",
    };
    const added = await fn.edit(
      { ...ref, steps: [{ ...add, along: [100] }] },
      files,
    );
    const [id] = added.steps[0].ids!;
    expect(units()).toEqual({ ...kept, [id]: "" });
    expect(added.steps[0].did).toMatch(/units left alone/);

    const quiet = await fn.edit(
      { ...ref, steps: [{ ...add, along: [200], numberUnits: false }] },
      files,
    );
    expect(units()).toEqual({
      ...kept,
      [id]: "",
      [quiet.steps[0].ids![0]]: "",
    });
    expect(quiet.steps[0].did).not.toMatch(/units/);

    // Only when asked are the units already there counted again.
    await fn.edit(
      { ...ref, steps: [{ ...add, along: [300], numberUnits: true }] },
      files,
    );
    expect(Object.values(units()).sort()).toEqual(
      Object.keys(units())
        .map((_, index) => String(index + 1))
        .sort(),
    );

    // An empty position is numbered, as nothing there can change.
    await fn.edit(
      {
        ...ref,
        steps: [
          { do: "add-position", name: "LX 9", y: 9000, length: 6000 },
          { ...add, position: "LX 9", count: 3 },
        ],
      },
      files,
    );
    const lx9 = plan().positions.find((p) => p.name === "LX 9")!;
    expect(
      plan()
        .fixtures.filter((f) => f.positionId === lx9.id)
        .map((f) => f.unit),
    ).toEqual(["1", "2", "3"]);
  });

  test("a fixture changes layer and keeps its id", async () => {
    const { files, ref, plan } = await example();
    const before = plan().fixtures.filter((f) => f.colour === "L119");
    await fn.edit(
      {
        ...ref,
        steps: [
          {
            do: "set-fixtures",
            fixtures: {
              where: [{ field: "colour", is: "equals", value: "L119" }],
            },
            set: { layer: "House rig" },
          },
        ],
      },
      files,
    );
    const house = plan().layers.find((layer) => layer.name === "House rig")!;
    const after = plan().fixtures.filter((f) => f.layerId === house.id);
    expect(after.map((f) => f.id)).toEqual(before.map((f) => f.id));
    const found = await fn.fixtures(
      { ...ref, fixtures: { layer: "House rig" } },
      files,
    );
    expect(found.matched).toBe(4);
  });

  test("a boom has a bottom height, and its fixtures a height label", async () => {
    const { files, ref, plan } = await example();
    await fn.edit(
      {
        ...ref,
        steps: [
          {
            do: "update-position",
            position: "Boom SL",
            set: { bottomHeightMm: 1000 },
          },
          {
            do: "set-type",
            type: "etc-source-four-36",
            labels: { height: "right" },
          },
        ],
      },
      files,
    );
    const boom = plan().positions.find((p) => p.name === "Boom SL")!;
    expect(boom.zBottom).toBe(1000);
    const type = plan().fixtureTypes.find((t) =>
      t.labels.some((label) => label.field === "height"),
    );
    expect(type?.name).toMatch(/36/);
    const read = (await fn.read(ref, files)) as unknown as {
      positions: { name: string }[];
    };
    expect(read.positions.find((p) => p.name === "Boom SL")).toMatchObject({
      heightMm: 3000,
      bottomHeightMm: 1000,
    });
  });

  test("a fixture moved beside its boom still hangs on it", async () => {
    const { files, ref, plan } = await example();
    const boom = plan().positions.find((p) => p.name === "Boom SL")!;
    const on = () => plan().fixtures.filter((f) => f.positionId === boom.id);
    const [one] = on();
    const moved = await fn.edit(
      {
        ...ref,
        steps: [{ do: "move", items: [one.id], by: { x: 900, y: 300 } }],
      },
      files,
    );
    expect(on()).toHaveLength(2);
    expect(on()[0].at).toEqual({ x: one.at.x + 900, y: one.at.y + 300 });
    expect(moved.steps[0].did).toMatch(/still hangs on its boom/);

    // Taking it off is said outright, and so is hanging it again.
    const set = (position: string | null) =>
      fn.edit(
        {
          ...ref,
          steps: [
            { do: "set-fixtures", fixtures: [one.id], set: { position } },
          ],
        },
        files,
      );
    await set(null);
    expect(on()).toHaveLength(1);
    await set("Boom SL");
    expect(on()).toHaveLength(2);

    // A fixture moved off a bar hangs on none, and the step says so.
    const par = plan().fixtures.find((f) => f.colour === "L119")!;
    const off = await fn.edit(
      {
        ...ref,
        steps: [{ do: "move", items: [par.id], by: { x: 0, y: -1000 } }],
      },
      files,
    );
    expect(off.steps[0].did).toMatch(/left its bar/);
    expect(plan().fixtures.find((f) => f.id === par.id)!.positionId).toBeNull();
  });

  test("changes nothing when one step can't be done, and says which", async () => {
    const { files, ref, stored } = await example();
    const before = stored.get(ref.plan)!.text;
    const failing = fn.edit(
      {
        ...ref,
        steps: [
          { do: "set-info", show: "Changed" },
          {
            do: "add-fixtures",
            type: "generic-par-64",
            position: "LX 7",
            count: 2,
          },
        ],
      },
      files,
    );
    await expect(failing).rejects.toThrow(ToolError);
    await expect(failing).rejects.toThrow(/^Step 2 \(add-fixtures\).*LX 1/);
    expect(stored.get(ref.plan)!.text).toBe(before);
  });

  test("an unknown fixture type suggests ones that exist", async () => {
    const { files, ref } = await example();
    await expect(
      fn.edit(
        {
          ...ref,
          steps: [
            {
              do: "add-fixtures",
              type: "source four zzz",
              position: "LX 1",
              count: 1,
            },
          ],
        },
        files,
      ),
    ).rejects.toThrow(/symbols function/);
  });

  test("a dry run saves nothing", async () => {
    const { files, ref, stored } = await example();
    const tried = await fn.edit(
      { ...ref, dryRun: true, steps: [{ do: "delete", items: "all" }] },
      files,
    );
    expect(tried.saved).toBe(false);
    expect(tried.now.counts.fixtures).toBe(0);
    expect(stored.get(ref.plan)!.file.version).toBe(1);
  });

  test("is refused when the plan has moved on from ifVersion", async () => {
    const { files, ref } = await example();
    const step = { do: "set-info", revision: "Rev B" };
    await fn.edit({ ...ref, ifVersion: 1, steps: [step] }, files);
    await expect(
      fn.edit({ ...ref, ifVersion: 1, steps: [step] }, files),
    ).rejects.toThrow(/now version 2/);
  });

  test("applies its steps again when someone else saves first", async () => {
    const { files, ref, plan } = await example();
    // Someone saves between this edit's read and its write, once.
    let raced = false;
    const racing: fn.PlanFiles = {
      ...files,
      async put(args) {
        if (!raced) {
          raced = true;
          await fn.edit(
            { ...ref, steps: [{ do: "set-info", designer: "Someone else" }] },
            files,
          );
        }
        return files.put(args);
      },
    };
    const edited = await fn.edit(
      { ...ref, steps: [{ do: "set-info", revision: "Rev B" }] },
      racing,
    );
    expect(edited.version).toBe(3);
    // Both changes are there.
    expect(plan().info).toMatchObject({
      designer: "Someone else",
      revision: "Rev B",
    });
  });

  test("gives up when the plan keeps changing", async () => {
    const { files, ref } = await example();
    const busy: fn.PlanFiles = {
      ...files,
      async put() {
        throw new Conflict("changed");
      },
    };
    await expect(
      fn.edit({ ...ref, steps: [{ do: "set-info", show: "x" }] }, busy),
    ).rejects.toThrow(/Nothing was changed/);
  });

  test("hangs fixtures in the gaps between others, and respaces them", async () => {
    const { files, ref, plan } = await example();
    await fn.edit(
      {
        ...ref,
        steps: [
          {
            do: "add-fixtures",
            type: "martin-mac-aura",
            position: "FOH bar",
            betweenFixtures: { type: "etc-source-four-26" },
          },
          {
            do: "move",
            items: { position: "LX 1", type: "generic-par-64" },
            x: [-3500, -1500, 1500, 3500],
          },
        ],
      },
      files,
    );
    const at = (type: string) => {
      const id = plan().fixtureTypes.find((t) => t.symbol.key === type)!.id;
      return plan()
        .fixtures.filter((f) => f.typeId === id)
        .map((f) => f.at.x)
        .sort((a, b) => a - b);
    };
    expect(at("martin-mac-aura")).toEqual([-2600, -1300, 0, 1300, 2600]);
    expect(at("generic-par-64")).toEqual([-3500, -1500, 1500, 3500]);
  });

  test("draws a boom's fixtures in a row beside it, the highest as unit 1", async () => {
    const { plan } = await example();
    const boom = plan().positions.find((p) => p.name === "Boom SL")!;
    const onBoom = plan().fixtures.filter((f) => f.positionId === boom.id);
    expect(onBoom.map((f) => [f.z, f.unit])).toEqual([
      [1200, "2"],
      [2400, "1"],
    ]);
    // Away from the centre line, clear of each other.
    expect(onBoom[0].at.x).toBeGreaterThan(boom.path[0].x);
    expect(onBoom[1].at.x - onBoom[0].at.x).toBeGreaterThanOrEqual(600);
  });

  test("copies a venue's plan onto a project as its house rig", async () => {
    const { files, ref } = await example();
    const venue = { record: "location", uuid: "venue-1" } as const;
    const house = await fn.create(
      { ...venue, name: "House rig", copyOf: ref },
      files,
    );
    const show = await fn.create(
      {
        record: "project",
        uuid: "project-2",
        name: "Tour",
        copyOf: { ...venue, plan: house.plan },
      },
      files,
    );
    expect(show.now.counts.fixtures).toBe(13);
    await expect(
      fn.create({ ...venue, name: "House rig" }, files),
    ).rejects.toThrow(/already has a plan/);
  });
});
