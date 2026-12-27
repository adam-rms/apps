// Fixtures for the accounting Apps' tests (apps/xero, apps/quickbooks, apps/freeagent). They run
// each App's handlers here, with AdamRMS's \`ctx\` and the network replaced. AdamRMS fills the
// \`{{connection.*}}\` placeholders in for real, on the way out; here they're sent as they are.
import { afterEach, vi } from "vitest";

/** An issued invoice, as invoices.issue returns it, with two VAT rates. */
export const INVOICE = {
  uuid: "inv-1",
  kind: "INVOICE",
  status: "ISSUED",
  number: "INV-0042",
  project: { uuid: "p-1", number: 12, name: "Summer festival" },
  client: { uuid: "c-1", name: "Riverside Events Ltd" },
  billing: {
    clientUUID: "c-1",
    clientName: "Riverside Events Ltd",
    contactName: null,
    address: null,
  },
  credits: null,
  issuedAt: "2026-12-01T10:00:00.000Z",
  dueAt: "2026-12-31T10:00:00.000Z",
  reference: "PO-881",
  currency: "GBP",
  taxName: "VAT",
  net: 130050,
  tax: 25010,
  gross: 155060,
  taxByRate: [
    {
      taxRateUUID: "t-20",
      name: "Standard",
      rateBp: 2000,
      net: 125050,
      tax: 25010,
    },
    { taxRateUUID: null, name: "", rateBp: 0, net: 5000, tax: 0 },
  ],
};

export const CREDIT_NOTE = {
  ...INVOICE,
  uuid: "cn-1",
  kind: "CREDIT_NOTE",
  number: "CN-0003",
  credits: { uuid: "inv-1", number: "INV-0042" },
  net: -10000,
  tax: -2000,
  gross: -12000,
  taxByRate: [
    {
      taxRateUUID: "t-20",
      name: "Standard",
      rateBp: 2000,
      net: -10000,
      tax: -2000,
    },
  ],
};

export function memoryContext(settings: Record<string, unknown>) {
  const store = new Map<string, unknown>();
  return {
    store,
    ctx: {
      settings,
      storage: {
        get: async (key: string) => store.get(key),
        put: async (key: string, value: unknown) => void store.set(key, value),
        delete: async (key: string) => void store.delete(key),
        list: async () => ({ keys: [...store.keys()] }),
      },
    },
  };
}

export interface SentRequest {
  method: string;
  url: string;
  authorization: string | null;
  tenant: string | null;
  body: string | null;
}

/** Replaces fetch with `answer`, and records what was sent. A Response is answered as it is. */
export function network(answer: (request: SentRequest) => unknown) {
  const sent: SentRequest[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const request = {
      method: init.method ?? "GET",
      url,
      authorization: new Headers(init.headers).get("authorization"),
      tenant: new Headers(init.headers).get("xero-tenant-id"),
      body: typeof init.body === "string" ? init.body : null,
    };
    sent.push(request);
    const body = answer(request);
    return body instanceof Response ? body : Response.json(body);
  });
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});
