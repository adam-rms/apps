# Lighting plan

Draws a lighting plan on each project: the bars, the fixtures on them and the venue's set, to scale. It adds a **Lighting plan** tab to each project, and to each location for its venue's own plan, such as its house rig.

It's being built. So far it has the plan document every part of the editor shares, a page that lists a record's plans and makes new ones, on a project from one of its venue's, or from a `.lxxplot` file with **Import plan**, each plan's equipment beside the organisation's stock, and the editor's canvas: bars and fixtures drawn to scale or as a schematic, with undo and a PDF of the sheet.

## What it shows

- **A document that doesn't depend on what draws it** (`src/model`): fixtures and what paperwork needs to know about each, the positions they hang on, fixture types and their symbols, layers, the set, notes, backdrops and page setup. One Zod schema checks a saved plan, fills in what an older plan doesn't have and gives the editor its types.
- **A symbol library drawn from sizes** (`src/symbols`): each fixture's symbol is worked out from its length and width by one small function per family of lantern, so a new fixture is a line of data, not a drawing. Each named fixture carries its maker's published figures and where they came from. Every fixture also has the other names people call it, and `searchLibrary` finds it by any of them, so "mac viper" or "s4 26" comes up with the right light. The library also holds things that aren't lights: staging platforms, legs and handrails at their real size, control desks, speakers, screens, cases, and small items such as radio microphones as pictures of themselves.
- **Files on records** (`src/data.ts`): each plan is a JSON file on the project or location, saved with `ifVersion`, so it never writes over someone else's change. A project's page reads its venue's plans with `files.list({ on: "venue" })`.
- **Linking to stock** (`src/adamrms`): a fixture type can name the asset type it is, and a fixture the one asset it is, by their UUIDs. The plan still opens if either has gone. From those links the page calls organisation functions as the member using it:
  - `asset-types.list` and `assets.list` search as the member types, to choose which asset type or asset something is.
  - `availability.check` says how many of each asset type are free over the project's dates.
  - `project-lines.list` and `project-lines.add` add what the plan needs beyond what the project already has. The member sees each asset type and how many, and confirms, before anything is added.
  - `maintenance-jobs.list` shows open maintenance jobs on fixtures that name their asset.
- **Checking what the member may do:** `context.canCall` says which of those functions this member may call, so the page hides what they can't do.
- **Opening plans drawn elsewhere** (`src/exchange`): `importLxxplot` reads a `.lxxplot` file into a plan document. It brings the page, layers, positions, fixtures and their paperwork, drawn shapes and notes, and hangs each fixture on its nearest position. Symbols are never taken from the file: each fixture type gets the symbol library's own drawing of that fixture where it has one, or else its symbol for that class of fixture, and the member is told of any type nothing fits. A title block drawn in the file comes across as it was drawn, as shapes and notes. So does a key made by hand, with one fixture of each type and its name typed beside it: each line becomes the library's symbol and a note, not a fixture, and its name is what its type is called and matched by.
- **Read only for viewers:** `context.canWriteFiles` says whether the member may change the project's files.

`src/handlers.js` holds one handler that does nothing, since every App needs code to install. The editor's work all happens in its page.

## The canvas

`src/canvas` draws a plan and edits it. It's React and SVG, with nothing else underneath.

- **One drawing for screen and paper** (`PlanDrawing.tsx`, `Sheet.tsx`): the plan is SVG in real millimetres, and the PDF is made from the same elements with jsPDF and svg2pdf.js (`pdf.tsx`). So the PDF is lines and text at the sheet's true scale, not a picture, and it matches the screen. Only attributes style the drawing, never CSS, because the PDF reads attributes alone.
- **Its own font** (`src/font`): a page can't fetch a font, and each computer has different ones, so the App carries Arimo, which has Helvetica's widths. `loadPlanFont` hands it to the browser as bytes, `usePlanFont` puts it in a PDF, and the picture for AI tools draws its outlines. So text is the same shape and width on screen, in the PDF, on a public link and in a picture. `faces.ts` and `ai/picture/glyphs.ts` hold the font, cut down to Latin letters with accents and the signs plans use. Those two files are under the SIL Open Font License (`src/font/OFL.txt`), not this repository's MIT licence. `scripts/fonts.py` wrote them.
- **Two layouts of the same fixtures** (`layout.ts`): to scale, and a schematic with the bars spaced out to read. A fixture on a bar is drawn in the schematic as far along the bar's schematic line as it really is, so its place is stored once.
- **Edits that never change a plan in place** (`edit.ts`): each returns a new plan, so undo is a list of the plans there have been (`history.ts`), and they share everything that didn't change.
- **A view that stays quick on a big rig** (`Canvas.tsx`): while the view is panned or zoomed, the SVG already drawn is moved as a picture, and drawn again when the gesture ends. A bar takes its fixtures with it, and a fixture dropped near a bar hangs on it.
- **Keys:** V select, H move the view, B position, F fixture, L line, R rectangle, E ellipse, T note. Arrows nudge, [ and ] turn, Delete removes, and Ctrl or Cmd with Z, C, X, V, D and A do what they do elsewhere. Alt places freely, off the grid, and Shift keeps a line straight.

## The plan document

Lengths are millimetres in the real world. The origin is where the centre line meets the setting line, x runs towards stage left, y runs upstage and z is height above the stage floor. Sizes on the printed page, such as text and line weights, have names ending `PaperMm`. A plan has two layouts of the same positions and fixtures: scaled, and schematic, with the bars spaced out to read clearly. `src/model/schema.ts` describes every field.

A saved plan is `{ format: "adamrms-lighting-plan", version, plan }`. Raise `PLAN_VERSION` when an older version of the App couldn't read what this one writes: it then refuses to open the plan, so it can't save over what it doesn't understand.

## Paperwork

`src/paperwork` makes a plan's paperwork from the plan document alone, so it works with or without the drawing.

- **The fixture table:** every fixture as a row to sort, search and change. Choosing a cell edits it, Tab moves along the row and Enter moves down. Several fixtures can have one field set at once, or a field numbered in sequence. Addresses step by each fixture's address count.
- **Reports** (`reports.ts`): channel hookup, instrument schedule, address and dimmer schedule with free addresses, equipment list, circuit schedule, colour cut list, gobo and accessory list, position summary and patch, plus custom reports with chosen columns, sorting, grouping and totals. Each is built once as a table of text, which the screen, the CSV (`csv.ts`) and the PDF (`pdf.ts`) all draw from.
- **Checks** (`checks.ts`): shared channels, overlapping addresses, a fixture running past address 512, fixtures with no channel, address, mode, unit or position, and a position over its safe working load. A fixture with no weight or wattage is never counted as nothing: a total it's in is given as the least it can be, with how many fixtures it leaves out, and a position with a safe working load can't pass its check until every fixture on it has a weight.
- **Spacing** (`spacing.ts`): fixtures on one position that overlap at their real size, allowing for how each is turned, or hang closer than the plan's smallest spacing. It judges where things really are, not the schematic layout.
- **Readability** (`readability.ts`): on the layout that prints, text smaller than the plan's smallest size, text written over other text and text that runs off the sheet. It reads each text's place from `src/canvas/texts.ts`, which works out where the drawing writes every label, position name and note.
- **Edits are functions** (`edits.ts`): each takes a plan and returns a new one. `<Paperwork>` hands the changed plan to `onChange` with a few words on what changed, so whatever holds the open plan keeps it as one undo step, and it shares the selected fixtures' ids with the drawing.

Custom report layouts are kept in the App's own values (`storage.app`), so an organisation's members share them.

## Working on it

```bash
npm run build -w apps/lighting-plan
npm run dev -w apps/lighting-plan
npx vitest run apps/lighting-plan
```

The dev server shows the page on its own, but it only connects to AdamRMS when it's shown as an App page.

## Functions for AI tools

The App adds ten functions to AdamRMS (`manifest.provides`), so AdamRMS AI and any AI tool connected to AdamRMS can read a plan, answer questions about it, and draw one. They're called as `app.lighting-plan.<name>`, by anyone who may see the record's files (or change them, for the two that write), and every call acts with that member's own permissions.

| Function    | What it does                                                                               |
| ----------- | ------------------------------------------------------------------------------------------ |
| `guide`     | Explains the coordinates, how to work, and every edit step. An assistant reads this first. |
| `list`      | The plans on a project or location.                                                        |
| `read`      | A plan's positions, fixture types, layers and sheet.                                       |
| `fixtures`  | Lists, filters or counts fixtures, such as every channel with no colour.                   |
| `check`     | The same checks the editor makes: numbering, patch, spacing, loads and readable text.      |
| `paperwork` | A report, such as the channel hookup, as rows or CSV.                                      |
| `symbols`   | Searches the fixture symbol library.                                                       |
| `picture`   | Draws the plan as a PNG, whole or zoomed in, so an assistant can see its work.             |
| `create`    | Makes a plan, empty or from a venue's, and can draw it in the same call.                   |
| `edit`      | Applies a list of steps as one change, such as "hang eight of these evenly on LX 1".       |

How it's built, in `src/ai`:

- **One model, one set of rules.** The functions call the editor's own code: `canvas/edit.ts` and `canvas/arrange.ts` to move and copy, `paperwork` for numbering, reports and checks, `symbols` for the library. A step is a few lines that choose what to act on and call them.
- **Steps, not documents.** `edit` takes steps (`steps.ts`) at the level a designer thinks in, each checked with Zod. They're applied in order to a copy of the plan: if one fails, nothing is saved, and the error names the step and says how to put it right. `update` sets any field directly, for what no step does.
- **Safe beside other people.** A plan is saved with the version it was read at. If someone else saved meanwhile, the steps are applied again to the newer plan, since they say what to do and not what the plan should become.
- **The picture is the editor's drawing.** `picture/svg.tsx` renders `PlanDrawing` and `Sheet`, the components the editor and the PDF use, to an SVG string. A handler has no browser, fonts or canvas, so `picture/raster.ts` turns that SVG into pixels itself, and `picture/png.ts` writes the PNG. Text is drawn from letter outlines kept in `picture/glyphs.ts`, taken from the plan's own font (below), so a label is as wide in the picture as in the editor and the PDF.
- **Handlers are one file.** A handler file can't import, so `vite.handlers.config.ts` bundles `src/ai/handlers.ts` into `build/handlers.js`, which `app.json` names as the App's code. `src/ai/manifest.ts` is the source of the functions' names, descriptions and inputs, and a test keeps `app.json` in step with it.

These functions read and save plans through `ctx.files`, and return the picture through the manifest's `image`. Both need a version of AdamRMS that has them.

## Your own symbols

An organisation can add symbols of its own beside the library (`src/ownSymbols`). A member
imports one from an SVG file, or draws one on a plan with the line, rectangle and ellipse tools,
selects it and chooses **Save as symbol**. Each has a name, other names to search by, a real
width, a hanging point and, if wanted, an asset type. They show in the fixture picker under
"Your symbols".

- **Where they're kept.** In the App's own values (`storage.app`), one value for each symbol,
  under `symbol:<id>`. Every member of the organisation shares them, across all its plans. A page
  given only `read` access to those values can place the symbols but not change them.
- **What the limits mean.** AdamRMS holds 64 KB in a value and 1 MB across an App's values. A
  symbol's two paths are at most 20,000 characters each, as a plan's are, so one symbol always
  fits in a value. Most are 1 to 3 KB, so there's room for a few hundred. A very detailed import
  can reach 40 KB, and about 25 of those would fill the space. Custom report layouts share it.
- **A plan keeps its own copy.** Placing a symbol copies its drawing into the plan's fixture
  type, with `symbol.key` set to `own:<id>`. So a plan still opens and prints after the symbol is
  deleted, and for someone who can't read the organisation's values. Choosing an edited symbol
  again in the picker brings its new drawing into the plan.
- **An SVG file is never trusted.** It's read as text by the App's own parser (`svg.ts`), never
  put into the page, so nothing in it runs or loads. Only `path`, `rect`, `circle`, `ellipse`,
  `line`, `polyline` and `polygon` inside `svg` and `g` are read, with their transforms. Scripts,
  styles, pictures, text, links, `use` and anything else are skipped, and the member is told how
  many things were left out. What's kept is rewritten as plain `M`, `L`, `C` and `Z` path data in
  millimetres.
