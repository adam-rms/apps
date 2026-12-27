# FreeAgent

Sends each invoice, deposit invoice and credit note to FreeAgent when it's issued, with one line for each VAT rate. Its panel on the invoice's page shows where the invoice went, or why it couldn't go, with a button to send it again.

A credit note waits until its invoice is in FreeAgent: if the invoice never arrived, the credit note isn't sent, and its panel says why. The button sends it anyway. If FreeAgent's total for a record differs from AdamRMS's, the panel says so. Such a record isn't marked as sent, so it stays a draft to check.

It's built the same way as the [Xero App](../xero): an after hook, a connection, settings, a panel with a button, and `ctx.storage`. What differs is FreeAgent's API: credit notes go as credit notes with negative prices, and the App creates the contact if FreeAgent doesn't have one. Its setting is whether to mark invoices as sent in FreeAgent.

Its logo is `logo.png`, named as `logo` in `app.json`. Publishing sends it as the manifest's `logo`, a `data:` URL. It's FreeAgent's Full Colour Mark, scaled down and centred, and otherwise as FreeAgent publishes it.

Its tests are in `test/freeagent.test.ts`.
