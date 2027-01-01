# CLAUDE.md

This repository holds AdamRMS's own Apps: the ones AdamRMS publishes to its marketplace, such as Xero and the stage planner. Organisations add them from the marketplace and install them like any other App. It's public, so other developers can read it as a guide to writing their own. It doesn't take issues or pull requests from outside: people report problems and ideas in a support ticket to AdamRMS, and its maintainers make the changes here.

AdamRMS runs the Apps. It stores each version, runs its handlers in a sandbox, shows its panels and pages, and checks every call against what the organisation approved. AdamRMS itself is a separate, private codebase. Everything an App needs to know about it is public:

- **The user guide's Apps article**, https://adam-rms.com/en/user-guide/apps: what Apps can do, and what users see when they install one.
- **The API reference**, https://adam-rms.com/en/api, and its OpenAPI file, https://adam-rms.com/openapi.json: every organisation function an App can call, with its input, output and the permission it needs. The manifest's own schema is in it too.

## This repository is public

Everything here is public: code, comments, commit messages, pull request descriptions and comments, and CI logs. AdamRMS's own code is private, and stays that way. So, in anything you write here:

- **Describe AdamRMS only as its public pages do**, the user guide and the API reference above, and the bridge's own comments.
- **Never name or describe its private code:** the name of its repository, its file and folder names, functions that aren't in the API reference, its database, its settings and environment variables, its hosting and infrastructure, preview or staging addresses, and anything not yet released.
- **Never mention its customers or their data,** such as organisations or people.
- **Never mention support tickets** or what's in them: they come from customers.
- **When a change needs AdamRMS to change first,** say only that, and what the App needs ("needs a bridge method that returns the project's dates"), not how AdamRMS would do it. Link to an AdamRMS pull request only by saying one exists, never by its address.
- **Check before you push.** Read your diff, your commit message and your pull request text for any of the above. A commit can't be taken back once it's public.

## Workflow

1. **Run `npm install`** before starting work.
2. **After making changes**, run `npm run typecheck`, `npm test` and `npm run build`. CI runs the same, then `npm run format:check`, so run `npm run format` too.
3. **Every pull request from this repository shows what merging it would publish.** CI's "Check what merging would publish" step asks AdamRMS, and its summary lists each App: `UPDATE` or `NEW` will publish, `UP_TO_DATE` won't, and `INVALID` says what AdamRMS would refuse. Read it before marking a PR ready.
4. **Mark your PR ready for review once you're happy with it.** Open it as a draft, then mark it ready when the checks pass and nothing is left to do.
5. **Write any user-facing text in AdamRMS's tone of voice** (below), and run the `humanizer` skill over it if it's available.

### Production has real data

Merging to `main` publishes to production, and AdamRMS's own Apps update themselves. Every organisation that installed an App moves to the new version as soon as it's published, with nobody there approving it. What's published can't be taken back.

- **Never break what installed versions rely on.** An App's `key` never changes: it's how organisations' copies find their updates. Keys an App stores (`ctx.storage`, page storage) and files it writes keep their meaning, or the App reads both the old and the new.
- **A new version brings what it asks for with it.** A permission, function, host or hook you add reaches every organisation that installed the App, with no approval from them. Their audit log records what changed. Ask only for what the App uses.
- **A new required setting holds an organisation back.** An installation that hasn't filled it in stays on its version until an administrator upgrades it. Give a new setting a sensible meaning when it's empty, and don't make it required.
- **Never put credentials in an App.** Accounting Apps sign in through their `connection`, and AdamRMS fills `{{connection.token}}` into their requests. Anything else secret is a setting or secret an administrator sets on the installation.

### Keeping it safe in public

- **Never add `pull_request_target`, or anything else that runs code from outside this repository with its secrets.** The publish token can put code into every organisation that uses these Apps.
- **Only maintainers push here.** Outside pull requests are turned off. If they're ever turned on, remember GitHub gives a fork's pull request no secrets, so its dry run is skipped.
- **Review every change as if it will run in customers' organisations,** because once merged it does. Look hardest at new `egress` hosts, permissions and anything that sends data out.

### General rules

**Think before coding.** State your assumptions. If something is unclear, or there's a simpler way, say so.

**Simplicity first.** The minimum code that does what was asked. No speculative features, abstractions or configurability.

**Surgical changes.** Touch only what you must, match the existing style, and clean up only what your change left behind.

**Goal-driven.** Turn the task into something you can check, such as a test that fails before the fix and passes after it.

## Layout

```
apps/<name>/          One App. Its folder name is usually its key.
  README.md           What it does, and what it shows about writing an App.
  app.json            Its key, name, description, manifest, its code file and, if it has them,
                      its logo file and the folder of built page files.
  screenshots/        Images its manifest's `screenshots` name, for its marketplace page. Take them in a
                      demo organisation, never a real one.
  package.json        Its version (major.minor only: see Versioning) and its own dependencies.
  src/                Its code. The handler file is one ES module with no imports.
  test/               Its tests, run by the root Vitest.
packages/bridge/      @adam-rms/app-bridge, the bridge App pages talk to AdamRMS through. Published to npm.
test/                 Fixtures shared by the Apps' tests.
scripts/release.mjs   Publishes the Apps to AdamRMS.
```

npm workspaces: `apps/*` and `packages/*` share one root `package-lock.json`. Add a dependency to the App that uses it: `npm install <package> -w apps/<name>`.

## What an App is

An App is a manifest and one ES module of handlers, and optionally pages. AdamRMS checks all of it when a version is published, as it would for an App an organisation wrote.

- **Handlers** (`app.json`'s `code` file) are exported functions AdamRMS runs as `handler(event, ctx)`: for hooks, panels, panel actions, webhooks and schedules. They run in a sandbox with no imports. They call AdamRMS as `adamrms.<function_name>(input)`, such as `adamrms.invoices_get({ uuid })` for `invoices.get`, call the web with `fetch` (only to the manifest's `egress` hosts), and keep data with `ctx.storage`.
- **Panels** are trees of components (text, tables, buttons, forms) a handler returns. AdamRMS draws them. An App never sends HTML.
- **Pages** (`manifest.pages`) are the App's own browser code, shown as a tab on a record in a sandboxed frame with no network, cookies or storage. They reach AdamRMS only through `@adam-rms/app-bridge`, and everything they do acts for the member using them, limited to what the App was approved for. Build them into `dist/` as static files: everything must be in the bundle, since a page can't fetch anything.
- **The manifest** lists what the App may do: permissions, functions, hosts, hooks, panels, pages and settings. Ask for the least that works.

### The bridge

`packages/bridge` is `@adam-rms/app-bridge`, the bridge every App page uses, AdamRMS's own and everyone else's. This is its only source: it's published to npm from here, and AdamRMS takes it from npm too, so it can serve a copy at https://adam-rms.com/app-pages/adamrms-app.js.

- **It only ever gains.** Add methods, and fields to what they take and return. Never rename or remove a method, change what one returns, or make an optional argument required. Every installed App keeps the copy it was built with, so each one must keep working against every later AdamRMS. A breaking change needs a new method name.
- **A new method needs AdamRMS first.** AdamRMS has to answer it before a page can use it. So it's made in AdamRMS, by its maintainers, and released there before the method is added here. Until then a page calling it gets an error.
- **Keep the types in step.** `adamrms-app.d.ts` describes every method: change it in the same commit as `adamrms-app.js`, and say what each new field means.
- **Publishing:** raise the version in `packages/bridge/package.json` (the minor for a new method, the patch for a fix) and merge. `.github/workflows/bridge.yml` publishes any version npm doesn't have yet, with npm's trusted publishing, so no token is involved. The Apps here use it from the workspace, so they get a change straight away.

## Versioning and publishing

CI publishes on every push to `main` (`.github/workflows/ci.yml`, `npm run release`).

- **A version is `major.minor.patch`.** The major and minor are the App's `package.json` version. The patch is the number of commits in this repository, so each commit gets a higher version without anyone typing one. Raise the minor for a new feature, and the major when an upgrade changes how the App behaves for organisations.
- **A published version never changes.** AdamRMS refuses a version number it already has with different content, and nothing deletes one. So a fix is always a new commit, which gets a new version. `main` can't be force-pushed, so the commit count only goes up. The publish job only runs for the newest commit on `main`, so re-running an old run can't publish an older App over a newer one.
- **Only changed Apps are published.** AdamRMS compares each App with its newest published version (name, description, manifest, code and page files) and skips it if nothing changed. So version numbers jump: 1.0.37 can follow 1.0.12.
- **A dependency update republishes Apps with pages,** because their built files change. That's expected.
- **The publish token** is the `ADAMRMS_PUBLISH_TOKEN` repository secret. `ADAMRMS_URL` (a repository variable) points publishing somewhere other than production.

## Making a change that needs AdamRMS

Some changes need AdamRMS to change first, such as a new bridge method, a new panel slot or a new function. Those are made in AdamRMS by its maintainers. Wait until the change is in production, and in the API reference, before merging an App that uses it. Otherwise the publish fails, or the App asks for something AdamRMS doesn't have yet.

## Tests

- `npm test` runs every `apps/*/test/**/*.test.ts` with Vitest, in Node.
- Handlers are tested by calling them directly with a stand-in `ctx` and a stubbed `fetch`: see `test/accounting.ts`. Test what the App sends and what it returns, including when the other service or AdamRMS refuses.
- The stage planner only has tests for fitting a plan to the screen. `npm run build` type-checks and builds it.

## Tone of Voice

Everything an App shows is part of AdamRMS, so it's written the way AdamRMS's own pages are:

- Plain and specific: say what happens, to what. Short sentences, no em dashes.
- British English: organisation, licence, colour, catalogue.
- Sentence case everywhere, including buttons and headings. App, AdamRMS and service names keep their capitals.
- Direct and calm: no "please", "sorry", "successfully" or exclamation marks. Errors say what went wrong and what to do next.
- Examples start with "such as" or "for example", never "e.g.".
- Use AdamRMS's words for things: organisation (not company), member, asset, asset type, project, client, location, hire.
- Buttons start with a verb, and the button that confirms a dialog repeats it ("Delete plan"), never "Yes" or "OK".
