// AdamRMS App page bridge, version 1. Copy this file into your App's page files and load it as a
// module: `<script type="module" src="adamrms-app.js"></script>`, or import it from your own
// module. Apps can't load anything from AdamRMS or the web, so it has to be in the bundle.
//
// Your page runs in a sandbox with no network, cookies or storage. Everything it does in AdamRMS
// goes through this bridge, and acts for the member using the page, limited to what your App was
// approved for.
//
// A page is one document: following a link to another file in your bundle reloads the page from
// its entry, so route inside it (with `navigate`) instead. It also can't see when the member moves
// to another tab of the project, so save as you go.
//
//   import { connect } from "./adamrms-app.js";
//   const adamrms = await connect();
//   const { record } = adamrms.context;
//   const project = await adamrms.functions.call("projects.get", { uuid: record.uuid });

/**
 * @typedef {{ code: string, message: string, issues?: { path: string, message: string }[] }} BridgeError
 */

/** An error from AdamRMS, with a `code` to branch on, such as `PERMISSION_DENIED` or `CONFLICT`. */
export class AdamRMSError extends Error {
  /** @param {BridgeError} error */
  constructor(error) {
    super(error.message);
    this.name = "AdamRMSError";
    this.code = error.code;
    this.issues = error.issues ?? [];
    /** For `CONFLICT`: the version stored now. */
    this.current = error.current;
  }
}

/**
 * Waits for AdamRMS to hand the page its bridge, then reads the page's context.
 * @returns {Promise<AdamRMSPage>}
 */
export function connect() {
  return new Promise((resolve) => {
    const onMessage = async (event) => {
      if (event.data?.type !== "adamrms:connect" || !event.ports[0]) return;
      removeEventListener("message", onMessage);
      const page = new AdamRMSPage(event.ports[0]);
      await page.ready;
      resolve(page);
    };
    addEventListener("message", onMessage);
    // Ask for the bridge too, in case AdamRMS offered it before this script ran.
    parent.postMessage({ type: "adamrms:hello" }, "*");
  });
}

class AdamRMSPage {
  /** @param {MessagePort} port */
  constructor(port) {
    this.port = port;
    this.next = 1;
    this.pending = new Map();
    this.pathListeners = new Set();
    port.onmessage = (event) => this.receive(event.data);
    /**
     * The page's context: organisation, member, locale, colour scheme, record, path, `canCall`
     * (which listed functions the member may call), `storage` and `canWriteFiles` (whether they
     * may change the record's files here). `publicLinks.canCreate` says whether they may make a
     * public link here, and `publicLink` is set when the page was opened through one.
     */
    this.context = null;
    this.ready = this.request("context.get").then((context) => {
      this.context = context;
    });

    this.functions = {
      /** Calls an organisation function your page lists, such as `projects.get`. */
      call: (key, input = {}) =>
        this.request("functions.call", { function: key, input }),
    };
    const values = (scope) => ({
      get: (key) => this.request(`storage.${scope}.get`, { key }),
      put: (key, value, options = {}) =>
        this.request(`storage.${scope}.put`, { key, value, ...options }),
      delete: (key, options = {}) =>
        this.request(`storage.${scope}.delete`, { key, ...options }),
      list: (options = {}) => this.request(`storage.${scope}.list`, options),
    });
    /**
     * `app`: the installation's own values, shared across the organisation. `member`: values for
     * the member using the page alone. Reads return `{ value, version }`; pass `ifVersion` to a
     * write to refuse it with `CONFLICT` if someone else changed the value first.
     */
    this.storage = { app: values("app"), member: values("member") };
    /**
     * The files on the page's record. `get` returns `{ file, data: ArrayBuffer }`; `put` takes
     * `{ name, contentType, data, fileUuid?, ifVersion? }`, and with a `fileUuid` replaces that
     * file's contents. On a project, `list({ on: "venue" })` and `get(fileUuid, { on: "venue" })`
     * read the files on the project's venue instead, if the page's `storage.venueFiles` allows.
     */
    this.files = {
      list: (options = {}) => this.request("files.list", options),
      get: (fileUuid, options = {}) =>
        this.request("files.get", { fileUuid, ...options }),
      put: (file) =>
        this.request(
          "files.put",
          file,
          file.data instanceof ArrayBuffer ? [file.data] : [],
        ),
      delete: (fileUuid, options = {}) =>
        this.request("files.delete", { fileUuid, ...options }),
    };
    /**
     * Thumbnails, such as an asset type's (`thumbnailUUID` from `asset-types.get`), as a Blob.
     * Show one with `URL.createObjectURL`.
     */
    this.thumbnails = {
      get: (uuid) =>
        this.request("thumbnails.get", { uuid }).then(
          ({ type, data }) => new Blob([data], { type }),
        ),
    };
    /**
     * Public links: an address anyone can open, without signing in, to see one file your App
     * added to the page's record, shown by this page. The page's manifest sets `publicLinks`.
     * `create` only asks: AdamRMS shows the member what a public link means and, if they agree,
     * the link's address. A page is never given the address. Opened through a link, the page's
     * context has `publicLink`, `read` gives the file, and nothing else is available.
     */
    this.publicLinks = {
      list: () => this.request("publicLinks.list"),
      create: (link) => this.request("publicLinks.create", link),
      revoke: (uuid) => this.request("publicLinks.revoke", { uuid }),
      read: () => this.request("publicLinks.read"),
    };
    this.ui = {
      /** Opens an address on a host your App lists in `linkHosts`, after AdamRMS shows it. */
      openLink: (url) => this.request("ui.openLink", { url }),
      /**
       * Tells AdamRMS there's unsaved work, so it asks before the browser tab closes or reloads.
       * Moving to another tab of the project closes the page without asking, so save as you go.
       */
      unsaved: (unsaved) => this.request("ui.unsaved", { unsaved }),
      /**
       * Asks the member to scan a barcode or QR code. AdamRMS opens its own scanner, which says
       * which App asked. Gives `{ value }`, or `null` if the member closed it without scanning.
       * A page can't use the camera itself.
       */
      scan: () => this.request("ui.scan"),
    };
  }

  /** Sets the page's own path in AdamRMS's address, so Back and Forward work. */
  navigate(path, options = {}) {
    return this.request("navigate", {
      path,
      replace: options.replace === true,
    });
  }

  /** Called with the new path when the member goes Back or Forward. */
  onPath(listener) {
    this.pathListeners.add(listener);
    return () => this.pathListeners.delete(listener);
  }

  request(method, params = {}, transfer = []) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.port.postMessage({ id, method, params }, transfer);
    });
  }

  receive(message) {
    if (message?.type === "path") {
      for (const listener of this.pathListeners) listener(message.path);
      return;
    }
    const pending = this.pending.get(message?.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.error) pending.reject(new AdamRMSError(message.error));
    else pending.resolve(message.result);
  }
}
