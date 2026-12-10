"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  burnPasswordCheck,
  clearLoginFailures,
  createSession,
  destroySession,
  hashPassword,
  loginThrottled,
  recordLoginFailure,
  verifyPassword,
} from "@/lib/auth";
import type { FormState } from "@/components/form";
import { keepValues } from "@/lib/keep-values";
import { cookies } from "next/headers";
import { checkSecondFactor, createChallenge, finishChallenge, readChallenge } from "@/lib/two-factor";

const signupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z
    .string()
    .min(10, "Use at least 10 characters for your password.")
    .max(200)
    .regex(/[a-zA-Z]/, "Your password needs at least one letter.")
    .regex(/[0-9]/, "Your password needs at least one number."),
});

export const signupAction = keepValues(async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password } = parsed.data;
  if (await db.user.findUnique({ where: { email } })) {
    return { error: "An account with that email already exists. Log in instead." };
  }
  const user = await db.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  const companyId = await acceptPendingInvites(user.id, email);
  await createSession(user.id, companyId);
  redirect(companyId ? "/dashboard" : "/onboarding");
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const loginAction = keepValues(async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;
  if (loginThrottled(email)) return { error: "Too many attempts. Wait 15 minutes and try again." };
  const user = await db.user.findUnique({ where: { email } });
  // Always run bcrypt so response time doesn't reveal whether the email exists.
  const ok = user ? await verifyPassword(password, user.passwordHash) : (await burnPasswordCheck(password), false);
  if (!user || !ok) {
    recordLoginFailure(email);
    return { error: "That email and password don't match." };
  }
  clearLoginFailures(email);
  if (user.totpEnabledAt) {
    // Password checked; now ask for the code from their phone before opening a session.
    (await cookies()).set(CHALLENGE_COOKIE, await createChallenge(user.id), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
    redirect("/login/verify");
  }
  await finishLogin(user.id, email);
});

const CHALLENGE_COOKIE = "pn_login_challenge";

async function finishLogin(userId: string, email: string): Promise<never> {
  const companyId = await acceptPendingInvites(userId, email);
  await createSession(userId, companyId);
  const hasCompany = companyId || (await db.membership.count({ where: { userId } })) > 0;
  redirect(hasCompany ? "/dashboard" : "/onboarding");
}

export async function verifyLoginAction(_: FormState, form: FormData): Promise<FormState> {
  const jar = await cookies();
  const token = jar.get(CHALLENGE_COOKIE)?.value;
  const challenge = token ? await readChallenge(token) : null;
  if (!token || !challenge) {
    jar.delete(CHALLENGE_COOKIE);
    return { error: "This sign-in has expired or had too many wrong codes. Log in again." };
  }
  const how = await checkSecondFactor(challenge.userId, String(form.get("code") ?? ""));
  if (!how) return { error: "That code didn't work. Try the newest code from your app, or a recovery code." };
  await finishChallenge(token);
  jar.delete(CHALLENGE_COOKIE);
  await finishLogin(challenge.userId, challenge.user.email);
  return {};
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

/** Turn any invites for this email into memberships. Returns the first company joined. */
async function acceptPendingInvites(userId: string, email: string): Promise<string | null> {
  const invites = await db.invite.findMany({ where: { email, acceptedAt: null } });
  let first: string | null = null;
  for (const inv of invites) {
    await db.$transaction([
      db.membership.upsert({
        where: { userId_companyId: { userId, companyId: inv.companyId } },
        create: { userId, companyId: inv.companyId, role: inv.role },
        update: {},
      }),
      db.invite.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } }),
      db.auditLog.create({
        data: {
          companyId: inv.companyId,
          userId,
          userName: email,
          action: "team.join",
          entityType: "Membership",
          entityId: userId,
          summary: `${email} accepted an invite as ${inv.role.toLowerCase().replace("_", "-")}`,
        },
      }),
    ]);
    first ??= inv.companyId;
  }
  return first;
}
