// Types for adamrms-app.js, the bridge an AdamRMS App page talks to AdamRMS through.

/** What AdamRMS says went wrong. `code` is stable; `message` is for people. */
export interface BridgeError {
  code: string;
  message: string;
  issues?: { path: string; message: string }[];
}

/** An error from AdamRMS, with a `code` to branch on, such as `PERMISSION_DENIED` or `CONFLICT`. */
export class AdamRMSError extends Error {
  constructor(error: BridgeError);
  code: string;
  issues: { path: string; message: string }[];
  /** For `CONFLICT`: the version stored now. */
  current?: number | null;
}

/** The kinds of record a page can be a tab on. */
export type PageRecordType =
  | "asset"
  | "asset-type"
  | "certification"
  | "client"
  | "inspection-result"
  | "invoice"
  | "location"
  | "maintenance-job"
  | "member"
  | "package"
  | "payment"
  | "project"
  | "project-template"
  | "training-module"
  | "vacancy"
  | "wiki-page";

/** What the page may keep, as its manifest asks and the organisation approved. */
export interface PageStorageAccess {
  app: "none" | "read" | "read-write";
  member: "none" | "read-write";
  files: "none" | "read" | "read-write";
  venueFiles: "none" | "read";
}

/** Where the page is, and who is using it. */
export interface PageContext {
  organisation: { uuid: string; name: string; slug: string };
  member: { uuid: string; name: string };
  /** The member's language, such as `en`. */
  locale: string;
  colourScheme: "light" | "dark";
  /** The record the page is a tab on. */
  record: { type: PageRecordType; uuid: string };
  /** The page's own path, as set with `navigate`. */
  path: string;
  /** For each function the page lists, whether this member may call it. */
  canCall: Record<string, boolean>;
  storage: PageStorageAccess;
  /** Whether the member may change the record's files through the page. */
  canWriteFiles: boolean;
  /** Public links. Missing on an AdamRMS from before they existed. */
  publicLinks?: {
    /** Whether the page may make public links and this member may create one. */
    canCreate: boolean;
  };
  /**
   * Set when the page was opened through a public link, by someone who isn't signed in. Then
   * `member.uuid`, `member.name`, `record.uuid`, `organisation.uuid` and `organisation.slug` are
   * empty, `canCall` is empty, and the page can keep or change nothing. `publicLinks.read` gives
   * the file the link shows.
   */
  publicLink?: {
    /** What the member who made the link called it. */
    name: string;
    createdAt: string;
    /** When the link stops working, or null if it works until it's revoked. */
    expiresAt: string | null;
  };
}

/** A value kept through the bridge, with the version to pass back as `ifVersion`. */
export interface StoredValue<T> {
  value: T | null;
  version: number | null;
}

/** The App's own values (`storage.app`) or the member's (`storage.member`). */
export interface Values {
  get<T = unknown>(key: string): Promise<StoredValue<T>>;
  /** Refused with `CONFLICT` if `ifVersion` isn't the version stored now. `null` means "not set". */
  put(
    key: string,
    value: unknown,
    options?: { ifVersion?: number | null },
  ): Promise<{ version: number }>;
  delete(key: string, options?: { ifVersion?: number }): Promise<unknown>;
  list(options?: {
    prefix?: string;
  }): Promise<{ keys: { key: string; version: number }[] }>;
}

/** A file on a record. */
export interface PageFile {
  uuid: string;
  /** Without the extension. */
  name: string;
  originalName: string | null;
  extension: string | null;
  mimeType: string | null;
  sizeBytes: number;
  folderUUID: string | null;
  uploadedByUserUuid: string | null;
  createdAt: string;
  updatedAt: string;
  /** Pass it back as `ifVersion` when replacing the file. */
  version: number;
  /** The installation that added it, or null if a person did. A page can only change its App's own files. */
  appInstallationUUID: string | null;
}

export interface Files {
  /** `mine` lists only the files this App added. `on: "venue"` lists the files on a project's venue instead. */
  list(options?: {
    mine?: boolean;
    on?: "venue";
  }): Promise<{ files: PageFile[] }>;
  get(
    fileUuid: string,
    options?: { on?: "venue" },
  ): Promise<{ file: PageFile; data: ArrayBuffer }>;
  /** Adds a file, or with `fileUuid` replaces one this App added, refused with `CONFLICT` if `ifVersion` is out of date. */
  put(file: {
    name: string;
    contentType: string;
    data: ArrayBuffer;
    fileUuid?: string;
    ifVersion?: number;
  }): Promise<{ file: PageFile }>;
  delete(fileUuid: string, options?: { ifVersion?: number }): Promise<unknown>;
}

/** A public link, as its page sees it. Its address is never given to a page. */
export interface PublicLink {
  uuid: string;
  name: string;
  /** `EXPIRED` links no longer open, and stay listed until they're revoked. */
  state: "ACTIVE" | "EXPIRED" | "REVOKED";
  /** The file the link shows. */
  fileUUID: string;
  /** The member who made it. */
  createdByUUID: string;
  createdAt: string;
  expiresAt: string | null;
  /** When someone last opened it, to the hour. */
  lastOpenedAt: string | null;
}

/**
 * Public links: an address anyone can open, without signing in, to see one file the App added
 * to the page's record, shown by this page. The page's manifest sets `publicLinks: true`.
 */
export interface PublicLinks {
  /** This page's links on the record that haven't been revoked: the member's own, or everyone's if they may see those. */
  list(): Promise<{ links: PublicLink[] }>;
  /**
   * Asks to make a link to a file this App added to the record. AdamRMS asks the member first,
   * naming the file, and then shows them the link's address. Resolves with the link, or `null`
   * if the member chose not to. The link shows the file as it is whenever it's opened, so
   * replacing the file changes what the link shows.
   */
  create(link: {
    fileUuid: string;
    /** What to call the link, such as who it's for. */
    name: string;
    /** An ISO 8601 time in the future, or null for a link that works until it's revoked. */
    expiresAt: string | null;
  }): Promise<PublicLink | null>;
  /** Stops a link working at once. The member can revoke their own, or anyone's if they're allowed to. */
  revoke(uuid: string): Promise<{ link: PublicLink }>;
  /** Only when the page was opened through a public link (`context.publicLink`): the file it shows. */
  read(): Promise<{ data: ArrayBuffer }>;
}

/** A connected page. */
export interface AdamRMSPage {
  context: PageContext;
  functions: {
    /** Calls an organisation function the page lists, such as `projects.get`, as the member. */
    call<T = unknown>(key: string, input?: unknown): Promise<T>;
  };
  storage: { app: Values; member: Values };
  files: Files;
  publicLinks: PublicLinks;
  thumbnails: {
    /** A thumbnail, such as an asset type's `thumbnailUUID`. Show it with `URL.createObjectURL`. */
    get(uuid: string): Promise<Blob>;
  };
  ui: {
    /** Opens an address on a host the App lists in `linkHosts`, after AdamRMS shows it. */
    openLink(url: string): Promise<unknown>;
    /** While true, AdamRMS asks before the browser tab closes or reloads. */
    unsaved(unsaved: boolean): Promise<unknown>;
    /**
     * Asks the member to scan a barcode or QR code with AdamRMS's own scanner, which says which
     * App asked. `value` is the text of what was scanned, such as an asset's tag. Resolves with
     * `null` if the member closed the scanner without scanning. Starting another scan ends the
     * one before it with `null`.
     */
    scan(): Promise<{ value: string } | null>;
  };
  /** Sets the page's own path in AdamRMS's address, so Back and Forward work. */
  navigate(path: string, options?: { replace?: boolean }): Promise<unknown>;
  /** Called with the new path when the member goes Back or Forward. Returns a function that stops it. */
  onPath(listener: (path: string) => void): () => void;
}

/** Waits for AdamRMS to hand the page its bridge, then reads the page's context. */
export function connect(): Promise<AdamRMSPage>;
