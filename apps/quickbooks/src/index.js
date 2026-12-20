/* global adamrms */
/* eslint-disable no-console -- An App logs to its run log with console. */
// QuickBooks Online: sends each invoice, deposit invoice and credit note to QuickBooks when it
// is issued, with one line per VAT rate, and shows on the invoice's page where it went. One of
// AdamRMS's own Apps: published from adam-rms/apps when a change is merged, never edited in an
// organisation.
//
// It signs in through its connection: an administrator chooses Connect on the App's page, and
// AdamRMS fills `{{connection.token}}` into its requests and keeps the sign-in fresh. The App
// never holds a token.

const NAME = "QuickBooks";

async function quickbooks(method, path, body) {
  const separator = path.includes("?") ? "&" : "?";
  const response = await fetch(
    "https://quickbooks.api.intuit.com/v3/company/" +
      "{{connection.tenant}}" +
      path +
      separator +
      "minorversion=75",
    {
      method,
      headers: {
        Authorization: "Bearer {{connection.token}}",
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  const data = await response.json().catch(() => null);
  // AdamRMS refused it, such as when no one has connected the App yet.
  if (response.headers.get("x-adamrms-egress") === "refused")
    throw new Error(data.error.message);
  if (!response.ok) {
    const errors = (data?.Fault?.Error ?? []).map(
      (error) => error.Detail || error.Message,
    );
    throw new Error(
      "QuickBooks refused the request (" +
        response.status +
        "): " +
        (errors.join(" ") || "no reason given"),
    );
  }
  return data;
}

async function query(sql) {
  const { QueryResponse } = await quickbooks(
    "GET",
    "/query?query=" + encodeURIComponent(sql),
  );
  return QueryResponse ?? {};
}

function quoted(text) {
  return "'" + text.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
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

// --- QuickBooks records ---

async function customerId(invoice, ctx) {
  const name =
    invoice.billing?.clientName ||
    invoice.client?.name ||
    "Project " + invoice.project.name;
  const key = "customer:" + (invoice.billing?.clientUUID ?? name);
  const known = await ctx.storage.get(key);
  if (known) return known;
  const found = await query(
    "select Id from Customer where DisplayName = " + quoted(name),
  );
  let id = found.Customer?.[0]?.Id;
  if (!id)
    id = (await quickbooks("POST", "/customer", { DisplayName: name })).Customer
      .Id;
  await ctx.storage.put(key, id);
  return id;
}

/** The product or service every line is booked to, from the App's settings. */
async function itemId(ctx) {
  const key = "item:" + ctx.settings.item;
  const known = await ctx.storage.get(key);
  if (known) return known;
  const found = await query(
    "select Id from Item where Name = " + quoted(ctx.settings.item),
  );
  const id = found.Item?.[0]?.Id;
  if (!id)
    throw new Error(
      'QuickBooks has no product or service called "' +
        ctx.settings.item +
        "\". Create it, or change the App's item setting.",
    );
  await ctx.storage.put(key, id);
  return id;
}

/** Sales tax codes with the percentage each charges. */
async function taxCodes(ctx) {
  const cached = await ctx.storage.get("taxCodes");
  if (cached && cached.at > Date.now() - 86_400_000) return cached.codes;
  const [{ TaxCode = [] }, { TaxRate = [] }] = await Promise.all([
    query("select * from TaxCode where Active = true"),
    query("select * from TaxRate"),
  ]);
  const percents = Object.fromEntries(
    TaxRate.map((rate) => [rate.Id, rate.RateValue ?? 0]),
  );
  const codes = TaxCode.filter(
    (code) => code.SalesTaxRateList?.TaxRateDetail?.length,
  ).map((code) => ({
    id: code.Id,
    name: code.Name,
    percent: code.SalesTaxRateList.TaxRateDetail.reduce(
      (total, detail) => total + (percents[detail.TaxRateRef?.value] ?? 0),
      0,
    ),
  }));
  await ctx.storage.put("taxCodes", { at: Date.now(), codes });
  return codes;
}

/** The QuickBooks tax code for a rate: the one with the same name, or else the same percentage. */
function taxCodeFor(rate, codes) {
  const percent = rate.rateBp / 100;
  const sameRate = codes.filter(
    (code) => Math.abs(code.percent - percent) < 0.001,
  );
  const named = sameRate.find(
    (code) => code.name.toLowerCase() === rate.name.toLowerCase(),
  );
  return (named ?? sameRate[0])?.id;
}

async function sendToService(invoice, ctx) {
  const [customer, item, codes] = await Promise.all([
    customerId(invoice, ctx),
    itemId(ctx),
    taxCodes(ctx),
  ]);
  const credit = invoice.kind === "CREDIT_NOTE";
  const sign = credit ? -1 : 1;
  const lines = summaryLines(invoice).map(({ description, rate }) => {
    const amount = major(sign * rate.net, invoice.currency);
    const taxCode = taxCodeFor(rate, codes);
    return {
      DetailType: "SalesItemLineDetail",
      Amount: amount,
      Description: description,
      SalesItemLineDetail: {
        ItemRef: { value: item },
        Qty: 1,
        UnitPrice: amount,
        ...(taxCode ? { TaxCodeRef: { value: taxCode } } : {}),
      },
    };
  });
  const common = {
    CustomerRef: { value: customer },
    DocNumber: invoice.number,
    TxnDate: day(invoice.issuedAt),
    GlobalTaxCalculation: "TaxExcluded",
    Line: lines,
  };
  if (credit) {
    const { CreditMemo } = await quickbooks("POST", "/creditmemo", {
      ...common,
      ...(invoice.credits?.number
        ? { PrivateNote: "Credits " + invoice.credits.number }
        : {}),
    });
    return {
      id: CreditMemo.Id,
      url: "https://app.qbo.intuit.com/app/creditmemo?txnId=" + CreditMemo.Id,
    };
  }
  const { Invoice } = await quickbooks("POST", "/invoice", {
    ...common,
    DueDate: day(invoice.dueAt ?? invoice.issuedAt),
    ...(invoice.reference
      ? { PrivateNote: "Client reference: " + invoice.reference }
      : {}),
  });
  return {
    id: Invoice.Id,
    url: "https://app.qbo.intuit.com/app/invoice?txnId=" + Invoice.Id,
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
