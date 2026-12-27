# @adam-rms/app-bridge

Lets an [AdamRMS](https://adam-rms.com) App page talk to AdamRMS.

An App page is your App's own browser code, shown as a tab on a record, such as a project. It runs in a sandbox with no network, cookies or storage, so everything it does in AdamRMS goes through this bridge. Everything acts for the member using the page, limited to what your App was approved for.

```bash
npm install @adam-rms/app-bridge
```

```js
import { connect, AdamRMSError } from "@adam-rms/app-bridge";

const adamrms = await connect();
const { record, canCall } = adamrms.context;

// Organisation functions your page lists in its manifest, as the member.
const project = await adamrms.functions.call("projects.get", {
  uuid: record.uuid,
});

// The App's own data, shared across the organisation, with versions so two people
// can't write over each other.
const { value, version } = await adamrms.storage.app.get("ticks");
try {
  await adamrms.storage.app.put("ticks", [...(value ?? []), "line-1"], {
    ifVersion: version,
  });
} catch (error) {
  if (error instanceof AdamRMSError && error.code === "CONFLICT") {
    // Someone else changed it first: read it again.
  }
}
```

It also has `storage.member` (values for the member alone), `files` (the record's files), `publicLinks` (a read-only address for one of the App's files, for people outside the organisation), `thumbnails`, `ui.openLink`, `ui.unsaved`, `ui.scan`, `navigate` and `onPath`. Each is typed and described in `adamrms-app.d.ts`.

Bundle it into your page's files: a page can't load anything from AdamRMS or the web. If you don't use npm, download `adamrms-app.js` from https://adam-rms.com/app-pages/adamrms-app.js and load it as a module.

## Writing an App

- [Apps, in the user guide](https://adam-rms.com/en/user-guide/apps): what an App can do, and how organisations install one.
- [The API reference](https://adam-rms.com/en/api): every function an App can call.
- [AdamRMS's own Apps](https://github.com/adam-rms/apps): working Apps to copy from. The stage planner is a full App page.

## Versions

AdamRMS only ever adds to the bridge, so a page built with an older version keeps working. A newer version adds methods; use them once AdamRMS supports them.

MIT licence.
