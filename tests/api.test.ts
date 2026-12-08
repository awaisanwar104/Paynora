import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { db } from "@/lib/db";
import { createCompany } from "@/lib/ledger/service";
import { saveCustomer } from "@/lib/documents/service";
import { createApiKey, revokeApiKey } from "@/lib/integrations/api-keys";
import { checkUrlShape, createEndpoint, deliver, dispatchPending, signature } from "@/lib/integrations/webhooks";
import * as customers from "@/app/api/v1/customers/route";
import * as invoices from "@/app/api/v1/invoices/route";
import * as invoice from "@/app/api/v1/invoices/[id]/route";
import * as report from "@/app/api/v1/reports/[kind]/route";
import * as entries from "@/app/api/v1/journal-entries/route";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };
let writeKey: string, readKey: string, readKeyId: string;
const acct: Record<string, string> = {};

const params = (p: Record<string, string> = {}) => ({ params: Promise.resolve(p) });
function req(path: string, key: string | null, init: { method?: string; body?: unknown } = {}) {
  return new Request("http://localhost/api/v1/" + path, {
    method: init.method ?? "GET",
    headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "a@paynora.test", name: "Ari", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  companyId = (await createCompany(actor, { name: "API Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" })).id;
  for (const a of await db.account.findMany({ where: { companyId } })) acct[a.code] = a.id;
  writeKey = (await createApiKey(companyId, actor, { name: "Shop", scope: "WRITE" })).key;
  const r = await createApiKey(companyId, actor, { name: "Dashboard", scope: "READ" });
  readKey = r.key;
  readKeyId = r.record.id;
});
afterAll(async () => db.$disconnect());

describe("API keys", () => {
  it("stores only a hash", async () => {
    const keys = await db.apiKey.findMany();
    expect(JSON.stringify(keys)).not.toContain(writeKey);
    expect(writeKey).toMatch(/^pnk_/);
  });

  it("refuses missing and wrong keys", async () => {
    expect((await customers.GET(req("customers", null), params())).status).toBe(401);
    expect((await customers.GET(req("customers", "pnk_" + "x".repeat(40)), params())).status).toBe(401);
  });

  it("lets a read key read but not write", async () => {
    const res = await customers.GET(req("customers", readKey), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("x-ratelimit-limit")).toBe("120");
    expect((await customers.POST(req("customers", readKey, { method: "POST", body: { display_name: "X" } }), params())).status).toBe(403);
  });

  it("stops working once revoked", async () => {
    await revokeApiKey(companyId, actor, readKeyId);
    expect((await customers.GET(req("customers", readKey), params())).status).toBe(401);
  });
});

describe("API resources", () => {
  it("creates and pages customers", async () => {
    const res = await customers.POST(req("customers", writeKey, { method: "POST", body: { display_name: "Acme", email: "ap@acme.test", terms_days: 15 } }), params());
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ object: "customer", display_name: "Acme", terms_days: 15 });
    const dup = await customers.POST(req("customers", writeKey, { method: "POST", body: { display_name: "Acme" } }), params());
    expect(dup.status).toBe(422);
    expect((await dup.json()).error.message).toMatch(/already a customer/);
    await saveCustomer(companyId, actor, { displayName: "Beta" });
    const p1 = await (await customers.GET(req("customers?limit=1", writeKey), params())).json();
    expect(p1.data).toHaveLength(1);
    const p2 = await (await customers.GET(req(`customers?limit=1&cursor=${p1.next_cursor}`, writeKey), params())).json();
    expect(p2.data[0].id).not.toBe(p1.data[0].id);
    expect(p2.next_cursor).toBeNull();
  });

  it("creates an invoice with money as strings and reads it back", async () => {
    const acme = (await db.customer.findFirstOrThrow({ where: { displayName: "Acme" } })).id;
    const res = await invoices.POST(req("invoices", writeKey, { method: "POST", body: { customer_id: acme, date: "2026-11-02", lines: [{ description: "Design", quantity: "2.5", unit_price: "120.00", account_id: acct["4100"] }] } }), params());
    expect(res.status).toBe(201);
    const inv = await res.json();
    expect(inv).toMatchObject({ object: "invoice", total: "300.00", balance_due: "300.00", status: "open", due_date: "2026-11-17" });
    const got = await (await invoice.GET(req(`invoices/${inv.id}`, writeKey), params({ id: inv.id }))).json();
    expect(got.lines[0]).toMatchObject({ quantity: "2.5", amount: "300.00" });
    expect((await invoice.GET(req("invoices/nope", writeKey), params({ id: "nope" }))).status).toBe(404);
    const bad = await invoices.POST(req("invoices", writeKey, { method: "POST", body: { customer_id: acme, date: "2026-11-02", lines: [{ unit_price: "1.234", account_id: acct["4100"] }] } }), params());
    expect(bad.status).toBe(422);
    const audit = await db.auditLog.findFirstOrThrow({ where: { companyId, action: "invoice.create" } });
    expect(audit.userName).toContain('API key "Shop"');
  });

  it("posts balanced journal entries and refuses unbalanced ones", async () => {
    const ok = await entries.POST(req("journal-entries", writeKey, { method: "POST", body: { date: "2026-11-05", memo: "Owner put in cash", lines: [{ account_id: acct["1010"], debit: "1000" }, { account_id: acct["3000"], credit: "1000" }] } }), params());
    expect(ok.status).toBe(201);
    const bad = await entries.POST(req("journal-entries", writeKey, { method: "POST", body: { date: "2026-11-05", lines: [{ account_id: acct["1010"], debit: "10" }, { account_id: acct["3000"], credit: "9" }] } }), params());
    expect(bad.status).toBe(422);
  });

  it("serves reports", async () => {
    const tb = await (await report.GET(req("reports/trial-balance?as_of=2026-12-31", writeKey), params({ kind: "trial-balance" }))).json();
    expect(tb.check.ok).toBe(true);
    expect((await report.GET(req("reports/nope", writeKey), params({ kind: "nope" }))).status).toBe(404);
  });
});

describe("webhooks", () => {
  it("only accepts public https addresses", () => {
    expect(() => checkUrlShape("http://example.com/x")).toThrow(/https/);
    expect(() => checkUrlShape("https://127.0.0.1/x")).toThrow(/public/);
    expect(() => checkUrlShape("https://localhost/x")).toThrow(/public/);
    expect(() => checkUrlShape("https://10.1.2.3/x")).toThrow(/public/);
    expect(checkUrlShape("https://hooks.example.com/paynora").hostname).toBe("hooks.example.com");
  });

  it("queues a delivery with the change and sends it signed", async () => {
    const ep = await createEndpoint(companyId, actor, { url: "https://93.184.216.34/hook", events: ["customer.create"] });
    await saveCustomer(companyId, actor, { displayName: "Gamma" });
    await saveCustomer(companyId, actor, { displayName: "Gamma" }).catch(() => undefined); // rolled back: nothing queued
    const queued = await db.webhookDelivery.findMany({ where: { endpointId: ep.id } });
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ event: "customer.create", status: "PENDING" });

    const seen: { headers: Headers; body: string }[] = [];
    const ok = (async (_u: unknown, init: RequestInit) => {
      seen.push({ headers: new Headers(init.headers), body: String(init.body) });
      return new Response("ok", { status: 200 });
    }) as typeof fetch;
    expect(await dispatchPending(companyId, ok)).toBe(1);
    const d = await db.webhookDelivery.findUniqueOrThrow({ where: { id: queued[0].id } });
    expect(d).toMatchObject({ status: "SUCCEEDED", responseCode: 200, attempts: 1 });
    const { headers, body } = seen[0];
    expect(JSON.parse(body)).toMatchObject({ event: "customer.create", data: { summary: "Added customer Gamma" } });
    const [t, v1] = headers.get("paynora-signature")!.split(",").map((x) => x.split("=")[1]);
    expect(v1).toBe(createHmac("sha256", ep.secret).update(`${t}.${body}`).digest("hex"));
    expect(signature(ep.secret, body, Number(t))).toBe(headers.get("paynora-signature"));
  });

  it("retries failures and gives up after five tries", async () => {
    const ep = await db.webhookEndpoint.findFirstOrThrow();
    const d = await db.webhookDelivery.create({ data: { endpointId: ep.id, event: "x.y", payload: {} } });
    const fail = (async () => new Response("no", { status: 500 })) as typeof fetch;
    for (let i = 1; i <= 5; i++) {
      await db.webhookDelivery.update({ where: { id: d.id }, data: { lastTriedAt: null } }); // skip the wait
      const r = await deliver(d.id, fail);
      expect(r.status).toBe(i < 5 ? "PENDING" : "FAILED");
    }
    expect((await db.webhookDelivery.findUniqueOrThrow({ where: { id: d.id } })).error).toMatch(/500/);
  });
});
