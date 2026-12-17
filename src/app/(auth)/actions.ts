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
import { appUrl } from "@/lib/app-url";
import { emailProvider, sendEmail } from "@/lib/email/send";
import { render } from "@/lib/email/templates";
import { createReset, resetPassword } from "@/lib/password-reset";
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

// ---------------------------------------------------------------- forgotten passwords

export async function forgotPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address.", values: { email } };
  if (!emailProvider()) {
    return { error: "Email isn't set up on this Paynora server yet, so we can't send you a link. Ask an owner or admin of your company to make you a reset link (Settings → Team).", values: { email } };
  }
  const key = `reset:${email}`;
  if (loginThrottled(key)) return { error: "Too many requests. Wait 15 minutes and try again." };
  recordLoginFailure(key); // counts requests, so one address can't be flooded with emails
  const user = await db.user.findUnique({ where: { email } });
  if (user) {
    const link = `${await appUrl()}/reset-password?token=${await createReset(user.id)}`;
    const body = render({
      heading: "Reset your Paynora password",
      paragraphs: [`Hi ${user.name.split(" ")[0]},`, "Someone (hopefully you) asked to reset the password for this Paynora account. The link works once, for the next hour.", "If you didn't ask, ignore this email: your password stays the same."],
      button: { label: "Choose a new password", url: link },
    });
    await sendEmail({ kind: "password-reset", to: email, subject: "Reset your Paynora password", ...body, entityType: "User", entityId: user.id }).catch(() => undefined);
  }
  // Same answer either way, so this page can't be used to find out who has an account.
  return { ok: `If ${email} has a Paynora account, we've emailed it a link. Check your inbox (and spam).` };
}

export async function resetPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords don't match." };
  try {
    await resetPassword(String(form.get("token") ?? ""), password);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong." };
  }
  redirect("/login?reset=1");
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
