# Lighting plan

Draws a lighting plan on each project: the bars, the fixtures on them and the venue's set, to scale. It adds a **Lighting plan** tab to each project, and to each location for its venue's own plan, such as its house rig.

It's being built. So far it has the plan document every part of the editor shares, and a page that lists a record's plans and makes new ones, on a project from one of its venue's. The editor itself comes next.

## What it shows

- **A document that doesn't depend on what draws it** (`src/model`): fixtures and what paperwork needs to know about each, the positions they hang on, fixture types and their symbols, layers, the set, notes, backdrops and page setup. One Zod schema checks a saved plan, fills in what an older plan doesn't have and gives the editor its types.
- **Files on records** (`src/data.ts`): each plan is a JSON file on the project or location, saved with `ifVersion`, so it never writes over someone else's change. A project's page reads its venue's plans with `files.list({ on: "venue" })`.
- **Linking to stock:** a fixture type can name the asset type it is, and a fixture the one asset it is, by their UUIDs. The plan still opens if either has gone.
- **Read only for viewers:** `context.canWriteFiles` says whether the member may change the project's files.

`src/handlers.js` holds one handler that does nothing, since every App needs code to install. The editor's work all happens in its page.

## The plan document

Lengths are millimetres in the real world. The origin is where the centre line meets the setting line, x runs towards stage left, y runs upstage and z is height above the stage floor. Sizes on the printed page, such as text and line weights, have names ending `PaperMm`. A plan has two layouts of the same positions and fixtures: scaled, and schematic, with the bars spaced out to read clearly. `src/model/schema.ts` describes every field.

A saved plan is `{ format: "adamrms-lighting-plan", version, plan }`. Raise `PLAN_VERSION` when an older version of the App couldn't read what this one writes: it then refuses to open the plan, so it can't save over what it doesn't understand.

## Paperwork

`src/paperwork` makes a plan's paperwork from the plan document alone, so it works with or without the drawing.

- **The fixture table:** every fixture as a row to sort, search and change. Choosing a cell edits it, Tab moves along the row and Enter moves down. Several fixtures can have one field set at once, or a field numbered in sequence. Addresses step by each fixture's address count.
- **Reports** (`reports.ts`): channel hookup, instrument schedule, address and dimmer schedule with free addresses, equipment list, circuit schedule, colour cut list, gobo and accessory list, position summary and patch, plus custom reports with chosen columns, sorting, grouping and totals. Each is built once as a table of text, which the screen, the CSV (`csv.ts`) and the PDF (`pdf.ts`) all draw from.
- **Checks** (`checks.ts`): shared channels, overlapping addresses, a fixture running past address 512, fixtures with no channel, address, mode, unit or position, and a position over its safe working load.
- **Edits are functions** (`edits.ts`): each takes a plan and returns a new one. `<Paperwork>` hands the changed plan to `onChange` with a few words on what changed, so whatever holds the open plan keeps it as one undo step, and it shares the selected fixtures' ids with the drawing.

Custom report layouts are kept in the App's own values (`storage.app`), so an organisation's members share them.

## Working on it

```bash
npm run build -w apps/lighting-plan
npm run dev -w apps/lighting-plan
npx vitest run apps/lighting-plan
```

The dev server shows the page on its own, but it only connects to AdamRMS when it's shown as an App page.
