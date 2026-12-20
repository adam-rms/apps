import { describe, expect, it } from "vitest";
import { CREDIT_NOTE, memoryContext, network } from "../../../test/accounting";
import * as freeagent from "../src/index.js";

describe("FreeAgent", () => {
  it("creates the contact, sends a credit note with negative prices and marks it as sent", async () => {
    const sent = network(({ method, url }) => {
      if (url.includes("/contacts") && method === "GET")
        return { contacts: [] };
      if (url.includes("/contacts"))
        return { contact: { url: "https://api.freeagent.com/v2/contacts/7" } };
      if (url.endsWith("/company"))
        return { company: { subdomain: "riverside" } };
      if (url.endsWith("/credit_notes"))
        return {
          credit_note: { url: "https://api.freeagent.com/v2/credit_notes/55" },
        };
      return {};
    });
    const { ctx } = memoryContext({ markAsSent: true });

    const result = await freeagent.onIssued({ output: CREDIT_NOTE }, ctx);
    expect(result).toMatchObject({
      id: "55",
      url: "https://riverside.freeagent.com/credit_notes/55",
    });
    const created = sent.find((request) =>
      request.url.endsWith("/credit_notes"),
    )!;
    expect(JSON.parse(created.body!).credit_note).toEqual({
      contact: "https://api.freeagent.com/v2/contacts/7",
      dated_on: "2026-12-01",
      reference: "CN-0003",
      currency: "GBP",
      payment_terms_in_days: 0,
      credit_note_items: [
        {
          description: "Project 12: Summer festival",
          quantity: "1",
          price: "-100.00",
          sales_tax_rate: "20.00",
        },
      ],
    });
    expect(sent.at(-1)).toMatchObject({
      method: "PUT",
      url: "https://api.freeagent.com/v2/credit_notes/55/transitions/mark_as_sent",
    });
  });
});
