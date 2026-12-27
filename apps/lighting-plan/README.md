# Lighting plan

Draws a lighting plan on each project: the bars, the fixtures on them and the venue's set, to scale. It adds a **Lighting plan** tab to each project, and to each location for its venue's own plan, such as its house rig.

It's being built. So far it has the plan document every part of the editor shares, and a page that lists a record's plans and makes new ones, on a project from one of its venue's. The editor itself comes next.

## What it shows

- **A document that doesn't depend on what draws it** (`src/model`): fixtures and what paperwork needs to know about each, the positions they hang on, fixture types and their symbols, layers, the set, notes, backdrops and page setup. One Zod schema checks a saved plan, fills in what an older plan doesn't have and gives the editor its types.
- **A symbol library drawn from sizes** (`src/symbols`): each fixture's symbol is worked out from its length and width by one small function per family of lantern, so a new fixture is a line of data, not a drawing. Each named fixture carries its maker's published figures and where they came from. Every fixture also has the other names people call it, and `searchLibrary` finds it by any of them, so "mac viper" or "s4 26" comes up with the right light. The library also holds things that aren't lights: staging platforms, legs and handrails at their real size, control desks, speakers, screens, cases, and small items such as radio microphones as pictures of themselves.
- **Files on records** (`src/data.ts`): each plan is a JSON file on the project or location, saved with `ifVersion`, so it never writes over someone else's change. A project's page reads its venue's plans with `files.list({ on: "venue" })`.
- **Linking to stock:** a fixture type can name the asset type it is, and a fixture the one asset it is, by their UUIDs. The plan still opens if either has gone.
- **Read only for viewers:** `context.canWriteFiles` says whether the member may change the project's files.

`src/handlers.js` holds one handler that does nothing, since every App needs code to install. The editor's work all happens in its page.

## The plan document

Lengths are millimetres in the real world. The origin is where the centre line meets the setting line, x runs towards stage left, y runs upstage and z is height above the stage floor. Sizes on the printed page, such as text and line weights, have names ending `PaperMm`. A plan has two layouts of the same positions and fixtures: scaled, and schematic, with the bars spaced out to read clearly. `src/model/schema.ts` describes every field.

A saved plan is `{ format: "adamrms-lighting-plan", version, plan }`. Raise `PLAN_VERSION` when an older version of the App couldn't read what this one writes: it then refuses to open the plan, so it can't save over what it doesn't understand.

## Working on it

```bash
npm run build -w apps/lighting-plan
npm run dev -w apps/lighting-plan
npx vitest run apps/lighting-plan
```

The dev server shows the page on its own, but it only connects to AdamRMS when it's shown as an App page.
