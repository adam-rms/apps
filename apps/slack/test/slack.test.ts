import { describe, expect, it } from "vitest";
import { chatContext, chatNetwork } from "../../../test/chat";
import * as slack from "../src/index.js";

const ADDRESS = "https://hooks.slack.com/services/T0001/B0001/abcDEF123";
const settings = { webhookUrl: ADDRESS };

describe("Slack", () => {
  it("posts what it was told as one linked message, then marks it read", async () => {
    const { calls, posted } = chatNetwork({ status: 200 });
    expect(await slack.postUpdates({}, chatContext(settings))).toEqual({
      posted: 2,
    });
    expect(calls[0]).toEqual({
      name: "notifications_list",
      input: {
        unreadOnly: true,
        sort: "createdAt",
        direction: "asc",
        limit: 20,
      },
    });
    expect(posted).toEqual([
      {
        url: ADDRESS,
        body: {
          text: "Jane Smith moved Summer festival to Confirmed.\nSam Patel marked Lamp out on MAC Aura #3 as Repaired.",
          blocks: [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: "• <https://adam-rms.com/org/riverside/projects/12|Jane Smith moved Summer festival to Confirmed.>\n• <https://adam-rms.com/org/riverside/maintenance/7|Sam Patel marked Lamp out on MAC Aura #3 as Repaired.>",
              },
            },
            {
              type: "context",
              elements: [{ type: "plain_text", text: "Riverside Hire" }],
            },
          ],
          unfurl_links: false,
          unfurl_media: false,
        },
      },
    ]);
    expect(calls.at(-1)).toEqual({
      name: "notifications_mark_read",
      input: { uuids: ["n-1", "n-2"] },
    });
  });

  it("escapes names, so they can't add links or mentions", async () => {
    const { posted } = chatNetwork({
      status: 200,
      notifications: [
        {
          uuid: "n-9",
          title: "<!channel> & Co was created.",
          path: "/clients/c",
        },
      ],
    });
    await slack.postUpdates({}, chatContext(settings));
    expect(JSON.stringify(posted[0].body)).toContain(
      "&lt;!channel&gt; &amp; Co was created.",
    );
  });

  it("posts nothing, and marks nothing read, when there's nothing new", async () => {
    const { calls, posted } = chatNetwork({ notifications: [] });
    expect(await slack.postUpdates({}, chatContext(settings))).toEqual({
      posted: 0,
    });
    expect(posted).toHaveLength(0);
    expect(calls.map((call) => call.name)).toEqual(["notifications_list"]);
  });

  it("keeps notifications unread when Slack refuses, so the next run tries again", async () => {
    const { calls } = chatNetwork({ status: 404 });
    await expect(slack.postUpdates({}, chatContext(settings))).rejects.toThrow(
      "make a new one",
    );
    expect(calls.map((call) => call.name)).not.toContain(
      "notifications_mark_read",
    );
  });

  it("refuses an address that isn't a Slack incoming webhook", async () => {
    const { posted } = chatNetwork();
    expect(slack.webhookAddress("https://hooks.slack.com/triggers/T/1/x")).toBe(
      null,
    );
    await expect(
      slack.postUpdates(
        {},
        chatContext({ webhookUrl: "https://example.com/hook" }),
      ),
    ).rejects.toThrow("isn't a Slack incoming webhook");
    expect(posted).toHaveLength(0);
  });

  it("watches a record from its page's panel, and stops", async () => {
    const { calls } = chatNetwork({ watching: false });
    const event = { slot: "client.panel", record: { uuid: "c-1" } };
    const panel = await slack.recordPanel(event);
    expect(JSON.stringify(panel)).toContain("Post to Slack");
    expect(await slack.startPosting(event)).toEqual({
      message: "Changes to this client will be posted to Slack.",
    });
    await slack.stopPosting(event);
    expect(calls.slice(1)).toEqual([
      {
        name: "watches_add",
        input: { recordType: "client", recordUUID: "c-1" },
      },
      {
        name: "watches_remove",
        input: { recordType: "client", recordUUID: "c-1" },
      },
    ]);
  });

  it("watches new projects while the setting is on, and each one it's told of", async () => {
    const stored = new Map<string, unknown>();
    const created = {
      uuid: "n-3",
      title: "Jane Smith created the project Winter ball",
      path: "/projects/13",
      type: "NEW-PROJECT",
      event: "project.created",
      actorUUID: "u-1",
      record: { type: "project", uuid: "p-2" },
      read: false,
      createdAt: "2026-12-20T10:02:00.000Z",
    };
    const { calls } = chatNetwork({ notifications: [created] });
    const on = chatContext({ ...settings, watchNewProjects: true }, stored);
    await slack.postUpdates({}, on);
    // The setting is only sent to AdamRMS when it changes.
    await slack.postUpdates({}, on);
    await slack.postUpdates({}, chatContext(settings, stored));
    const watching = calls.filter((call) => call.name.startsWith("watches_"));
    expect(watching).toEqual([
      { name: "watches_add_new", input: { recordType: "project" } },
      {
        name: "watches_add",
        input: { recordType: "project", recordUUID: "p-2" },
      },
      {
        name: "watches_add",
        input: { recordType: "project", recordUUID: "p-2" },
      },
      { name: "watches_remove_new", input: { recordType: "project" } },
      {
        name: "watches_add",
        input: { recordType: "project", recordUUID: "p-2" },
      },
    ]);
  });
});
