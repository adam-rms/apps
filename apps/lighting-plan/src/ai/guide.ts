// The manual for whoever drives the plan functions: an AI assistant, or a person writing code.
// It's a function's output, not a description, because a description has to stay short and this
// is what makes a first plan come out right.
import { REPORTS } from "../paperwork/reports";
import { COLUMNS } from "../paperwork/rows";
import { PLACE_COLUMNS, ToolError } from "./select";
import { STEP_NAMES, stepSchemas, stepSummaries } from "./steps";

const OVERVIEW = `# Lighting plans

A lighting plan is a drawing of a rig seen from above: the positions fixtures hang on (bars, trusses, booms, the floor), the fixtures themselves, and the stage and set around them. Each plan belongs to a project (a show's plan) or a location (a venue's drawing and house rig).

## Coordinates

- Everything is in millimetres. 1 m is 1000.
- x is measured from the centre line. Positive x is stage left, which is the right of the drawing, as the audience sees it.
- y is measured from the setting line (usually the back of the proscenium, or the front edge of the stage). Positive y is upstage, the top of the drawing. Front of house is negative y.
- Heights are above the stage floor.
- A direction is \`upstage\`, \`downstage\`, \`stage-left\` or \`stage-right\`, or degrees anticlockwise seen from above, where 0 faces upstage and 90 faces stage right.
- Sizes of text and line widths are in millimetres on the printed sheet, so they stay readable at any scale.

## How to work

1. Find the plan with \`list\`, or make one with \`create\`. \`create\` takes the same steps as \`edit\`, so a whole first draft can go in one call.
2. Look before changing: \`read\` gives the positions, types, layers and counts. \`fixtures\` lists or counts fixtures, and answers questions such as which channels have no colour.
3. Change it with \`edit\`, which takes a list of steps and applies them together. If any step can't be done, none are, and the error says which step and how to put it right. \`dryRun: true\` shows what would happen without saving.
4. Look at the result: \`picture\` draws the plan, \`check\` lists problems (clashing channels and addresses, overloaded bars, text too small to read), and \`edit\` returns the checks too. Draw a picture after every large change. Zoom in with \`position\` or \`area\` to read labels.
5. \`paperwork\` gives the channel hookup, instrument schedule and the other reports.

Choose fixtures with \`symbols\`, which searches the library by name, maker or kind, and gives each symbol's key. A plan only needs the key: the type is added to the plan the first time it's used.

## Designing a rig well

- Draw the stage first (its edge, the proscenium, any set), then the positions, then the fixtures. The picture is much easier to read with the stage on it.
- Hang by position: front light on front of house bars or booms at negative y, then overhead bars working upstage.
- A fixture's front is where its light comes out. Front light points \`upstage\`, backlight \`downstage\`, and side light across the stage. \`focusAt\` turns each fixture to face a point.
- Leave at least 450 mm between fixtures on a bar, more for moving lights.
- Give every light a channel, and patch addresses with \`addressFrom\` or a \`number\` step, so the hookup is complete. Say what each group is for with \`purpose\`.
- Unit numbers belong to whoever made the plan. Some count each bar from 1, others write a dimmer or socket number there. Adding fixtures to a position that already has some never changes the units there, and the new ones have none: set theirs, or count the whole position again with a \`renumber-units\` step only if that is how the plan numbers them.
- Finish with \`set-info\` for the title block and \`set-page\` with \`fit: true\`, so everything is on the sheet.

## Choosing fixtures in a step

Steps that act on fixtures take a \`fixtures\` selector:

- \`"all"\`, one id, or a list of ids.
- \`"$2"\`: everything the second step of this same edit made. Steps count from 1.
- An object, where every part given must fit: \`{ "position": "LX 1" }\`, \`{ "type": "etc-source-four-26" }\`, \`{ "channel": "1-12, 15" }\`, \`{ "layer": "Rig" }\`, \`{ "position": ["LX 1", "LX 2"], "where": [{ "field": "colour", "is": "empty" }] }\`.

Steps that move, copy or delete also take \`{ "positions": ["LX 1"] }\` for whole positions, and the id of a shape or note.

## Saving alongside other people

A plan has a version, which goes up with every save. \`edit\` applies its steps to the newest version, so it never overwrites someone else's work with an old copy. Pass \`ifVersion\` when the steps only make sense for the plan as you read it, and the edit is refused if it has changed since.

## More

- \`guide\` with \`topic: "steps"\` lists every step.
- \`guide\` with a step's name as the topic, such as \`add-fixtures\`, gives every field it takes.
- \`guide\` with \`topic: "example"\` is a small rig from start to finish.
- \`guide\` with \`topic: "columns"\` lists the columns \`fixtures\` can show, sort and count by, and the reports.
`;

const EXAMPLE = {
  about:
    "A small end-on rig as one create call: the stage, two bars and a boom, a front wash, backlight, a special, then the title block and sheet.",
  function: "create",
  input: {
    record: "project",
    uuid: "<the project's UUID>",
    name: "Studio rig",
    steps: [
      {
        do: "add-shape",
        kind: "rectangle",
        at: { x: 0, y: 3000 },
        widthMm: 8000,
        heightMm: 6000,
      },
      {
        do: "add-note",
        at: { x: 0, y: -600 },
        text: "Audience",
        align: "centre",
      },
      {
        do: "add-position",
        name: "FOH bar",
        y: -2000,
        length: 8000,
        heightMm: 5500,
      },
      {
        do: "add-position",
        name: "LX 1",
        y: 4500,
        length: 8000,
        heightMm: 5000,
      },
      {
        do: "add-position",
        name: "Boom SL",
        kind: "boom",
        at: { x: 4600, y: 1500 },
        heightMm: 3000,
      },
      {
        do: "add-fixtures",
        type: "etc-source-four-26",
        position: "FOH bar",
        count: 6,
        margin: 750,
        pointing: "upstage",
        channelFrom: 1,
        addressFrom: 1,
        set: { colour: "L201", purpose: "Front wash" },
      },
      {
        do: "add-fixtures",
        type: "generic-par-64",
        position: "LX 1",
        x: [-3000, -1000, 1000, 3000],
        pointing: "downstage",
        channelFrom: 11,
        addressFrom: 11,
        set: { colour: "L119", purpose: "Backlight" },
      },
      {
        do: "add-fixtures",
        type: "etc-source-four-36",
        position: "LX 1",
        x: [0],
        focusAt: { x: 0, y: 2000 },
        channelFrom: 21,
        addressFrom: 21,
        set: { purpose: "Chair special" },
      },
      {
        do: "add-fixtures",
        type: "etc-source-four-36",
        position: "Boom SL",
        heightsMm: [1200, 2400],
        pointing: "stage-right",
        channelFrom: 31,
        addressFrom: 31,
        set: { colour: "L202", purpose: "Side light SL" },
      },
      { do: "renumber-units", positions: ["LX 1"] },
      {
        do: "set-type",
        type: "etc-source-four-26",
        labels: { channel: "inside", colour: "front", unit: "behind" },
      },
      {
        do: "set-info",
        show: "Studio show",
        designer: "A. Designer",
        revision: "Rev A",
      },
      { do: "set-page", paper: "A3", orientation: "landscape", fit: true },
    ],
  },
  then: "Call picture with the plan's id to see it, and check to list anything wrong.",
};

/** The guide, or the part of it a topic asks for. */
export function guide(topic?: string) {
  const asked = (topic ?? "").trim().toLowerCase();
  if (!asked || asked === "overview")
    return { topic: "overview", guide: OVERVIEW, steps: stepSummaries() };
  if (asked === "steps") return { topic: "steps", steps: stepSummaries() };
  if (asked === "example") return { topic: "example", example: EXAMPLE };
  if (asked === "columns")
    return {
      topic: "columns",
      columns: COLUMNS.map((column) => ({
        key: column.key,
        label: column.label,
      })),
      placeColumns: PLACE_COLUMNS,
      customColumns:
        'An organisation\'s own columns are "custom:<name>", such as custom:Rigger.',
      reports: REPORTS.map((report) => ({
        report: report.key,
        title: report.title,
      })),
    };
  if ((STEP_NAMES as string[]).includes(asked)) {
    return {
      topic: asked,
      step: stepSummaries().find((line) => line.startsWith(`${asked}:`)),
      schema: stepSchemas()[asked],
    };
  }
  throw new ToolError(
    `There is no guide topic "${topic}". The topics are: overview, steps, example, columns, and each step's name: ${STEP_NAMES.join(", ")}.`,
  );
}
