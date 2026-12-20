import { describe, expect, it } from "vitest";
import { chatContext, chatNetwork } from "../../../test/chat";
import * as discord from "../src/index.js";

const ADDRESS = "https://discord.com/api/webhooks/123456789/abc-DEF_123";

describe("Discord", () => {
  it("posts what it was told as one embed that pings no one", async () => {
    const { calls, posted } = chatNetwork();
    await discord.postUpdates({}, chatContext({ webhookUrl: ADDRESS }));
    expect(posted).toEqual([
      {
        url: ADDRESS,
        body: {
          username: "AdamRMS",
          allowed_mentions: { parse: [] },
          embeds: [
            {
              description:
                "• [Jane Smith moved Summer festival to Confirmed.](https://adam-rms.com/org/riverside/projects/12)\n• [Sam Patel marked Lamp out on MAC Aura \\#3 as Repaired.](https://adam-rms.com/org/riverside/maintenance/7)",
              color: 0xf1275a,
              footer: { text: "Riverside Hire" },
            },
          ],
        },
      },
    ]);
    expect(calls.at(-1)?.name).toBe("notifications_mark_read");
  });

  it("shows a stop button on a record it already posts about", async () => {
    chatNetwork({ watching: true });
    const panel = await discord.recordPanel({
      slot: "maintenance-job.panel",
      record: { uuid: "m-7" },
    });
    expect(JSON.stringify(panel)).toContain(
      "Changes to this maintenance job are posted to the Discord channel.",
    );
    expect(JSON.stringify(panel)).toContain("Stop posting");
  });

  it("accepts Discord's old address, and nothing else", () => {
    expect(
      discord.webhookAddress("https://discordapp.com/api/webhooks/1/abc"),
    ).toBe("https://discord.com/api/webhooks/1/abc");
    expect(
      discord.webhookAddress("https://discord.com/api/channels/1/messages"),
    ).toBe(null);
    expect(discord.webhookAddress("http://discord.com/api/webhooks/1/a")).toBe(
      null,
    );
  });
});
