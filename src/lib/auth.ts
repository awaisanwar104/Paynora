import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { can, type Permission } from "./permissions";

const COOKIE = "pn_session";
const SESSION_DAYS = 30;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

let dummyHash: string | undefined;
/** Compare against a throwaway hash so a login for an unknown email takes as long as a real one. */
export async function burnPasswordCheck(password: string) {
  dummyHash ??= await bcrypt.hash("paynora-timing-equalizer", 12);
  await bcrypt.compare(password, dummyHash);
}

export async function createSession(userId: string, companyId?: string | null) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.session.create({ data: { id: sha256(token), userId, companyId: companyId ?? null, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: sha256(token) } });
  jar.delete(COOKIE);
}

/** The current session with its user, or null. Cached per request. */
export const getSession = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: sha256(token) },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return session;
});

export async function requireUser() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

export async function setActiveCompany(companyId: string) {
  const s = await requireUser();
  const m = await db.membership.findUnique({ where: { userId_companyId: { userId: s.userId, companyId } } });
  if (!m) throw new Error("You're not a member of that company.");
  await db.session.update({ where: { id: s.id }, data: { companyId } });
}

export interface CompanyContext {
  session: NonNullable<Awaited<ReturnType<typeof getSession>>>;
  user: { id: string; email: string; name: string };
  company: NonNullable<Awaited<ReturnType<typeof db.company.findUnique>>>;
  role: Role;
  actor: { userId: string; userName: string };
  can: (p: Permission) => boolean;
}

/** The signed-in user, their active company and role. Redirects when missing or not allowed. */
export const requireCompany = cache(async (): Promise<CompanyContext> => {
  const session = await requireUser();
  let membership = session.companyId
    ? await db.membership.findUnique({
        where: { userId_companyId: { userId: session.userId, companyId: session.companyId } },
        include: { company: true },
      })
    : null;
  if (!membership) {
    membership = await db.membership.findFirst({
      where: { userId: session.userId },
      include: { company: true },
      orderBy: { createdAt: "asc" },
    });
    if (!membership) redirect("/onboarding");
    await db.session.update({ where: { id: session.id }, data: { companyId: membership.companyId } });
  }
  const role = membership.role;
  return {
    session,
    user: session.user,
    company: membership.company,
    role,
    actor: { userId: session.user.id, userName: session.user.name },
    can: (p) => can(role, p),
  };
});

export async function requirePermission(p: Permission) {
  const ctx = await requireCompany();
  if (!ctx.can(p)) redirect("/dashboard?denied=" + encodeURIComponent(p));
  return ctx;
}

// --- very small login throttle (per process). Real rate limiting comes with Redis in Part 4.
const attempts = new Map<string, { n: number; until: number }>();
export function loginThrottled(key: string): boolean {
  const a = attempts.get(key);
  return !!a && a.n >= 5 && a.until > Date.now();
}
export function recordLoginFailure(key: string) {
  const a = attempts.get(key);
  const n = a && a.until > Date.now() ? a.n + 1 : 1;
  attempts.set(key, { n, until: Date.now() + 15 * 60_000 });
}
export function clearLoginFailures(key: string) {
  attempts.delete(key);
}
