// Outgoing webhooks. Every change the audit log records can be sent to the company's endpoints.
// Deliveries are written to an outbox in the same transaction as the change, so a change that
// rolls back never sends anything, and they are sent once the transaction has committed.
import { createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { after } from "next/server";
import { db, type Tx } from "../db";
import { audit, toJson, type Actor } from "../audit";
import { LedgerError } from "../ledger/validate";

export const MAX_ATTEMPTS = 5;

/** Events people usually want, grouped for the settings screen. Any audit action can be subscribed to. */
export const EVENT_GROUPS: { label: string; events: string[] }[] = [
  { label: "Sales", events: ["invoice.create", "invoice.void", "payment.create", "payment.void", "customer.create", "customer.update"] },
  { label: "Expenses", events: ["bill.create", "bill.void", "billpayment.create", "expense.create", "expense.void", "vendor.create"] },
  { label: "Banking", events: ["bank.import", "bank.add", "bank.match", "reconcile.finish"] },
  { label: "Payroll", events: ["payrun.create", "payrun.void", "employee.create"] },
  { label: "Projects and time", events: ["project.create", "time.create"] },
  { label: "Ledger", events: ["journal.create", "journal.reverse", "account.create"] },
];

export function subscribes(events: string[], event: string) {
  return events.includes("*") || events.includes(event);
}

/** Write a delivery for each active endpoint that wants this event. Called from audit(), inside the change's transaction. */
export async function enqueueWebhooks(tx: Tx, companyId: string, event: string, data: unknown) {
  const endpoints = await tx.webhookEndpoint.findMany({ where: { companyId, isActive: true }, select: { id: true, events: true } });
  const wanted = endpoints.filter((e) => subscribes(e.events, event));
  if (wanted.length === 0) return false;
  const createdAt = new Date().toISOString();
  await tx.webhookDelivery.createMany({
    data: wanted.map((e) => ({ endpointId: e.id, event, payload: toJson({ event, createdAt, companyId, data }) })),
  });
  return true;
}

/** `Paynora-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">` */
export function signature(secret: string, body: string, timestamp: number) {
  return `t=${timestamp},v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

// ---------------------------------------------------------------- URL safety

function privateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

const allowPrivate = () => process.env.WEBHOOKS_ALLOW_PRIVATE === "1";

/** Only public https addresses (http and local addresses are allowed when WEBHOOKS_ALLOW_PRIVATE=1, for development). */
export function checkUrlShape(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new LedgerError("Enter a full web address, like https://example.com/hooks/paynora.");
  }
  if (url.protocol !== "https:" && !(allowPrivate() && url.protocol === "http:")) throw new LedgerError("Webhook addresses must start with https://.");
  if (url.username || url.password) throw new LedgerError("Don't put a username or password in the address.");
  if (!allowPrivate() && (url.hostname === "localhost" || (isIP(url.hostname) && privateAddress(url.hostname)))) {
    throw new LedgerError("Webhooks can only be sent to public addresses.");
  }
  return url;
}

/** Checked again at send time, after DNS, so a name can't later point at an internal address. */
async function assertPublic(url: URL) {
  if (allowPrivate()) return;
  const addrs = isIP(url.hostname) ? [{ address: url.hostname }] : await lookup(url.hostname, { all: true });
  if (addrs.length === 0 || addrs.some((a) => privateAddress(a.address))) throw new Error("address is not public");
}

// ---------------------------------------------------------------- endpoints

export async function createEndpoint(companyId: string, actor: Actor, input: { url: string; events: string[] }) {
  const url = checkUrlShape(input.url).toString();
  const events = [...new Set(input.events.map((e) => e.trim()).filter(Boolean))];
  if (events.length === 0) throw new LedgerError("Choose at least one event.");
  if (events.some((e) => e !== "*" && !/^[a-z]+(\.[a-z]+)+$/.test(e))) throw new LedgerError("Event names look like invoice.create.");
  return db.$transaction(async (tx) => {
    if ((await tx.webhookEndpoint.count({ where: { companyId } })) >= 10) throw new LedgerError("A company can have up to 10 webhook endpoints.");
    const secret = "whsec_" + randomBytes(24).toString("base64url");
    const ep = await tx.webhookEndpoint.create({ data: { companyId, url, secret, events } });
    await audit(tx, companyId, actor, { action: "webhook.create", entityType: "WebhookEndpoint", entityId: ep.id, summary: `Added webhook ${url}`, after: { url, events } });
    return ep;
  });
}

export async function setEndpointActive(companyId: string, actor: Actor, id: string, isActive: boolean) {
  return db.$transaction(async (tx) => {
    const ep = await tx.webhookEndpoint.findFirst({ where: { id, companyId } });
    if (!ep) throw new LedgerError("Webhook not found.");
    await tx.webhookEndpoint.update({ where: { id }, data: { isActive } });
    await audit(tx, companyId, actor, { action: isActive ? "webhook.enable" : "webhook.disable", entityType: "WebhookEndpoint", entityId: id, summary: `${isActive ? "Turned on" : "Paused"} webhook ${ep.url}` });
  });
}

export async function deleteEndpoint(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const ep = await tx.webhookEndpoint.findFirst({ where: { id, companyId } });
    if (!ep) throw new LedgerError("Webhook not found.");
    await tx.webhookEndpoint.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "webhook.delete", entityType: "WebhookEndpoint", entityId: id, summary: `Removed webhook ${ep.url}`, before: { url: ep.url, events: ep.events } });
  });
}

/** Queue a test event for one endpoint and send it now. */
export async function sendTest(companyId: string, id: string) {
  const ep = await db.webhookEndpoint.findFirst({ where: { id, companyId } });
  if (!ep) throw new LedgerError("Webhook not found.");
  const d = await db.webhookDelivery.create({
    data: { endpointId: ep.id, event: "ping", payload: toJson({ event: "ping", createdAt: new Date().toISOString(), companyId, data: { message: "Test event from Paynora" } }) },
  });
  return deliver(d.id);
}

export async function retryDelivery(companyId: string, id: string) {
  const d = await db.webhookDelivery.findFirst({ where: { id, endpoint: { companyId } } });
  if (!d) throw new LedgerError("Delivery not found.");
  await db.webhookDelivery.update({ where: { id }, data: { status: "PENDING", attempts: 0, lastTriedAt: null } });
  return deliver(id);
}

// ---------------------------------------------------------------- sending

/** Wait before retry n: 1, 2, 4, 8 minutes. */
function backoffMs(attempts: number) {
  return 60_000 * 2 ** Math.max(0, attempts - 1);
}

/**
 * Send one delivery. Claims it first so two senders never post the same delivery at once.
 * Returns the updated delivery.
 */
export async function deliver(id: string, fetcher: typeof fetch = fetch) {
  const now = new Date();
  const claim = await db.webhookDelivery.updateMany({
    where: { id, status: "PENDING", OR: [{ lastTriedAt: null }, { lastTriedAt: { lt: new Date(now.getTime() - 30_000) } }] },
    data: { lastTriedAt: now, attempts: { increment: 1 } },
  });
  const d = await db.webhookDelivery.findUniqueOrThrow({ where: { id }, include: { endpoint: true } });
  if (claim.count === 0) return d;
  const body = JSON.stringify({ id: d.id, ...(d.payload as object) });
  let responseCode: number | null = null;
  let error: string | null = null;
  try {
    const url = new URL(d.endpoint.url);
    await assertPublic(url);
    const res = await fetcher(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Paynora-Webhooks/1.0",
        "paynora-event": d.event,
        "paynora-delivery": d.id,
        "paynora-signature": signature(d.endpoint.secret, body, Math.floor(Date.now() / 1000)),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    responseCode = res.status;
    if (!res.ok) error = `The endpoint answered ${res.status}.`;
  } catch (e) {
    error = e instanceof Error ? `Couldn't reach the endpoint: ${e.message}` : "Couldn't reach the endpoint.";
  }
  const ok = error === null;
  return db.webhookDelivery.update({
    where: { id },
    data: { status: ok ? "SUCCEEDED" : d.attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING", responseCode, error },
    include: { endpoint: true },
  });
}

/** Send what's waiting: new deliveries, and failed ones whose retry time has come. */
export async function dispatchPending(companyId?: string, fetcher: typeof fetch = fetch) {
  const pending = await db.webhookDelivery.findMany({
    where: { status: "PENDING", ...(companyId ? { endpoint: { companyId } } : {}) },
    orderBy: { createdAt: "asc" },
    take: 25,
  });
  const now = Date.now();
  const due = pending.filter((d) => !d.lastTriedAt || now - d.lastTriedAt.getTime() >= backoffMs(d.attempts));
  for (const d of due) await deliver(d.id, fetcher);
  return due.length;
}

/** After the current request has answered, send the company's waiting deliveries. No-op outside a request. */
export function dispatchAfterResponse(companyId: string) {
  try {
    after(() => dispatchPending(companyId).catch(() => undefined));
  } catch {
    // Not inside a request (scripts and tests): deliveries stay queued.
  }
}
