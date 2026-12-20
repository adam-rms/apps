/* global adamrms */
/* eslint-disable no-console -- An App logs to its run log with console. */
// FreeAgent: sends each invoice, deposit invoice and credit note to FreeAgent when it
// is issued, with one line per VAT rate, and shows on the invoice's page where it went. One of
// AdamRMS's own Apps: published from adam-rms/apps when a change is merged, never edited in an
// organisation.
//
// It signs in through its connection: an administrator chooses Connect on the App's page, and
// AdamRMS fills `{{connection.token}}` into its requests and keeps the sign-in fresh. The App
// never holds a token.

const NAME = "FreeAgent";

async function freeagent(method, path, body) {
  const response = await fetch("https://api.freeagent.com/v2" + path, {
    method,
    headers: {
      Authorization: "Bearer {{connection.token}}",
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  // AdamRMS refused it, such as when no one has connected the App yet.
  if (response.headers.get("x-adamrms-egress") === "refused")
    throw new Error(data.error.message);
  if (!response.ok) {
    const errors = [data?.errors ?? []].flat().map((error) => error.message);
    throw new Error(
      "FreeAgent refused the request (" +
        response.status +
        "): " +
        (errors.join(" ") || "no reason given"),
    );
  }
  return data;
}

// --- Amounts ---

function decimals(currency) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits;
}

/** AdamRMS keeps amounts in the smallest unit (pence); the accounts want pounds. */
function major(minor, currency) {
  const places = decimals(currency);
  return Number((minor / 10 ** places).toFixed(places));
}

function day(iso) {
  return iso.slice(0, 10);
}

/** One line per tax rate, so the accounts carry the totals and AdamRMS keeps the detail. */
function summaryLines(invoice) {
  const label =
    (invoice.kind === "DEPOSIT" ? "Deposit for project " : "Project ") +
    invoice.project.number +
    ": " +
    invoice.project.name;
  const rates = invoice.taxByRate.filter(
    (rate) => rate.net !== 0 || rate.tax !== 0,
  );
  return rates.map((rate) => ({
    description:
      rates.length > 1
        ? label + " (" + (rate.name || "no " + invoice.taxName) + ")"
        : label,
    rate,
  }));
}

// --- FreeAgent records ---

async function contactUrl(invoice, ctx) {
  const name =
    invoice.billing?.clientName ||
    invoice.client?.name ||
    "Project " + invoice.project.name;
  const key = "contact:" + (invoice.billing?.clientUUID ?? name);
  const known = await ctx.storage.get(key);
  if (known) return known;
  // FreeAgent can't search contacts by name, so look through the first few pages.
  let url;
  for (let page = 1; page <= 5 && !url; page++) {
    const { contacts } = await freeagent(
      "GET",
      "/contacts?view=all&per_page=100&page=" + page,
    );
    url = contacts.find(
      (contact) =>
        contact.organisation_name?.toLowerCase() === name.toLowerCase(),
    )?.url;
    if (contacts.length < 100) break;
  }
  if (!url)
    url = (
      await freeagent("POST", "/contacts", {
        contact: { organisation_name: name },
      })
    ).contact.url;
  await ctx.storage.put(key, url);
  return url;
}

/** Where FreeAgent's own pages are, such as https://hires.freeagent.com. */
async function siteUrl(ctx) {
  const known = await ctx.storage.get("siteUrl");
  if (known) return known;
  const { company } = await freeagent("GET", "/company");
  const url = "https://" + company.subdomain + ".freeagent.com";
  await ctx.storage.put("siteUrl", url);
  return url;
}

function days(from, to) {
  return Math.max(
    0,
    Math.round((Date.parse(day(to)) - Date.parse(day(from))) / 86_400_000),
  );
}

async function sendToService(invoice, ctx) {
  const [contact, site] = await Promise.all([
    contactUrl(invoice, ctx),
    siteUrl(ctx),
  ]);
  const credit = invoice.kind === "CREDIT_NOTE";
  // A credit note's amounts are negative in AdamRMS, and in FreeAgent too.
  const items = summaryLines(invoice).map(({ description, rate }) => ({
    description,
    quantity: "1",
    price: major(rate.net, invoice.currency).toFixed(
      decimals(invoice.currency),
    ),
    ...(rate.taxRateUUID
      ? { sales_tax_rate: (rate.rateBp / 100).toFixed(2) }
      : {}),
  }));
  const common = {
    contact,
    dated_on: day(invoice.issuedAt),
    reference: invoice.number,
    currency: invoice.currency,
  };
  const kind = credit ? "credit_note" : "invoice";
  const created = await freeagent("POST", "/" + kind + "s", {
    [kind]: credit
      ? { ...common, payment_terms_in_days: 0, credit_note_items: items }
      : {
          ...common,
          payment_terms_in_days: days(
            invoice.issuedAt,
            invoice.dueAt ?? invoice.issuedAt,
          ),
          ...(invoice.reference
            ? { comments: "Client reference: " + invoice.reference }
            : {}),
          invoice_items: items,
        },
  });
  const apiUrl = created[kind].url;
  const id = apiUrl.split("/").pop();
  if (ctx.settings.markAsSent)
    await freeagent(
      "PUT",
      "/" + kind + "s/" + id + "/transitions/mark_as_sent",
    );
  return { id, url: site + "/" + kind + "s/" + id };
}

// --- The rest is the same in each accounting App (apps/xero, apps/quickbooks, apps/freeagent) ---

/** Sends an issued invoice once, remembering where it went (or why it couldn't). */
async function send(invoice, ctx) {
  const key = "invoice:" + invoice.uuid;
  const sent = await ctx.storage.get(key);
  if (sent?.id) return sent;
  try {
    const result = {
      ...(await sendToService(invoice, ctx)),
      sentAt: new Date().toISOString(),
    };
    await ctx.storage.put(key, result);
    console.log("Sent " + invoice.number + " to " + NAME);
    return result;
  } catch (error) {
    await ctx.storage.put(key, {
      error: error.message,
      failedAt: new Date().toISOString(),
    });
    throw error;
  }
}

export async function onIssued(event, ctx) {
  return send(event.output, ctx);
}

export async function invoicePanel(event, ctx) {
  const sent = await ctx.storage.get("invoice:" + event.record.uuid);
  if (sent?.id)
    return {
      type: "stack",
      children: [
        {
          type: "keyValue",
          items: [{ label: "Sent", value: sent.sentAt.slice(0, 10) }],
        },
        { type: "link", text: "Open in " + NAME, href: sent.url },
      ],
    };
  const children = [];
  if (sent?.error)
    children.push({
      type: "alert",
      color: "red",
      text: "Couldn't send it to " + NAME + ". " + sent.error,
    });
  else
    children.push({
      type: "text",
      text: "Sent to " + NAME + " when it's issued.",
    });
  children.push({
    type: "button",
    label: "Send to " + NAME,
    action: "sendNow",
  });
  return { type: "stack", children };
}

export async function sendNow(event, ctx) {
  const invoice = await adamrms.invoices_get({ uuid: event.record.uuid });
  if (invoice.status !== "ISSUED")
    return {
      message:
        "Issue the invoice first. It's sent to " + NAME + " when it's issued.",
    };
  await send(invoice, ctx);
  return { message: "Sent to " + NAME + "." };
}
