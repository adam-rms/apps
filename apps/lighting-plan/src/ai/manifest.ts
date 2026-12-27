// The functions the App adds to AdamRMS, as its manifest lists them (app.json's `provides`).
// test/aiManifest.test.ts fails if app.json differs, and run with UPDATE_MANIFEST=1 it writes them there.
// A function's name is permanent once published: AdamRMS AI, AI tools and people's own code call
// it as app.lighting-plan.<name>.
import { REPORTS } from "../paperwork/reports";
import { STEP_NAMES } from "./steps";

const record = {
  type: "string",
  enum: ["project", "location"],
  description:
    "What the plan belongs to: a project (a show's plan) or a location (a venue's plan, such as its house rig)",
};
const uuid = {
  type: "string",
  description: "The UUID of that project or location",
};
const plan = {
  type: "string",
  description: "The plan's id, as the list and create functions give it",
};
const on = { record, uuid };
const onPlan = { record, uuid, plan };

const steps = {
  type: "array",
  minItems: 1,
  maxItems: 200,
  items: { type: "object" },
  description: `What to do, in order. Each step is an object whose \`do\` is one of: ${STEP_NAMES.join(", ")}. The guide function lists what each does, and with a step's name as its topic gives every field the step takes. Such as { "do": "add-fixtures", "type": "etc-source-four-26", "position": "LX 1", "count": 8, "channelFrom": 1 }. A later step can name what an earlier one made as "$1", "$2" and so on`,
};

const fixtureSelector = {
  description:
    'Which fixtures. Left out or "all": every one. Or a list of fixture ids. Or an object where every part given must fit: { "position": "LX 1" or a list of positions, "type": a type\'s name or symbol key, "channel": "1-12, 15", "layer": a layer\'s name, "where": [{ "field": "colour", "is": "empty" }] }. A where test\'s `is` is empty, set, equals, not-equals or contains, the last three with a `value`',
};

const GUIDE_FIRST =
  "Call the guide function first: it explains the coordinates and how to work.";

export const PROVIDES = [
  {
    name: "guide",
    summary:
      "Explains how to read and draw lighting plans with these functions",
    description:
      "Read this before using the other lighting plan functions. It explains the coordinates (millimetres, from the centre line and setting line), how to work, how to choose fixtures in a step, and what makes a good rig. With a topic it gives more: `steps` lists every edit step, a step's name such as `add-fixtures` gives every field it takes, `example` is a small rig from start to finish, and `columns` lists the fixture columns and the reports.",
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planGuide",
    input: {
      type: "object",
      properties: {
        topic: {
          type: "string",
          description:
            "Left out for the overview. Or: steps, example, columns, or the name of a step such as add-fixtures",
        },
      },
    },
  },
  {
    name: "list",
    summary: "Lists the lighting plans on a project or location",
    description:
      "Gives each plan's id, name and version. A project's plan is the show's. A location's plans are its venue's, such as its house rig.",
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planList",
    files: "read",
    input: { type: "object", properties: on, required: ["record", "uuid"] },
  },
  {
    name: "read",
    summary:
      "Describes a lighting plan: its positions, fixture types, layers and sheet",
    description: `Gives the plan's version, title block, sheet, layers, fixture types, counts, and every position with where it runs, its height and how many fixtures hang on it. Ask for more with \`include\`, or for the plan exactly as it's saved, a part at a time, with \`part\`. For questions about fixtures, the fixtures function is better. ${GUIDE_FIRST}`,
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planRead",
    files: "read",
    input: {
      type: "object",
      properties: {
        ...onPlan,
        include: {
          type: "array",
          items: {
            type: "string",
            enum: ["fixtures", "shapes", "notes", "document"],
          },
          description:
            "More to return: every fixture, the drawn shapes, the notes, or the whole plan document as it's saved. A big plan's document is more than one answer holds: read it with `part`",
        },
        part: {
          type: "string",
          enum: [
            "rest",
            "layers",
            "positions",
            "fixtureTypes",
            "fixtures",
            "shapes",
            "notes",
            "backdrops",
            "sheets",
          ],
          description:
            "Gives one list of the saved plan document in place of the description, as `items`, with `total` and, if there are more, how to ask for them. rest is everything in the document that isn't one of those lists, such as its title block and sheet",
        },
        offset: {
          type: "integer",
          minimum: 0,
          description: "With `part`: how many items to skip. 0 if left out",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 5000,
          description:
            "With `part`: the most items to give. Left out, as many as one answer holds",
        },
      },
      required: ["record", "uuid", "plan"],
    },
  },
  {
    name: "fixtures",
    summary: "Lists, filters or counts the fixtures on a lighting plan",
    description:
      'Answers questions about a rig, such as which channels have no colour ({ "fixtures": { "where": [{ "field": "colour", "is": "empty" }] } }), what hangs on LX 2, or how many of each type there are ({ "countBy": "type" }). Each fixture comes with its id, its layer, where it is and how high in millimetres, and the columns asked for. A long list comes 500 at a time. The guide function\'s `columns` topic lists the columns.',
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planFixtures",
    files: "read",
    input: {
      type: "object",
      properties: {
        ...onPlan,
        fixtures: fixtureSelector,
        fields: {
          type: "array",
          items: { type: "string" },
          description:
            "The columns to give for each fixture. Left out: position, unit, type, channel, address, colour, purpose",
        },
        sortBy: {
          type: "array",
          items: { type: "string" },
          description:
            'Columns to sort by, first one first. Left out: position, then unit. Such as ["channel"]',
        },
        countBy: {
          type: "string",
          description:
            "A column to count the chosen fixtures by, in place of listing them. Such as type, colour, position or layer",
        },
        offset: {
          type: "integer",
          minimum: 0,
          description: "How many fixtures to skip. 0 if left out",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 2000,
          description: "The most fixtures to list. 500 if left out",
        },
      },
      required: ["record", "uuid", "plan"],
    },
  },
  {
    name: "check",
    summary: "Checks a lighting plan for problems",
    description:
      "Lists what's wrong with a plan: two fixtures on one channel or address, addresses that overlap or run past the end of a universe, fixtures with no channel, fixtures that overlap or hang too close together, bars over their safe working load, text too small to read at the sheet's scale, text printed over other text or off the sheet. Each problem names the fixtures it's about by id.",
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planCheck",
    files: "read",
    input: {
      type: "object",
      properties: onPlan,
      required: ["record", "uuid", "plan"],
    },
  },
  {
    name: "paperwork",
    summary:
      "Gives one of a lighting plan's reports, such as the channel hookup",
    description: `Builds a report from the plan, as rows or as CSV. The reports are: ${REPORTS.map((report) => `${report.key} (${report.title})`).join(", ")}.`,
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planPaperwork",
    files: "read",
    input: {
      type: "object",
      properties: {
        ...onPlan,
        report: {
          type: "string",
          enum: REPORTS.map((report) => report.key),
          description: "Which report",
        },
        format: {
          type: "string",
          enum: ["rows", "csv"],
          description:
            "rows (the default) gives the columns and each section's rows. csv gives the same as CSV text",
        },
      },
      required: ["record", "uuid", "plan", "report"],
    },
  },
  {
    name: "symbols",
    summary: "Searches the library of fixture symbols",
    description:
      'Finds fixtures to hang by name, maker or kind, such as "source four 26", "mac aura" or "fresnel". Each result has the key to give as a step\'s `type`, its real size in millimetres, and its wattage, weight and DMX modes where the maker publishes them. Generic symbols (such as par-64 or a plain profile) have no maker.',
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planSymbols",
    input: {
      type: "object",
      properties: {
        search: {
          type: "string",
          description:
            "Words to look for in the name, maker and other names people use. Left out, the whole library in order",
        },
        category: {
          type: "string",
          description:
            "Only this kind: profile, fresnel, pc, par, flood, batten, moving, effect, followspot, atmosphere, other, accessory, control, staging, sound, video or equipment",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "How many to return. 20 if left out",
        },
      },
    },
  },
  {
    name: "picture",
    summary: "Draws a lighting plan as a picture, to look at",
    description:
      "Draws the plan as the editor does and returns it as a PNG: the whole sheet, or a closer view of one position or area so its labels can be read. It's seen from above with upstage at the top, so stage left is on the right. A grid labelled in metres shows where things are. Use it after changes to see that the rig looks right: fixtures on their bars, pointing the right way, evenly spaced, nothing overlapping.",
    kind: "read",
    permission: "ORGANISATION_FILES.VIEW",
    handler: "planPicture",
    files: "read",
    image: "picture",
    input: {
      type: "object",
      properties: {
        ...onPlan,
        layout: {
          type: "string",
          enum: ["scaled", "schematic"],
          description:
            "Which layout to draw. Left out, the one the plan prints: scaled is true to size, schematic spreads the bars out to make room for labels",
        },
        view: {
          type: "string",
          enum: ["sheet", "drawing"],
          description:
            "sheet (the default) draws the whole printed sheet with its title block and key. drawing draws only what's on the plan, as large as it fits",
        },
        position: {
          type: "string",
          description:
            "Draws a closer view of this position and what hangs on it, by name or id",
        },
        area: {
          type: "object",
          properties: {
            x0: { type: "number" },
            y0: { type: "number" },
            x1: { type: "number" },
            y1: { type: "number" },
          },
          required: ["x0", "y0", "x1", "y1"],
          description:
            "Draws a closer view of this part of the plan, in millimetres: x from the centre line, y from the setting line. Such as { x0: -5000, y0: 0, x1: 5000, y1: 4000 }",
        },
        grid: {
          type: "boolean",
          description:
            "Whether to draw the grid of metre lines, with the centre line and setting line. true if left out",
        },
        widthPx: {
          type: "integer",
          minimum: 300,
          maximum: 2400,
          description:
            "The picture's width in pixels. 1600 if left out. A picture of a busy plan can come back narrower, and says so in `smaller`: ask for part of the plan with `area` or `position` to see it larger",
        },
      },
      required: ["record", "uuid", "plan"],
    },
  },
  {
    name: "create",
    summary: "Creates a lighting plan on a project or location",
    description: `Makes a new plan, empty or as a copy of another, and can draw it in the same call with the steps the edit function takes. Copying a location's plan onto a project starts the show's plan from the venue's house rig, with its fixtures marked as the venue's own. Returns the new plan's id and version, what each step did, and the checks. ${GUIDE_FIRST}`,
    kind: "write",
    permission: "ORGANISATION_FILES.CREATE",
    handler: "planCreate",
    files: "read-write",
    input: {
      type: "object",
      properties: {
        ...on,
        name: {
          type: "string",
          description: "The plan's name, such as Winter revue rig",
        },
        copyOf: {
          type: "object",
          properties: {
            record: { type: "string", enum: ["project", "location"] },
            uuid: { type: "string" },
            plan: { type: "string" },
          },
          required: ["record", "uuid", "plan"],
          description:
            "A plan to start from, as { record, uuid, plan }: usually one of the venue's, on its location",
        },
        steps: { ...steps, minItems: 0 },
      },
      required: ["record", "uuid", "name"],
    },
  },
  {
    name: "edit",
    summary:
      "Changes a lighting plan: positions, fixtures, numbering, set and sheet",
    description: `Applies a list of steps to a plan and saves it as one change. If any step can't be done, nothing is changed, and the error says which step and how to put it right. Steps work at the level a designer thinks in: add a bar, hang eight of a fixture evenly along it, number channels, patch addresses, set colours, move, copy, mirror, draw the stage, set the sheet. The steps are applied to the plan's newest version, so someone else's saved work is never overwritten. Returns the new version, what each step did, with the ids of what it made, and the checks. ${GUIDE_FIRST}`,
    kind: "write",
    permission: "ORGANISATION_FILES.UPDATE",
    handler: "planEdit",
    files: "read-write",
    input: {
      type: "object",
      properties: {
        ...onPlan,
        steps,
        ifVersion: {
          type: "integer",
          description:
            "Only make the change if the plan is still at this version. Left out, the steps are applied to whatever the plan is now",
        },
        dryRun: {
          type: "boolean",
          description:
            "true to try the steps and return what would happen, without saving",
        },
      },
      required: ["record", "uuid", "plan", "steps"],
    },
  },
] as const;
