// Customer links: a private, unguessable address where one customer sees their own invoices and
// statement, without an account. Turning it off (or making a new link) stops the old one working.
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { LedgerError } from "./ledger/validate";

const TOKEN = /^[A-Za-z0-9_-]{40,64}$/;

export async function setPortal(companyId: string, actor: Actor, customerId: string, mode: "on" | "new" | "off") {
  const c = await db.customer.findFirst({ where: { id: customerId, companyId } });
  if (!c) throw new LedgerError("Customer not found.");
  if (mode === "on" && c.portalToken) return c.portalToken;
  const token = mode === "off" ? null : randomBytes(32).toString("base64url");
  await db.customer.update({ where: { id: c.id }, data: { portalToken: token } });
  await audit(db, companyId, actor, {
    action: `portal.${mode}`, entityType: "Customer", entityId: c.id,
    summary: mode === "off" ? `Turned off the customer link for ${c.displayName}` : mode === "new" ? `Made a new customer link for ${c.displayName} (the old one stopped working)` : `Turned on the customer link for ${c.displayName}`,
  });
  return token;
}

/** The customer (and company) a link belongs to, or null. */
export async function portalCustomer(token: string) {
  if (!TOKEN.test(token)) return null;
  const c = await db.customer.findUnique({ where: { portalToken: token }, include: { company: true } });
  return c && c.isActive ? c : null;
}

export const portalPath = (token: string) => `/portal/${token}`;
