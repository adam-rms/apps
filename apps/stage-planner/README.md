# Stage planner

Plans a Stairville Tour Stage deck on each project, from the platforms, legs and handrails in the organisation's stock. It draws the stage to scale on the venue's floor plan, checks for open edges that need handrails, prints a build sheet for the crew, and adds the parts to the project.

It adds a **Stage plan** tab to each project and a **Floor plan** tab to each location.

## What it shows

- **App pages** (`manifest.pages`): a React and Mantine app, built with Vite into `dist/`, shown in a sandboxed frame. It runs in the browser, and has no network: everything goes through the page bridge (`@adam-rms/app-bridge`).
- **What to do first** (`manifest.gettingStarted`): text and buttons AdamRMS shows at the top of the App's page once it's installed. Each button names one of the App's pages and asks which record to open it on.
- **Files on records:** each plan is a JSON file on the project, saved with `ifVersion`, so it never writes over someone else's change. A floor plan is an image and a JSON file on the location. A project's page reads its venue's files with `files.list({ on: "venue" })` (`src/data.ts`).
- **The App's own data and each member's:** which asset types are Tour Stage parts is shared by the organisation (`storage.app`). Grid size and "Plan beyond our stock" are each member's own (`storage.member`).
- **Calling functions as the member:** `asset-types.list`, `availability.check` for what's free during the project, and `project-lines.add` to put the parts on the project.
- **Thumbnails** of asset types, through `thumbnails.get`, since a page can't load images from AdamRMS itself.
- **Read only for viewers:** `context.canWriteFiles` says whether the member may change the record's files.

`src/handlers.js` holds one handler that does nothing, since every App needs code to install. The planner's work all happens in its pages.

## Working on it

```bash
npm run build -w apps/stage-planner
npm run dev -w apps/stage-planner
```

The dev server shows the page on its own, but it only connects to AdamRMS when it's shown as an App page.
