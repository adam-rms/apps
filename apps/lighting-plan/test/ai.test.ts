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

describe("the picture", () => {
  test("draws the sheet as a PNG", async () => {
    const { files, ref } = await example();
    const drawn = await fn.picture({ ...ref, widthPx: 600 }, files);
    expect(drawn.picture.mimeType).toBe("image/png");
    expect(atob(drawn.picture.data).slice(1, 4)).toBe("PNG");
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
