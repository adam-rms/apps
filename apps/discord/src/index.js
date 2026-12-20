/* global adamrms */
/* eslint-disable no-console -- An App logs to its run log with console. */
// Discord: posts changes to a Discord channel, through the channel's webhook. The App watches
// records as a member would, chosen with the button on each record's page, and every few minutes
// posts what it was told. One of AdamRMS's own Apps: published from adam-rms/apps when a change
// is merged, never edited in an organisation.

const NAME = "Discord";
const WRONG_ADDRESS =
  "The webhook address isn't a Discord webhook. Copy it from the channel's settings in Discord, under Integrations, then Webhooks: it starts with https://discord.com/api/webhooks/";

/** The address to post to, or null if it isn't a Discord webhook. */
export function webhookAddress(value) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    return null;
  }
  return url.protocol === "https:" &&
    ["discord.com", "discordapp.com"].includes(url.hostname) &&
    url.port === "" &&
    /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(url.pathname)
    ? // discordapp.com is Discord's old address for the same webhooks.
      "https://discord.com" + url.pathname
    : null;
}

/** Discord reads Markdown in an embed's description: show names as they were typed. */
function escape(text) {
  return String(text).replace(/([\\*_~`|>#[\]()-])/g, "\\$1");
}

/** One embed: a line for each notification, linked, and the organisation underneath. */
async function post(address, lines, ctx) {
  const description = lines
    .map((line) =>
      line.url
        ? "• [" + escape(line.text) + "](" + line.url + ")"
        : "• " + escape(line.text),
    )
    .join("\n");
  await send(address, {
    username: "AdamRMS",
    // A name such as "@everyone" must never ping the channel.
    allowed_mentions: { parse: [] },
    embeds: [
      {
        description: description.slice(0, 4096),
        color: 0xf1275a,
        ...(ctx.organisation?.name && {
          footer: { text: ctx.organisation.name.slice(0, 2048) },
        }),
      },
    ],
  });
}

// --- Which records it posts about ---

/** The record each panel sits on, and what to call it. */
const PANELS = {
  "project.panel": { type: "project", noun: "project" },
  "client.panel": { type: "client", noun: "client" },
  "location.panel": { type: "location", noun: "location" },
  "maintenance-job.panel": {
    type: "maintenance-job",
    noun: "maintenance job",
  },
  "asset.panel": { type: "asset", noun: "asset" },
  "asset-type.panel": { type: "asset-type", noun: "asset type" },
};

/**
 * The panel on a record's page: whether the channel hears about it, with a button to change
 * that. The App watches the record as itself, so it's told what a member watching it would be.
 */
export async function recordPanel(event) {
  const panel = PANELS[event.slot];
  if (!panel) return null;
  const { watching } = await adamrms.watches_watchers({
    recordType: panel.type,
    recordUUID: event.record.uuid,
  });
  if (watching)
    return {
      type: "stack",
      children: [
        {
          type: "text",
          text:
            "Changes to this " +
            panel.noun +
            " are posted to the " +
            NAME +
            " channel.",
        },
        {
          type: "button",
          label: "Stop posting",
          action: "stopPosting",
          variant: "default",
        },
      ],
    };
  return {
    type: "stack",
    children: [
      {
        type: "text",
        text:
          "Post changes to this " +
          panel.noun +
          " to the " +
          NAME +
          " channel, such as a new status.",
      },
      {
        type: "button",
        label: "Post to " + NAME,
        action: "startPosting",
        variant: "default",
      },
    ],
  };
}

export async function startPosting(event) {
  const panel = PANELS[event.slot];
  await adamrms.watches_add({
    recordType: panel.type,
    recordUUID: event.record.uuid,
  });
  return {
    message:
      "Changes to this " + panel.noun + " will be posted to " + NAME + ".",
  };
}

export async function stopPosting(event) {
  const panel = PANELS[event.slot];
  await adamrms.watches_remove({
    recordType: panel.type,
    recordUUID: event.record.uuid,
  });
  return {
    message:
      "Changes to this " + panel.noun + " won't be posted to " + NAME + ".",
  };
}

// --- New projects and maintenance jobs ---

/** The settings that post each new record of a kind, and the kind. */
const NEW_RECORDS = [
  { setting: "watchNewProjects", recordType: "project" },
  { setting: "watchNewMaintenanceJobs", recordType: "maintenance-job" },
];

/**
 * Watches or stops watching every new project and maintenance job, as the settings now say.
 * What it last asked for is kept, so it only calls AdamRMS when a setting changes.
 */
async function followSettings(ctx) {
  for (const { setting, recordType } of NEW_RECORDS) {
    const wanted = ctx.settings[setting] === true;
    const key = "watchingNew:" + recordType;
    if (((await ctx.storage.get(key)) === true) === wanted) continue;
    await (wanted ? adamrms.watches_add_new : adamrms.watches_remove_new)({
      recordType,
    });
    await ctx.storage.put(key, wanted);
  }
}

/** The events that say a project or maintenance job was created. */
const CREATED = ["project.created", "maintenance-job.created"];

/**
 * Watches each project or maintenance job the channel was just told was created, so it hears
 * what happens to it next. One that has since been deleted is skipped.
 */
async function watchCreated(notifications) {
  for (const notification of notifications) {
    if (!CREATED.includes(notification.event) || !notification.record) continue;
    await adamrms
      .watches_add({
        recordType: notification.record.type,
        recordUUID: notification.record.uuid,
      })
      .catch((error) => console.log("Couldn't watch it: " + error.message));
  }
}

// --- Posting ---

/** The most notifications one message holds. The rest wait for the next run. */
const PER_MESSAGE = 20;

/** A notification's page, or null when AdamRMS didn't say where the organisation is. */
function link(ctx, path) {
  const base = ctx.organisation?.url;
  return base && typeof path === "string" ? base + path : null;
}

/**
 * Every few minutes: posts what the App was told since the last run to the channel, oldest
 * first, as one message, then marks it read. If the channel refuses, nothing is marked read, so
 * the next run tries again.
 */
export async function postUpdates(_event, ctx) {
  const address = webhookAddress(ctx.settings.webhookUrl);
  if (!address) throw new Error(WRONG_ADDRESS);
  await followSettings(ctx);
  const { notifications } = await adamrms.notifications_list({
    unreadOnly: true,
    sort: "createdAt",
    direction: "asc",
    limit: PER_MESSAGE,
  });
  if (notifications.length === 0) return { posted: 0 };
  const lines = notifications.map((notification) => ({
    text: notification.title,
    url: link(ctx, notification.path),
  }));
  await post(address, lines, ctx);
  await adamrms.notifications_mark_read({
    uuids: notifications.map((notification) => notification.uuid),
  });
  await watchCreated(notifications);
  console.log("Posted " + lines.length + " to " + NAME);
  return { posted: lines.length };
}

async function send(address, body) {
  const response = await fetch(address, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.headers.get("x-adamrms-egress") === "refused") {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message ?? "AdamRMS refused the request.");
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 200);
    throw new Error(
      NAME +
        " refused the message (" +
        response.status +
        ")" +
        (detail ? ": " + detail : "") +
        (response.status === 404
          ? ". The channel's webhook may have been deleted: make a new one and paste its address into the App's settings."
          : ""),
    );
  }
}
