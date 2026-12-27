import { describe, expect, it, vi } from "vitest";
import {
  CREDIT_NOTE,
  INVOICE,
  memoryContext,
  network,
} from "../../../test/accounting";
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
    const { ctx, store } = memoryContext({ markAsSent: true });
    store.set("invoice:inv-1", { id: "54" });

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

  /** FreeAgent, answering what it creates with `total`. */
  function service(total?: string) {
    return network(({ method, url }) => {
      if (url.includes("/contacts") && method === "GET")
        return {
          contacts: [
            {
              organisation_name: "Riverside Events Ltd",
              url: "https://api.freeagent.com/v2/contacts/7",
            },
          ],
        };
      if (url.endsWith("/company"))
        return { company: { subdomain: "riverside" } };
      if (url.endsWith("/invoices"))
        return {
          invoice: {
            url: "https://api.freeagent.com/v2/invoices/54",
            total_value: total,
          },
        };
      if (url.endsWith("/credit_notes"))
        return {
          credit_note: {
            url: "https://api.freeagent.com/v2/credit_notes/55",
            total_value: total,
          },
        };
      return {};
    });
  }
  const markedAsSent = (sent: { url: string }[]) =>
    sent.some((request) => request.url.endsWith("/mark_as_sent"));

  it("marks a record as sent when FreeAgent's total is AdamRMS's", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sent = service("1550.6");
    const { ctx, store } = memoryContext({ markAsSent: true });
    await freeagent.onIssued({ output: INVOICE }, ctx);
    expect(markedAsSent(sent)).toBe(true);
    expect(store.get("invoice:inv-1")).not.toHaveProperty("totals");
    const panel = await freeagent.invoicePanel(
      { record: { uuid: "inv-1" } },
      ctx,
    );
    expect(panel.children.map((child) => child.type)).toEqual([
      "keyValue",
      "link",
    ]);

    // A credit note's total is negative in FreeAgent, as it is in AdamRMS.
    const credit = service("-120.0");
    await freeagent.onIssued({ output: CREDIT_NOTE }, ctx);
    expect(markedAsSent(credit)).toBe(true);
    expect(store.get("invoice:cn-1")).not.toHaveProperty("totals");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("keeps a record whose total differs as a draft, and says so on its page", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // FreeAgent left the VAT off: 1,300.50 net, where AdamRMS has 1,550.60 with VAT.
    const sent = service("1300.5");
    const { ctx, store } = memoryContext({ markAsSent: true });

    // The run doesn't fail: the invoice is in FreeAgent.
    await expect(
      freeagent.onIssued({ output: INVOICE }, ctx),
    ).resolves.toMatchObject({ id: "54" });
    expect(markedAsSent(sent)).toBe(false);
    expect(store.get("invoice:inv-1")).toMatchObject({
      id: "54",
      totals: {
        service: 130050,
        adamrms: 155060,
        currency: "GBP",
        taxName: "VAT",
      },
    });
    expect(warn).toHaveBeenCalledWith(
      "FreeAgent has INV-0042 as £1,300.50, but it's £1,550.60 in AdamRMS",
    );
    const panel = await freeagent.invoicePanel(
      { record: { uuid: "inv-1" } },
      ctx,
    );
    expect(panel.children[1]).toEqual({
      type: "alert",
      color: "yellow",
      text: "FreeAgent has this as £1,300.50, but it's £1,550.60 in AdamRMS. Check the VAT settings in FreeAgent. It wasn't marked as sent, so it's a draft in FreeAgent until it's checked.",
    });
    expect(panel.children[2]).toMatchObject({ type: "link" });

    // It isn't sent again.
    const before = sent.length;
    await freeagent.onIssued({ output: INVOICE }, ctx);
    expect(sent.length).toBe(before);

    // The same for a credit note.
    const credit = service("-100.0");
    await freeagent.onIssued({ output: CREDIT_NOTE }, ctx);
    expect(markedAsSent(credit)).toBe(false);
    expect(store.get("invoice:cn-1")).toMatchObject({
      totals: { service: 10000, adamrms: 12000 },
    });
    warn.mockRestore();
  });

  it("skips the check when FreeAgent's answer has no total", async () => {
    const sent = service();
    const { ctx, store } = memoryContext({ markAsSent: true });
    await freeagent.onIssued({ output: INVOICE }, ctx);
    expect(markedAsSent(sent)).toBe(true);
    expect(store.get("invoice:inv-1")).not.toHaveProperty("totals");
  });

  it("holds a credit note back until its invoice is in FreeAgent, unless it's sent with the button", async () => {
    const sent = service("-120.0");
    const { ctx, store } = memoryContext({});
    const held =
      "INV-0042 isn't in FreeAgent, so CN-0003 wasn't sent. Send the invoice first, or choose Send to FreeAgent to send the credit note anyway.";
    await expect(
      freeagent.onIssued({ output: CREDIT_NOTE }, ctx),
    ).rejects.toThrow(held);
    expect(sent.length).toBe(0);
    expect(store.get("invoice:cn-1")).toMatchObject({ error: held });

    vi.stubGlobal("adamrms", { invoices_get: async () => CREDIT_NOTE });
    await expect(
      freeagent.sendNow({ record: { uuid: "cn-1" } }, ctx),
    ).resolves.toEqual({ message: "Sent to FreeAgent." });
    expect(store.get("invoice:cn-1")).toMatchObject({ id: "55" });
  });

  it("shows FreeAgent's reason when it refuses, in either shape it answers with", async () => {
    const refuse = (body: unknown, status: number) =>
      network(() => Response.json(body, { status }));
    const { ctx } = memoryContext({});

    refuse({ errors: [{ message: "Reference has already been taken" }] }, 422);
    await expect(freeagent.onIssued({ output: INVOICE }, ctx)).rejects.toThrow(
      "FreeAgent refused the request (422): Reference has already been taken",
    );

    refuse(
      { errors: { error: { message: "Access token not recognised" } } },
      401,
    );
    await expect(freeagent.onIssued({ output: INVOICE }, ctx)).rejects.toThrow(
      "FreeAgent refused the request (401): Access token not recognised",
    );

    refuse({}, 500);
    await expect(freeagent.onIssued({ output: INVOICE }, ctx)).rejects.toThrow(
      "FreeAgent refused the request (500): no reason given",
    );
  });
});
