import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createCompany } from "@/lib/ledger/service";
import { saveCustomer } from "@/lib/documents/service";
import { saveExchangeRate } from "@/lib/currencies/service";
import { fetchRates, refreshRates, type Fetch } from "@/lib/currencies/auto";
import { formatFxRate, invertQuote } from "@/lib/fx";
import { resetDb } from "./reset";

let companyId: string;
let actor: { userId: string; userName: string };

beforeAll(async () => {
  await resetDb();
  const user = await db.user.create({ data: { email: "p6@paynora.test", name: "Pat", passwordHash: "x" } });
  actor = { userId: user.id, userName: user.name };
  companyId = (await createCompany(actor, { name: "Six Co", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" })).id;
  await saveCustomer(companyId, actor, { displayName: "Berlin GmbH", currency: "EUR" });
  await saveCustomer(companyId, actor, { displayName: "Karachi Traders", currency: "PKR" });
});
afterAll(async () => db.$disconnect());

/** A fake network: answers the two rate services with fixed numbers and records the calls. */
function fakeFetch(calls: string[], opts: { fail?: boolean } = {}): Fetch {
  return async (url) => {
    calls.push(url);
    if (opts.fail) return new Response("down", { status: 503 });
    if (url.includes("frankfurter")) return Response.json({ amount: 1, base: "USD", date: "2026-12-11", rates: { EUR: 0.9234 } });
    if (url.includes("er-api")) return Response.json({ result: "success", base_code: "USD", time_last_update_unix: 1_765_411_200, rates: { EUR: 0.93, PKR: 280.5 } });
    return new Response("?", { status: 404 });
  };
}

describe("automatic exchange rates", () => {
  it("turns a service quote into home per foreign unit without floats", () => {
    expect(formatFxRate(invertQuote(0.8))).toBe("1.25");
    expect(formatFxRate(invertQuote("0.9234"))).toBe("1.0829543");
    expect(formatFxRate(invertQuote(280.5))).toBe("0.00356506");
    expect(() => invertQuote("0")).toThrow();
  });

  it("uses ECB rates where published and the open service for the rest", async () => {
    const calls: string[] = [];
    const q = await fetchRates("USD", ["EUR", "PKR", "USD"], fakeFetch(calls));
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("base=USD&symbols=EUR");
    expect(q.EUR).toEqual({ rate: 108295430n, date: "2026-12-11", source: "ecb" });
    expect(q.PKR.source).toBe("er-api");
    expect(q.USD).toBeUndefined();
  });

  it("saves fetched rates but never replaces one typed for the same day", async () => {
    await saveExchangeRate(companyId, actor, { currency: "EUR", date: new Date("2026-12-11"), rate: 110000000n });
    const r = await refreshRates(companyId, actor, fakeFetch([]));
    expect(r.kept).toEqual(["EUR"]);
    expect(r.saved).toEqual(["PKR 0.00356506"]);
    const eur = await db.exchangeRate.findFirstOrThrow({ where: { companyId, currency: "EUR" } });
    expect(eur.rate).toBe(110000000n);
    expect(eur.source).toBe("manual");
    const pkr = await db.exchangeRate.findFirstOrThrow({ where: { companyId, currency: "PKR" } });
    expect(pkr.source).toBe("er-api");
  });

  it("explains a service failure instead of saving anything", async () => {
    await expect(refreshRates(companyId, actor, fakeFetch([], { fail: true }))).rejects.toThrow(/Couldn't get rates right now/);
  });
});

// ---------------------------------------------------------------- email

import { emailOutcome, emailProvider, sendEmail } from "@/lib/email/send";
import { render } from "@/lib/email/templates";

describe("email", () => {
  const msg = () => ({ companyId, kind: "test" as const, to: "client@example.com", subject: "Hi", text: "Hello", fromName: "Six Co" });

  it("only logs the message when no provider is set", async () => {
    expect(emailProvider({ RESEND_API_KEY: "k" } as unknown as NodeJS.ProcessEnv)).toBeNull(); // needs EMAIL_FROM too
    const calls: string[] = [];
    const r = await sendEmail(msg(), async (u) => { calls.push(u); return new Response("{}"); }, {} as unknown as NodeJS.ProcessEnv);
    expect(r.status).toBe("LOGGED");
    expect(calls).toHaveLength(0);
    expect(emailOutcome(r, "client@example.com", "https://x/portal/abc")).toContain("https://x/portal/abc");
  });

  it("sends through Resend with the company name in the From header", async () => {
    let body: Record<string, unknown> = {};
    let auth = "";
    const r = await sendEmail(msg(), async (u, init) => {
      expect(u).toBe("https://api.resend.com/emails");
      auth = String((init?.headers as Record<string, string>).authorization);
      body = JSON.parse(String(init?.body));
      return Response.json({ id: "re_1" });
    }, { RESEND_API_KEY: "key", EMAIL_FROM: "billing@example.com" } as unknown as NodeJS.ProcessEnv);
    expect(r.status).toBe("SENT");
    expect(auth).toBe("Bearer key");
    expect(body.from).toBe("Six Co via Paynora <billing@example.com>");
    const row = await db.emailMessage.findUniqueOrThrow({ where: { id: r.id } });
    expect(row).toMatchObject({ status: "SENT", provider: "resend", providerId: "re_1" });
  });

  it("records a provider failure instead of throwing", async () => {
    const r = await sendEmail(msg(), async () => Response.json({ ErrorCode: 300, Message: "Invalid email" }, { status: 422 }),
      { POSTMARK_SERVER_TOKEN: "t", EMAIL_FROM: "billing@example.com" } as unknown as NodeJS.ProcessEnv);
    expect(r.status).toBe("FAILED");
    const row = await db.emailMessage.findUniqueOrThrow({ where: { id: r.id } });
    expect(row.error).toBe("Invalid email");
  });

  it("refuses a bad address and escapes HTML in templates", async () => {
    await expect(sendEmail({ ...msg(), to: "nope" }, fetch, {} as unknown as NodeJS.ProcessEnv)).rejects.toThrow(/isn't an email/);
    const { html, text } = render({ heading: "<b>Hi</b>", paragraphs: ["a & b"] });
    expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
    expect(html).toContain("a &amp; b");
    expect(text).toContain("a & b");
  });
});

// ---------------------------------------------------------------- password reset

import { createReset, makeResetLinkFor, readReset, resetPassword } from "@/lib/password-reset";
import { verifyPassword } from "@/lib/passwords";

describe("password reset", () => {
  it("works once, signs the person out and then stops working", async () => {
    const u = await db.user.create({ data: { email: "reset@paynora.test", name: "Robin", passwordHash: "x" } });
    await db.session.create({ data: { id: "s-reset", userId: u.id, expiresAt: new Date(Date.now() + 1e7) } });
    const token = await createReset(u.id);
    expect((await readReset(token))?.user.email).toBe("reset@paynora.test");
    await expect(resetPassword(token, "short")).rejects.toThrow(/10 characters/);
    await resetPassword(token, "new-password-123");
    const after = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(await verifyPassword("new-password-123", after.passwordHash)).toBe(true);
    expect(await db.session.count({ where: { userId: u.id } })).toBe(0);
    await expect(resetPassword(token, "another-pass-456")).rejects.toThrow(/expired or was already used/);
  });

  it("refuses an expired link", async () => {
    const u = await db.user.findUniqueOrThrow({ where: { email: "reset@paynora.test" } });
    const token = await createReset(u.id);
    await db.passwordReset.updateMany({ where: { userId: u.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await readReset(token)).toBeNull();
  });

  it("lets an owner make a link only for members they manage who belong nowhere else", async () => {
    const u = await db.user.findUniqueOrThrow({ where: { email: "reset@paynora.test" } });
    const m = await db.membership.create({ data: { companyId, userId: u.id, role: "STANDARD" } });
    const own = await db.membership.findFirstOrThrow({ where: { companyId, userId: actor.userId } });
    await expect(makeResetLinkFor(companyId, actor, "OWNER", own.id)).rejects.toThrow(/your own password/);
    const { token, email } = await makeResetLinkFor(companyId, actor, "OWNER", m.id);
    expect(email).toBe("reset@paynora.test");
    expect(await readReset(token)).not.toBeNull();
    expect(await db.auditLog.count({ where: { companyId, action: "team.reset-link" } })).toBe(1);

    const other = (await createCompany({ userId: u.id, userName: "Robin" }, { name: "Robin's Own", currency: "USD", fiscalYearStartMonth: 1, country: "US", industry: "Services" })).id;
    expect(other).toBeTruthy();
    await expect(makeResetLinkFor(companyId, actor, "OWNER", m.id)).rejects.toThrow(/also belongs to another company/);
  });
});

// ---------------------------------------------------------------- customer link

import { portalCustomer, setPortal } from "@/lib/portal";

describe("customer link", () => {
  it("turns on, replaces and turns off a customer's private link", async () => {
    const c = await db.customer.findFirstOrThrow({ where: { companyId, displayName: "Berlin GmbH" } });
    const t1 = (await setPortal(companyId, actor, c.id, "on"))!;
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(await setPortal(companyId, actor, c.id, "on")).toBe(t1); // already on: same link
    expect((await portalCustomer(t1))?.id).toBe(c.id);
    const t2 = (await setPortal(companyId, actor, c.id, "new"))!;
    expect(t2).not.toBe(t1);
    expect(await portalCustomer(t1)).toBeNull();
    await setPortal(companyId, actor, c.id, "off");
    expect(await portalCustomer(t2)).toBeNull();
    expect(await portalCustomer("../../etc")).toBeNull();
  });
});

// ---------------------------------------------------------------- attachments

import { addAttachment, deleteAttachment, listAttachments } from "@/lib/attachments";
import { postJournalEntry } from "@/lib/ledger/service";

describe("attachments", () => {
  it("attaches files to a journal entry in this company only, within limits", async () => {
    const [cash, equity] = await Promise.all(["1010", "3000"].map((code) => db.account.findFirstOrThrow({ where: { companyId, code } })));
    const entry = await postJournalEntry(companyId, actor, { date: new Date("2026-12-01"), lines: [{ accountId: cash.id, debit: 100n, credit: 0n }, { accountId: equity.id, debit: 0n, credit: 100n }] });
    const other = await db.company.findFirstOrThrow({ where: { name: "Robin's Own" } });
    const bytes = new TextEncoder().encode("%PDF-1.4 hello");
    {
      const a = await addAttachment(companyId, actor, "journal", entry.id, { name: "contract.pdf", type: "application/pdf", bytes });
      expect((await listAttachments(companyId, "journal", entry.id)).map((x) => x.fileName)).toEqual(["contract.pdf"]);
      await expect(addAttachment(companyId, actor, "journal", entry.id, { name: "x.exe", type: "application/x-msdownload", bytes })).rejects.toThrow(/Attach a PDF/);
      await expect(addAttachment(companyId, actor, "journal", entry.id, { name: "big.pdf", type: "application/pdf", bytes: new Uint8Array(5 * 1024 * 1024 + 1) })).rejects.toThrow(/5 MB/);
      await expect(deleteAttachment(other.id, actor, a.id)).rejects.toThrow(/not found/);
      await deleteAttachment(companyId, actor, a.id);
      expect(await listAttachments(companyId, "journal", entry.id)).toHaveLength(0);
    }
    await expect(addAttachment(other.id, actor, "invoice", "missing", { name: "a.pdf", type: "application/pdf", bytes })).rejects.toThrow(/doesn't exist/);
  });
});
