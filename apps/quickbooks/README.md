# QuickBooks Online

Sends each invoice, deposit invoice and credit note to QuickBooks Online when it's issued, with one line for each VAT rate. Its panel on the invoice's page shows where the invoice went, or why it couldn't go, with a button to send it again.

A credit note waits until its invoice is in QuickBooks: if the invoice never arrived, the credit note isn't sent, and its panel says why. The button sends it anyway. If QuickBooks's total for a record differs from AdamRMS's, the panel says so.

It's built the same way as the [Xero App](../xero): an after hook, a connection, settings, a panel with a button, and `ctx.storage`. What differs is QuickBooks's API: credit notes go as credit memos to the connected company. Its setting is the QuickBooks product or service to book invoices to.

Its logo is `logo.png`, named as `logo` in `app.json`. Publishing sends it as the manifest's `logo`, a `data:` URL. It's Intuit's approved QuickBooks Logo Icon, drawn from its SVG at 64 pixels high and centred, with the clear space Intuit asks for, and otherwise as Intuit publishes it.

Its tests are in `test/quickbooks.test.ts`.
