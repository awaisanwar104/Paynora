// Password reset by a one-time link (valid 1 hour). The link reaches the person either by email or,
// when email isn't set up, from an owner or admin of their company (see makeResetLinkFor).
import { createHash, randomBytes } from "node:crypto";
import type { Role } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { hashPassword } from "./passwords";
import { LedgerError } from "./ledger/validate";
import { assignableRoles } from "./permissions";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const HOURS = 1;

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters for your password.")
  .max(200)
  .regex(/[a-zA-Z]/, "Your password needs at least one letter.")
  .regex(/[0-9]/, "Your password needs at least one number.");

export async function createReset(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.passwordReset.deleteMany({ where: { OR: [{ userId }, { expiresAt: { lt: new Date() } }] } });
  await db.passwordReset.create({ data: { id: sha256(token), userId, expiresAt: new Date(Date.now() + HOURS * 3_600_000) } });
  return token;
}

/** Who a reset link is for, if it's still good. */
export async function readReset(token: string) {
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(token)) return null;
  const r = await db.passwordReset.findUnique({ where: { id: sha256(token) }, include: { user: { select: { id: true, email: true, name: true } } } });
  return r && !r.usedAt && r.expiresAt > new Date() ? r : null;
}

/** Set the new password, use up the link, and sign the person out everywhere. */
export async function resetPassword(token: string, password: string) {
  const p = passwordSchema.safeParse(password);
  if (!p.success) throw new LedgerError(p.error.issues[0].message);
  const r = await readReset(token);
  if (!r) throw new LedgerError("This link has expired or was already used. Ask for a new one.");
  const used = await db.passwordReset.updateMany({ where: { id: r.id, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count !== 1) throw new LedgerError("This link was already used. Ask for a new one.");
  await db.$transaction([
    db.user.update({ where: { id: r.userId }, data: { passwordHash: await hashPassword(p.data) } }),
    db.session.deleteMany({ where: { userId: r.userId } }),
    db.loginChallenge.deleteMany({ where: { userId: r.userId } }),
    db.passwordReset.deleteMany({ where: { userId: r.userId, id: { not: r.id } } }),
  ]);
  return r.user;
}

/**
 * An owner or admin makes a reset link for a team member, to pass on themselves. Only for someone
 * whose role they could assign, and only when that person belongs to no other company: otherwise
 * the owner of one company could take over a login that also opens another company's books.
 */
export async function makeResetLinkFor(companyId: string, actor: Actor, actorRole: Role, membershipId: string) {
  const m = await db.membership.findFirst({ where: { id: membershipId, companyId }, include: { user: { select: { id: true, email: true } } } });
  if (!m) throw new LedgerError("Team member not found.");
  if (m.userId === actor.userId) throw new LedgerError("To change your own password, log out and use “Forgot password?”.");
  if (!assignableRoles(actorRole).includes(m.role)) throw new LedgerError("You can only make reset links for people whose role you could give.");
  if ((await db.membership.count({ where: { userId: m.userId } })) > 1) {
    throw new LedgerError(`${m.user.email} also belongs to another company, so only they can reset their password (by email, once email is set up).`);
  }
  const token = await createReset(m.userId);
  await audit(db, companyId, actor, { action: "team.reset-link", entityType: "Membership", entityId: m.userId, summary: `Made a password reset link for ${m.user.email}` });
  return { token, email: m.user.email };
}
