# Xero

Sends each invoice, deposit invoice and credit note to Xero when it's issued, with one line for each VAT rate. Its panel on the invoice's page shows where the invoice went, or why it couldn't go, with a button to send it again.

A credit note waits until its invoice is in Xero: if the invoice never arrived, the credit note isn't sent, and its panel says why. The button sends it anyway. If Xero's total for a record differs from AdamRMS's, the panel says so.

## What it shows

- **An after hook** (`onIssued`): AdamRMS sends it what `invoices.issue` and `invoices.credit` returned, once each has succeeded.
- **Signing in to another service** (`manifest.connection`): an administrator chooses **Connect to Xero** on the App's page. AdamRMS fills `{{connection.token}}` and `{{connection.tenant}}` into the App's requests and keeps the sign-in fresh, so the App never holds a token.
- **Settings** (`manifest.settings`): the sales account to book invoices to, and whether to approve them in Xero.
- **A panel with a button** (`invoicePanel` and its `sendNow` action), only for members who can issue invoices.
- **Keeping data** with `ctx.storage`: the Xero contact for each client, the tax rates, and what happened to each invoice, so it's never sent twice.
- **Tests** that call the handlers directly, with the network stubbed: `test/xero.test.ts`.
