import { describe, expect, it, vi } from "vitest";
import {
  CREDIT_NOTE,
  INVOICE,
  memoryContext,
  network,
} from "../../../test/accounting";
import * as xero from "../src/index.js";

describe("Xero", () => {
  it("sends an issued invoice once, one line per VAT rate, with Xero's tax types", async () => {
    const sent = network(({ method, url }) => {
      if (url.includes("/Contacts") && method === "GET")
        return { Contacts: [] };
      if (url.includes("/Contacts"))
        return { Contacts: [{ ContactID: "contact-1" }] };
      if (url.includes("/TaxRates"))
        return {
          TaxRates: [
            {
              TaxType: "OUTPUT2",
              Name: "20% (VAT on Income)",
              EffectiveRate: 20,
              Status: "ACTIVE",
              CanApplyToRevenue: true,
            },
            {
              TaxType: "ZERORATEDOUTPUT",
              Name: "Zero Rated Income",
              EffectiveRate: 0,
              Status: "ACTIVE",
              CanApplyToRevenue: true,
            },
            {
              TaxType: "NONE",
              Name: "No VAT",
              EffectiveRate: 0,
              Status: "ACTIVE",
              CanApplyToRevenue: true,
            },
            {
              TaxType: "INPUT2",
              Name: "20% (VAT on Expenses)",
              EffectiveRate: 20,
              Status: "ACTIVE",
              CanApplyToRevenue: false,
            },
          ],
        };
      return { Invoices: [{ InvoiceID: "xero-inv-1" }] };
    });
    const { ctx, store } = memoryContext({ accountCode: "200", approve: true });

    const result = await xero.onIssued({ output: INVOICE }, ctx);
    expect(result).toMatchObject({ id: "xero-inv-1" });
    // AdamRMS fills in the connection's token and Xero organisation.
    for (const request of sent)
      expect(request).toMatchObject({
        authorization: "Bearer {{connection.token}}",
        tenant: "{{connection.tenant}}",
      });
    const invoice = sent.find((request) => request.url.endsWith("/Invoices"))!;
    expect(invoice.method).toBe("PUT");
    expect(JSON.parse(invoice.body!).Invoices[0]).toEqual({
      Type: "ACCREC",
      Contact: { ContactID: "contact-1" },
      Date: "2026-12-01",
      DueDate: "2026-12-31",
      InvoiceNumber: "INV-0042",
      Reference: "PO-881",
      CurrencyCode: "GBP",
      LineAmountTypes: "Exclusive",
      Status: "AUTHORISED",
      LineItems: [
        {
          Description: "Project 12: Summer festival (Standard)",
          Quantity: 1,
          UnitAmount: 1250.5,
          AccountCode: "200",
          TaxType: "OUTPUT2",
          TaxAmount: 250.1,
        },
        {
          Description: "Project 12: Summer festival (no VAT)",
          Quantity: 1,
          UnitAmount: 50,
          AccountCode: "200",
          TaxType: "NONE",
          TaxAmount: 0,
        },
      ],
    });
    expect(store.get("contact:c-1")).toBe("contact-1");

    // Delivered again, it isn't sent twice.
    const before = sent.length;
    await xero.onIssued({ output: INVOICE }, ctx);
    expect(sent.length).toBe(before);
  });

  it("shows where an invoice went, or why it couldn't go, on its page", async () => {
    // What the egress proxy answers when no one has connected the App.
    const message =
      "The request uses the App's connection, but no one has connected it yet.";
    vi.stubGlobal("fetch", async () =>
      Response.json(
        { error: { code: "NOT_CONNECTED", message } },
        { status: 403, headers: { "x-adamrms-egress": "refused" } },
      ),
    );
    const { ctx } = memoryContext({ accountCode: "200" });
    await expect(xero.onIssued({ output: INVOICE }, ctx)).rejects.toThrow(
      message,
    );
    const panel = await xero.invoicePanel({ record: { uuid: "inv-1" } }, ctx);
    expect(panel.children[0]).toMatchObject({ type: "alert", color: "red" });
    expect(panel.children[1]).toMatchObject({
      type: "button",
      action: "sendNow",
    });
  });

  /**
   * Xero, answering what it creates with `total`, or refusing the invoice's number while
   * `refuseInvoice` is set.
   */
  function service(options: { total?: number; refuseInvoice?: boolean } = {}) {
    return network(({ url }) => {
      if (url.includes("/Contacts"))
        return { Contacts: [{ ContactID: "contact-1" }] };
      if (url.includes("/TaxRates"))
        return {
          TaxRates: [
            {
              TaxType: "OUTPUT2",
              Name: "20% (VAT on Income)",
              EffectiveRate: 20,
              Status: "ACTIVE",
              CanApplyToRevenue: true,
            },
          ],
        };
      if (url.endsWith("/CreditNotes"))
        return {
          CreditNotes: [{ CreditNoteID: "xero-cn-1", Total: options.total }],
        };
      if (options.refuseInvoice)
        return Response.json(
          {
            Elements: [
              {
                ValidationErrors: [{ Message: "Invoice # must be unique." }],
              },
            ],
          },
          { status: 400 },
        );
      return { Invoices: [{ InvoiceID: "xero-inv-1", Total: options.total }] };
    });
  }
  const HELD =
    "INV-0042 isn't in Xero, so CN-0003 wasn't sent. Send the invoice first, or choose Send to Xero to send the credit note anyway.";

  it("holds a credit note back when Xero refused its invoice, and sends it once the invoice is there", async () => {
    const { ctx, store } = memoryContext({ accountCode: "200" });
    let sent = service({ refuseInvoice: true });
    await expect(xero.onIssued({ output: INVOICE }, ctx)).rejects.toThrow(
      "Invoice # must be unique.",
    );

    // The credit note isn't sent, and the run fails, so whoever issued it is told.
    await expect(xero.onIssued({ output: CREDIT_NOTE }, ctx)).rejects.toThrow(
      HELD,
    );
    expect(sent.some((request) => request.url.endsWith("/CreditNotes"))).toBe(
      false,
    );
    expect(store.get("invoice:cn-1")).toMatchObject({ error: HELD });
    const panel = await xero.invoicePanel({ record: { uuid: "cn-1" } }, ctx);
    expect(panel.children[0]).toEqual({
      type: "alert",
      color: "red",
      text: "Couldn't send it to Xero. " + HELD,
    });
    expect(panel.children[1]).toMatchObject({ action: "sendNow" });

    // Once the invoice is in Xero, the credit note goes.
    sent = service();
    vi.stubGlobal("adamrms", { invoices_get: async () => INVOICE });
    await xero.sendNow({ record: { uuid: "inv-1" } }, ctx);
    await expect(
      xero.onIssued({ output: CREDIT_NOTE }, ctx),
    ).resolves.toMatchObject({ id: "xero-cn-1" });
    expect(sent.at(-1)!.url.endsWith("/CreditNotes")).toBe(true);
  });

  it("sends a credit note anyway with the button, including a part credit", async () => {
    const sent = service();
    const { ctx, store } = memoryContext({ accountCode: "200" });
    const partCredit = { ...CREDIT_NOTE, partial: true };
    await expect(xero.onIssued({ output: partCredit }, ctx)).rejects.toThrow(
      HELD,
    );
    expect(sent.length).toBe(0);

    vi.stubGlobal("adamrms", { invoices_get: async () => partCredit });
    await expect(
      xero.sendNow({ record: { uuid: "cn-1" } }, ctx),
    ).resolves.toEqual({ message: "Sent to Xero." });
    expect(store.get("invoice:cn-1")).toMatchObject({ id: "xero-cn-1" });
    expect(store.has("invoice:inv-1")).toBe(false);
  });

  it("says nothing more when Xero's total is AdamRMS's, or its answer has none", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const totals of [{ invoice: 1550.6, credit: 120 }, {}]) {
      const { ctx, store } = memoryContext({ accountCode: "200" });
      service({ total: totals.invoice });
      await xero.onIssued({ output: INVOICE }, ctx);
      // A credit note's total is positive in Xero, and negative in AdamRMS.
      service({ total: totals.credit });
      await xero.onIssued({ output: CREDIT_NOTE }, ctx);
      for (const uuid of ["inv-1", "cn-1"]) {
        expect(store.get("invoice:" + uuid)).not.toHaveProperty("totals");
        const panel = await xero.invoicePanel({ record: { uuid } }, ctx);
        expect(panel.children.map((child) => child.type)).toEqual([
          "keyValue",
          "link",
        ]);
      }
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("warns on the invoice's page when Xero's total differs, without failing or sending again", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ctx, store } = memoryContext({ accountCode: "200" });
    const sent = service({ total: 1300.5 });
    await expect(
      xero.onIssued({ output: INVOICE }, ctx),
    ).resolves.toMatchObject({ id: "xero-inv-1" });
    expect(store.get("invoice:inv-1")).toMatchObject({
      id: "xero-inv-1",
      totals: {
        service: 130050,
        adamrms: 155060,
        currency: "GBP",
        taxName: "VAT",
      },
    });
    expect(warn).toHaveBeenCalledWith(
      "Xero has INV-0042 as £1,300.50, but it's £1,550.60 in AdamRMS",
    );
    const panel = await xero.invoicePanel({ record: { uuid: "inv-1" } }, ctx);
    expect(panel.children[1]).toEqual({
      type: "alert",
      color: "yellow",
      text: "Xero has this as £1,300.50, but it's £1,550.60 in AdamRMS. Check the VAT settings in Xero.",
    });
    expect(panel.children[2]).toMatchObject({ type: "link" });
    const before = sent.length;
    await xero.onIssued({ output: INVOICE }, ctx);
    expect(sent.length).toBe(before);

    // A credit note, in another currency and with another name for tax.
    service({ total: 100 });
    await xero.onIssued(
      { output: { ...CREDIT_NOTE, currency: "EUR", taxName: "TVA" } },
      ctx,
    );
    const creditPanel = await xero.invoicePanel(
      { record: { uuid: "cn-1" } },
      ctx,
    );
    expect(creditPanel.children[1]).toMatchObject({
      color: "yellow",
      text: "Xero has this as €100.00, but it's €120.00 in AdamRMS. Check the TVA settings in Xero.",
    });
    warn.mockRestore();
  });
});
