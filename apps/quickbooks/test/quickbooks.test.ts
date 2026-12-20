import { describe, expect, it } from "vitest";
import { CREDIT_NOTE, memoryContext, network } from "../../../test/accounting";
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
    const { ctx } = memoryContext({ item: "Hire" });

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
});
