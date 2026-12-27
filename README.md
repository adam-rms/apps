# AdamRMS Apps

The Apps [AdamRMS](https://adam-rms.com) publishes to its marketplace, such as the Xero App and the stage planner. Organisations add them from the marketplace in AdamRMS and install them like any other App.

They're open source so you can see how a real App is built, and copy from them for your own. Each App's own README says what it does and what it shows.

| App                                  | What it does                                                                  | What it shows                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [Xero](apps/xero)                    | Sends each issued invoice and credit note to Xero                             | Hooks, a panel with a button, signing in to another service, settings  |
| [QuickBooks Online](apps/quickbooks) | Sends each issued invoice and credit note to QuickBooks Online                | The same, with another service's API                                   |
| [FreeAgent](apps/freeagent)          | Sends each issued invoice and credit note to FreeAgent                        | The same, with another service's API                                   |
| [Stage planner](apps/stage-planner)  | Plans a Stairville Tour Stage deck on each project, on the venue's floor plan | A React page: the page bridge, files, storage, stock and project lines |
| [Lighting plan](apps/lighting-plan)  | Draws a lighting plan on each project, saved with its files                   | A page with a saved document: a Zod schema, versions, files            |

## Writing your own App

An App is a manifest, saying what it may do, and one JavaScript module of handlers. It can also have pages: its own browser code, shown as a tab on a record. You write one in AdamRMS under **Settings › Apps**, or send it through the API.

- [Apps, in the user guide](https://adam-rms.com/en/user-guide/apps): what an App can do, and how organisations install and approve one.
- [The API reference](https://adam-rms.com/en/api): every function an App can call, with its input, output and the permission it needs.
- [`@adam-rms/app-bridge`](packages/bridge): what an App page uses to talk to AdamRMS, on npm.

Every App here starts from the same folder:

```
apps/<name>/
  app.json        its key, name, description and manifest
  package.json    its version and dependencies
  src/            its code
  test/           its tests
```

## Working on them

```bash
npm install
npm run typecheck
npm test
npm run build
```

`npm run dev -w apps/stage-planner` serves the stage planner on its own, but it only connects to AdamRMS when it's shown as an App page.

## Publishing

Merging to `main` publishes every App that changed to AdamRMS's marketplace. Pull requests show what merging would publish. Versions are numbered from the commits: see "Versioning and publishing" in [CLAUDE.md](CLAUDE.md). Only AdamRMS's maintainers can publish.

## Problems and ideas

This repository doesn't take issues or pull requests. To report a problem with one of these Apps, or suggest a change, email support@adam-rms.com or open a support ticket from AdamRMS: see [CONTRIBUTING.md](CONTRIBUTING.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). The licence covers the code, not the name: AdamRMS is a product of Bithell Studios Ltd, so a copy of these Apps shouldn't use the AdamRMS name or present itself as published by AdamRMS.

It doesn't cover other services' logos either, such as `apps/freeagent/logo.png` and `apps/quickbooks/logo.png`. Each belongs to its owner and is used here only to show which service an App connects to. AdamRMS isn't endorsed by or affiliated with those services.
