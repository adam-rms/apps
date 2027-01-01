// Publishes every App in apps/ to AdamRMS's marketplace, through AdamRMS's App library endpoint,
// POST /api/v1/library/publish.
//
//   npm run release                # publish what changed
//   npm run release -- --dry-run   # only say what would happen
//   npm run release -- --app xero  # one App
//
// Needs ADAMRMS_PUBLISH_TOKEN. ADAMRMS_URL defaults to production, https://adam-rms.com.
// Run `npm run build` first: Apps with pages send their built files. An App's `logo` file
// (app.json) is sent as its manifest's `logo`, a `data:` URL. The manifest's `screenshots` name files
// in the App's folder, which are sent with its page files.
//
// Versions come from the commit: the major and minor from the App's package.json, and the patch is
// the number of commits in this repository. AdamRMS skips a version whose content is the same as
// the App's newest, so an App is only published when it changed, and its patch may jump.
//
// A published version never changes. AdamRMS refuses a version it already has with other content
// (CHANGED), and this fails on that, and on any answer it doesn't know to be fine.
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { extname, join, relative } from "node:path";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    app: { type: "string" },
  },
});
const dryRun = args["dry-run"];
const url = (process.env.ADAMRMS_URL || "https://adam-rms.com").replace(
  /\/$/,
  "",
);
const token = process.env.ADAMRMS_PUBLISH_TOKEN;

const git = (...gitArgs) =>
  execFileSync("git", gitArgs, { encoding: "utf8" }).trim();
const commit = git("rev-parse", "HEAD");
const commitCount = git("rev-list", "--count", "HEAD");

/** Every file under a folder, as the App's page files: paths relative to it, bytes as base64. */
function pageFiles(dir) {
  const files = [];
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) walk(path);
      else
        files.push({
          path: relative(dir, path).split("\\").join("/"),
          contentBase64: readFileSync(path).toString("base64"),
        });
    }
  };
  walk(dir);
  return files;
}

const LOGO_TYPES = {
  ".png": "png",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".webp": "webp",
};

/** An App's logo file as the manifest's `logo`: a base64 `data:` URL, at most 32 KB. */
function logoUrl(path) {
  const type = LOGO_TYPES[extname(path).toLowerCase()];
  if (!type) throw new Error(`${path} isn't a PNG, JPEG or WebP image.`);
  const bytes = readFileSync(path);
  if (bytes.length > 32 * 1024)
    throw new Error(`${path} is over 32 KB, the most a logo can be.`);
  return `data:image/${type};base64,${bytes.toString("base64")}`;
}

/** What's sent for one App. */
function payload(appDir) {
  const meta = JSON.parse(readFileSync(join(appDir, "app.json"), "utf8"));
  const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
  const [major, minor] = pkg.version.split(".");
  const code = join(appDir, meta.code);
  if (!existsSync(code))
    throw new Error(
      `${meta.key} has its code in ${code}, which doesn't exist. Run npm run build first.`,
    );
  const body = {
    key: meta.key,
    version: `${major}.${minor}.${commitCount}`,
    name: meta.name,
    description: meta.description,
    manifest: meta.logo
      ? { ...meta.manifest, logo: logoUrl(join(appDir, meta.logo)) }
      : meta.manifest,
    code: readFileSync(code, "utf8"),
    sourceCommit: commit,
  };
  if (meta.pages) {
    const dir = join(appDir, meta.pages);
    if (!existsSync(dir))
      throw new Error(
        `${meta.key} has pages in ${dir}, which doesn't exist. Run npm run build first.`,
      );
    body.pages = pageFiles(dir);
  }
  for (const { file } of meta.manifest.screenshots ?? [])
    (body.pages ??= []).push({
      path: file,
      contentBase64: readFileSync(join(appDir, file)).toString("base64"),
    });
  return body;
}

const apps = readdirSync("apps")
  .map((name) => join("apps", name))
  .filter((dir) => existsSync(join(dir, "app.json")))
  .map((dir) => ({
    dir,
    key: JSON.parse(readFileSync(join(dir, "app.json"), "utf8")).key,
  }))
  .filter((app) => !args.app || app.key === args.app);
if (!apps.length)
  throw new Error(
    args.app ? `No App has the key ${args.app}.` : "No Apps found.",
  );

if (!token) {
  // Dependabot's pull requests don't get the repository's secrets.
  if (dryRun) {
    console.log(
      "::warning::ADAMRMS_PUBLISH_TOKEN isn't set, so nothing was checked against AdamRMS.",
    );
    process.exit(0);
  }
  throw new Error("Set ADAMRMS_PUBLISH_TOKEN to publish.");
}

// The answers that mean the App is published as it is here, or would be. Anything else fails.
const FINE = ["NEW", "UPDATE", "UP_TO_DATE", "PUBLISHED"];

const rows = [];
let failed = false;
for (const app of apps) {
  const body = payload(app.dir);
  const response = await fetch(
    `${url}/api/v1/library/publish${dryRun ? "?dryRun=true" : ""}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  const result = await response.json().catch(() => ({}));
  const state =
    result.data?.state ?? result.error?.code ?? `HTTP ${response.status}`;
  const detail = result.data?.problem ?? result.error?.message ?? "";
  const bad = !response.ok || !FINE.includes(state);
  if (bad) failed = true;
  rows.push({
    key: body.key,
    version: body.version,
    state,
    detail,
    published: result.data?.published ?? "",
  });
  console.log(
    `${bad ? "✗" : "✓"} ${body.key} ${body.version}: ${state}${detail ? ` (${detail})` : ""}`,
  );
}

// What would happen, or what did, at the top of the workflow run.
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    `### ${dryRun ? "What merging would publish" : "Published"} to ${url}`,
    "",
    "| App | Version | Result | Detail |",
    "| --- | --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| \`${row.key}\` | ${row.version} | ${row.state} | ${row.detail.replaceAll("|", "\\|")} |`,
    ),
    "",
  ];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

if (failed) process.exit(1);
