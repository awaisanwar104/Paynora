// Keys for the public API. The full key is shown once; only its SHA-256 hash is stored.
import { createHash, randomBytes } from "node:crypto";
import type { ApiScope } from "@prisma/client";
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { LedgerError } from "../ledger/validate";

const PREFIX = "pnk_";

export function hashKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

export async function createApiKey(companyId: string, actor: Actor, input: { name: string; scope: ApiScope }) {
  const name = input.name.trim();
  if (!name) throw new LedgerError("Give the key a name, like the app that will use it.");
  const key = PREFIX + randomBytes(30).toString("base64url");
  const record = await db.$transaction(async (tx) => {
    if ((await tx.apiKey.count({ where: { companyId, revokedAt: null } })) >= 20) throw new LedgerError("A company can have up to 20 active keys. Revoke one first.");
    const k = await tx.apiKey.create({
      data: { companyId, name, scope: input.scope, prefix: key.slice(0, PREFIX.length + 6), hash: hashKey(key), createdById: actor.userId, createdByName: actor.userName },
    });
    await audit(tx, companyId, actor, { action: "apikey.create", entityType: "ApiKey", entityId: k.id, summary: `Created API key "${name}" (${input.scope === "WRITE" ? "read and write" : "read only"})` });
    return k;
  });
  return { key, record };
}

export async function revokeApiKey(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const k = await tx.apiKey.findFirst({ where: { id, companyId } });
    if (!k) throw new LedgerError("Key not found.");
    if (k.revokedAt) throw new LedgerError("This key is already revoked.");
    await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(tx, companyId, actor, { action: "apikey.revoke", entityType: "ApiKey", entityId: id, summary: `Revoked API key "${k.name}"` });
  });
}

export interface ApiCaller {
  keyId: string;
  companyId: string;
  scope: ApiScope;
  actor: Actor;
}

/** Find the caller for an `Authorization: Bearer pnk_…` header, or null. */
export async function authenticateKey(header: string | null): Promise<ApiCaller | null> {
  const m = /^Bearer\s+(pnk_[A-Za-z0-9_-]{20,80})$/.exec(header?.trim() ?? "");
  if (!m) return null;
  const k = await db.apiKey.findUnique({ where: { hash: hashKey(m[1]) } });
  if (!k || k.revokedAt) return null;
  // The key acts for whoever created it, but only while they're still a member of the company.
  const member = await db.membership.findUnique({ where: { userId_companyId: { userId: k.createdById, companyId: k.companyId } }, select: { role: true } });
  if (!member) return null;
  if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60_000) {
    await db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } });
  }
  const readOnlyRole = member.role === "READ_ONLY";
  return {
    keyId: k.id,
    companyId: k.companyId,
    scope: readOnlyRole ? "READ" : k.scope,
    actor: { userId: k.createdById, userName: `${k.createdByName} (API key "${k.name}")` },
  };
}

// ---------------------------------------------------------------- rate limit (per server instance)

const windows = new Map<string, { start: number; n: number }>();
export const RATE_LIMIT = 120; // requests per minute per key

export function rateLimited(keyId: string, now = Date.now()): { limited: boolean; remaining: number; reset: number } {
  const w = windows.get(keyId);
  if (!w || now - w.start >= 60_000) {
    windows.set(keyId, { start: now, n: 1 });
    return { limited: false, remaining: RATE_LIMIT - 1, reset: Math.ceil((now + 60_000) / 1000) };
  }
  w.n++;
  return { limited: w.n > RATE_LIMIT, remaining: Math.max(0, RATE_LIMIT - w.n), reset: Math.ceil((w.start + 60_000) / 1000) };
}
