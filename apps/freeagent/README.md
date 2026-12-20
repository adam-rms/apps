# FreeAgent

Sends each invoice, deposit invoice and credit note to FreeAgent when it's issued, with one line for each VAT rate. Its panel on the invoice's page shows where the invoice went, or why it couldn't go, with a button to send it again.

It's built the same way as the [Xero App](../xero): an after hook, a connection, settings, a panel with a button, and `ctx.storage`. What differs is FreeAgent's API: credit notes go as credit notes with negative prices, and the App creates the contact if FreeAgent doesn't have one. Its setting is whether to mark invoices as sent in FreeAgent.

Its tests are in `test/freeagent.test.ts`.
