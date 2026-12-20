/* global adamrms */
/* eslint-disable no-console -- An App logs to its run log with console. */
// Xero: sends each invoice, deposit invoice and credit note to Xero when it is issued, with
// one line per VAT rate, and shows on the invoice's page where it went. One of AdamRMS's
// own Apps: published from adam-rms/apps when a change is merged, never edited in an organisation.
//
// It signs in through its connection: an administrator chooses Connect on the App's page, and
// AdamRMS fills `{{connection.token}}` into its requests and keeps the sign-in fresh. The App
// never holds a token.

const NAME = "Xero";
const API = "https://api.xero.com/api.xro/2.0";

async function xero(method, path, body) {
  const response = await fetch(API + path, {
    method,
    headers: {
      Authorization: "Bearer {{connection.token}}",
      "xero-tenant-id": "{{connection.tenant}}",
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
    const errors = (data?.Elements ?? [])
      .flatMap((element) => element.ValidationErrors ?? [])
      .map((error) => error.Message);
    throw new Error(
      "Xero refused the request (" +
        response.status +
        "): " +
        (errors.join(" ") ||
          data?.Detail ||
          data?.Message ||
          "no reason given"),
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

// --- Xero records ---

async function contactId(invoice, ctx) {
  const name =
    invoice.billing?.clientName ||
    invoice.client?.name ||
    "Project " + invoice.project.name;
  const key = "contact:" + (invoice.billing?.clientUUID ?? name);
  const known = await ctx.storage.get(key);
  if (known) return known;
  const where =
    'Name=="' + name.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  const found = await xero(
    "GET",
    "/Contacts?where=" + encodeURIComponent(where),
  );
  let id = found.Contacts?.[0]?.ContactID;
  if (!id) {
    const created = await xero("PUT", "/Contacts", {
      Contacts: [{ Name: name }],
    });
    id = created.Contacts[0].ContactID;
  }
  await ctx.storage.put(key, id);
  return id;
}

/** The Xero tax type for a rate: the one with the same name, or else the same percentage. */
async function taxTypes(ctx) {
  const cached = await ctx.storage.get("taxRates");
  if (cached && cached.at > Date.now() - 86_400_000) return cached.rates;
  const { TaxRates } = await xero("GET", "/TaxRates");
  const rates = TaxRates.filter(
    (rate) => rate.Status === "ACTIVE" && rate.CanApplyToRevenue,
  ).map((rate) => ({
    type: rate.TaxType,
    name: rate.Name,
    percent: rate.EffectiveRate,
  }));
  await ctx.storage.put("taxRates", { at: Date.now(), rates });
  return rates;
}

function taxTypeFor(rate, types) {
  // Lines with no tax rate in AdamRMS are outside VAT, not zero rated.
  if (!rate.taxRateUUID && types.some((type) => type.type === "NONE"))
    return "NONE";
  const percent = rate.rateBp / 100;
  const sameRate = types.filter(
    (type) => Math.abs(type.percent - percent) < 0.001,
  );
  const named = sameRate.find(
    (type) => type.name.toLowerCase() === rate.name.toLowerCase(),
  );
  return (named ?? sameRate[0])?.type;
}

async function sendToService(invoice, ctx) {
  const contact = await contactId(invoice, ctx);
  const types = await taxTypes(ctx);
  const credit = invoice.kind === "CREDIT_NOTE";
  const sign = credit ? -1 : 1;
  const lineItems = summaryLines(invoice).map(({ description, rate }) => {
    const taxType = taxTypeFor(rate, types);
    return {
      Description: description,
      Quantity: 1,
      UnitAmount: major(sign * rate.net, invoice.currency),
      AccountCode: ctx.settings.accountCode,
      ...(taxType
        ? {
            TaxType: taxType,
            TaxAmount: major(sign * rate.tax, invoice.currency),
          }
        : {}),
    };
  });
  const common = {
    Contact: { ContactID: contact },
    Date: day(invoice.issuedAt),
    CurrencyCode: invoice.currency,
    LineAmountTypes: "Exclusive",
    Status: ctx.settings.approve ? "AUTHORISED" : "DRAFT",
    LineItems: lineItems,
  };
  if (credit) {
    const { CreditNotes } = await xero("PUT", "/CreditNotes", {
      CreditNotes: [
        {
          ...common,
          Type: "ACCRECCREDIT",
          CreditNoteNumber: invoice.number,
          Reference: invoice.credits?.number ?? "",
        },
      ],
    });
    const id = CreditNotes[0].CreditNoteID;
    return {
      id,
      url:
        "https://go.xero.com/AccountsReceivable/ViewCreditNote.aspx?creditNoteID=" +
        id,
    };
  }
  const { Invoices } = await xero("PUT", "/Invoices", {
    Invoices: [
      {
        ...common,
        Type: "ACCREC",
        DueDate: day(invoice.dueAt ?? invoice.issuedAt),
        InvoiceNumber: invoice.number,
        Reference: invoice.reference ?? "",
      },
    ],
  });
  const id = Invoices[0].InvoiceID;
  return {
    id,
    url: "https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=" + id,
  };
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
