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

/** A total as the accounts gave it, in the smallest unit and without its sign. Null if there isn't one. */
function minorTotal(total, currency) {
  if (total === undefined || total === null || total === "") return null;
  const amount = Number(total);
  if (!Number.isFinite(amount)) return null;
  return Math.abs(Math.round(amount * 10 ** decimals(currency)));
}

/**
 * Both totals, if the accounts' total for a record isn't AdamRMS's. A credit note's amounts are
 * negative in AdamRMS and positive in some accounts, so they're compared without their signs.
 */
function differingTotals(invoice, total) {
  const service = minorTotal(total, invoice.currency);
  if (service === null || typeof invoice.gross !== "number") return null;
  const adamrms = Math.abs(invoice.gross);
  return service === adamrms ? null : { service, adamrms };
}

function money(minor, currency) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    major(minor, currency),
  );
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
      total: CreditMemo.TotalAmt,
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
    total: Invoice.TotalAmt,
    url: "https://app.qbo.intuit.com/app/invoice?txnId=" + Invoice.Id,
  };
}

// --- The rest is the same in each accounting App (apps/xero, apps/quickbooks, apps/freeagent) ---

/**
 * Sends an issued invoice once, remembering where it went (or why it couldn't). A credit note
 * waits for its invoice, unless `anyway` says to send it regardless.
 */
async function send(invoice, ctx, anyway = false) {
  const key = "invoice:" + invoice.uuid;
  const sent = await ctx.storage.get(key);
  if (sent?.id) return sent;
  try {
    if (invoice.credits && !anyway) {
      const credited = await ctx.storage.get("invoice:" + invoice.credits.uuid);
      if (!credited?.id)
        throw new Error(
          (invoice.credits.number ?? "The invoice it credits") +
            " isn't in " +
            NAME +
            ", so " +
            invoice.number +
            " wasn't sent. Send the invoice first, or choose Send to " +
            NAME +
            " to send the credit note anyway.",
        );
    }
    const { total, ...record } = await sendToService(invoice, ctx);
    const result = { ...record, sentAt: new Date().toISOString() };
    // It's there, so it's kept as sent: sending it again would make a second one.
    const totals = differingTotals(invoice, total);
    if (totals) {
      result.totals = {
        ...totals,
        currency: invoice.currency,
        taxName: invoice.taxName,
      };
      console.warn(
        NAME +
          " has " +
          invoice.number +
          " as " +
          money(totals.service, invoice.currency) +
          ", but it's " +
          money(totals.adamrms, invoice.currency) +
          " in AdamRMS",
      );
    }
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
  if (sent?.id) {
    const children = [
      {
        type: "keyValue",
        items: [{ label: "Sent", value: sent.sentAt.slice(0, 10) }],
      },
    ];
    if (sent.totals)
      children.push({
        type: "alert",
        color: "yellow",
        text:
          NAME +
          " has this as " +
          money(sent.totals.service, sent.totals.currency) +
          ", but it's " +
          money(sent.totals.adamrms, sent.totals.currency) +
          " in AdamRMS. Check the " +
          sent.totals.taxName +
          " settings in " +
          NAME +
          "." +
          (sent.note ? " " + sent.note : ""),
      });
    children.push({ type: "link", text: "Open in " + NAME, href: sent.url });
    return { type: "stack", children };
  }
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
  // Someone chose to send it, so a credit note goes even if its invoice didn't.
  await send(invoice, ctx, true);
  return { message: "Sent to " + NAME + "." };
}
