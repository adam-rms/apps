import { describe, expect, it, vi } from "vitest";
import { INVOICE, memoryContext, network } from "../../../test/accounting";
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
});
