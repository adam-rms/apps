import { describe, expect, it, vi } from "vitest";
import {
  CREDIT_NOTE,
  INVOICE,
  memoryContext,
  network,
} from "../../../test/accounting";
import * as quickbooks from "../src/index.js";

describe("QuickBooks Online", () => {
  it("sends a credit note as a credit memo, to the connected company", async () => {
    const sent = network(({ url }) => {
      if (url.includes("query=")) {
        const query = decodeURIComponent(url.split("query=")[1]);
        if (query.includes("from Customer"))
          return { QueryResponse: { Customer: [{ Id: "cust-9" }] } };
        if (query.includes("from Item"))
          return { QueryResponse: { Item: [{ Id: "item-3" }] } };
        if (query.includes("from TaxCode"))
          return {
            QueryResponse: {
              TaxCode: [
                {
                  Id: "tc-20",
                  Name: "20.0% S",
                  SalesTaxRateList: {
                    TaxRateDetail: [{ TaxRateRef: { value: "tr-20" } }],
                  },
                },
              ],
            },
          };
        return { QueryResponse: { TaxRate: [{ Id: "tr-20", RateValue: 20 }] } };
      }
      return { CreditMemo: { Id: "cm-1" } };
    });
    const { ctx, store } = memoryContext({ item: "Hire" });
    store.set("invoice:inv-1", { id: "inv-qb-1" });

    await quickbooks.onIssued({ output: CREDIT_NOTE }, ctx);
    const memo = sent.find((request) => request.url.includes("/creditmemo"))!;
    expect(memo.url).toContain("/v3/company/{{connection.tenant}}/creditmemo");
    expect(memo.authorization).toBe("Bearer {{connection.token}}");
    expect(JSON.parse(memo.body!)).toMatchObject({
      CustomerRef: { value: "cust-9" },
      DocNumber: "CN-0003",
      Line: [
        {
          Amount: 100,
          SalesItemLineDetail: {
            ItemRef: { value: "item-3" },
            TaxCodeRef: { value: "tc-20" },
          },
        },
      ],
    });
  });

  /** QuickBooks, answering what it creates with `total`. */
  function service(total?: number) {
    return network(({ url }) => {
      if (url.includes("query=")) {
        const query = decodeURIComponent(url.split("query=")[1]);
        if (query.includes("from Customer"))
          return { QueryResponse: { Customer: [{ Id: "cust-9" }] } };
        if (query.includes("from Item"))
          return { QueryResponse: { Item: [{ Id: "item-3" }] } };
        return { QueryResponse: {} };
      }
      if (url.includes("/creditmemo"))
        return { CreditMemo: { Id: "cm-1", TotalAmt: total } };
      return { Invoice: { Id: "inv-qb-1", TotalAmt: total } };
    });
  }

  it("says nothing more when QuickBooks's total is AdamRMS's", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ctx, store } = memoryContext({ item: "Hire" });
    service(1550.6);
    await quickbooks.onIssued({ output: INVOICE }, ctx);
    // A credit memo's total is positive in QuickBooks, and negative in AdamRMS.
    service(120);
    await quickbooks.onIssued({ output: CREDIT_NOTE }, ctx);
    for (const uuid of ["inv-1", "cn-1"]) {
      expect(store.get("invoice:" + uuid)).not.toHaveProperty("totals");
      const panel = await quickbooks.invoicePanel({ record: { uuid } }, ctx);
      expect(panel.children.map((child) => child.type)).toEqual([
        "keyValue",
        "link",
      ]);
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("warns on the invoice's page when QuickBooks's total differs, without failing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ctx, store } = memoryContext({ item: "Hire" });
    service(1300.5);
    await expect(
      quickbooks.onIssued({ output: INVOICE }, ctx),
    ).resolves.toMatchObject({ id: "inv-qb-1" });
    service(100);
    await quickbooks.onIssued({ output: CREDIT_NOTE }, ctx);
    expect(store.get("invoice:cn-1")).toMatchObject({
      id: "cm-1",
      totals: { service: 10000, adamrms: 12000 },
    });
    expect(warn).toHaveBeenCalledTimes(2);
    const panel = await quickbooks.invoicePanel(
      { record: { uuid: "inv-1" } },
      ctx,
    );
    expect(panel.children[1]).toEqual({
      type: "alert",
      color: "yellow",
      text: "QuickBooks has this as £1,300.50, but it's £1,550.60 in AdamRMS. Check the VAT settings in QuickBooks.",
    });
    expect(panel.children[2]).toMatchObject({ type: "link" });
    warn.mockRestore();
  });

  it("holds a credit note back until its invoice is in QuickBooks, unless it's sent with the button", async () => {
    const sent = service(120);
    const { ctx, store } = memoryContext({ item: "Hire" });
    const held =
      "INV-0042 isn't in QuickBooks, so CN-0003 wasn't sent. Send the invoice first, or choose Send to QuickBooks to send the credit note anyway.";
    await expect(
      quickbooks.onIssued({ output: CREDIT_NOTE }, ctx),
    ).rejects.toThrow(held);
    expect(sent.length).toBe(0);
    expect(store.get("invoice:cn-1")).toMatchObject({ error: held });

    vi.stubGlobal("adamrms", { invoices_get: async () => CREDIT_NOTE });
    await quickbooks.sendNow({ record: { uuid: "cn-1" } }, ctx);
    expect(store.get("invoice:cn-1")).toMatchObject({ id: "cm-1" });
  });
});
