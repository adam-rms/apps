# Discord

Posts changes to a Discord channel, such as a project's new status or a maintenance job being repaired. The channel hears what a member watching the same records would: each line is the sentence AdamRMS's own notifications use, linked to the record.

## Setting it up

1. In Discord, open the channel's settings, then Integrations, then Webhooks, and make a webhook. Copy its address.
2. Install the App in AdamRMS. Paste the webhook's address, starting https://discord.com/api/webhooks/, into `webhookUrl`.
3. Choose **Post to Discord** on each project, client, location, maintenance job, asset or asset type the channel should hear about. Watching a client or a location covers its projects too. Turn on `watchNewProjects` or `watchNewMaintenanceJobs` to post each new one as it's created, and what happens to it after that.

Every five minutes, the App posts anything new as one message.

## What it shows

- **Watching records as the App:** `watches.add` and `watches.remove` without a member watch for the App's own bot, and `notifications.list` reads what it was told, as `notifications.mark-read` clears it. The App never writes its own wording.
- **A schedule** (`postUpdates`, every five minutes). It also watches every new project or maintenance job (`watches.add-new`) when a setting asks it to, and starts watching each one it's told was created.
- **One panel on several kinds of page** (`recordPanel`), with buttons only for members who can edit the record (`permission`).
- **Linking to records** with `ctx.organisation.url`, the organisation's address in AdamRMS.
- **Posting to Discord only** (`egress`), and checking the address before posting. Its messages are embeds that never ping anyone, even a client called @everyone.
- **Tests** that call the handlers directly, with AdamRMS and the network stubbed: `test/discord.test.ts`.
