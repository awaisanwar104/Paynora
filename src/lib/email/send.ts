// Outgoing email. Every message is saved in EmailMessage first, then handed to a provider:
//   RESEND_API_KEY        → Resend (https://resend.com)
//   POSTMARK_SERVER_TOKEN → Postmark (https://postmarkapp.com)
// plus EMAIL_FROM, e.g. "Harbor Goods via Paynora <billing@yourdomain.com>".
// With no provider set, the message is only logged (status LOGGED) so screens can show the link.
import { db } from "../db";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface OutgoingEmail {
  companyId?: string | null;
  kind: "invoice" | "reminder" | "statement" | "invite" | "password-reset" | "test";
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string | null;
  fromName?: string | null;
  entityType?: string;
  entityId?: string;
  sentById?: string | null;
}

export function emailProvider(env: NodeJS.ProcessEnv = process.env): "resend" | "postmark" | null {
  if (!env.EMAIL_FROM) return null;
  if (env.RESEND_API_KEY) return "resend";
  if (env.POSTMARK_SERVER_TOKEN) return "postmark";
  return null;
}

/** "Name <addr>" with the company's name in front when the sender has no display name. */
function fromHeader(from: string, name?: string | null) {
  if (!name || /</.test(from)) return from;
  return `${name.replace(/["<>]/g, "")} via Paynora <${from}>`;
}

const isEmail = (s: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);

export async function sendEmail(m: OutgoingEmail, f: Fetch = fetch, env: NodeJS.ProcessEnv = process.env) {
  const to = m.to.trim();
  if (!isEmail(to)) throw new Error(`"${to}" isn't an email address.`);
  const provider = emailProvider(env);
  const row = await db.emailMessage.create({
    data: {
      companyId: m.companyId ?? null, kind: m.kind, toEmail: to, subject: m.subject, text: m.text, html: m.html ?? null,
      replyTo: m.replyTo ?? null, entityType: m.entityType ?? null, entityId: m.entityId ?? null, sentById: m.sentById ?? null,
      provider: provider ?? "log", status: provider ? "QUEUED" : "LOGGED",
    },
  });
  if (!provider) return { id: row.id, status: "LOGGED" as const };
  const from = fromHeader(env.EMAIL_FROM!, m.fromName);
  try {
    let providerId: string | undefined;
    if (provider === "resend") {
      const r = await f("https://api.resend.com/emails", {
        method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject: m.subject, text: m.text, html: m.html, reply_to: m.replyTo || undefined }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.message || `Resend answered ${r.status}`);
      providerId = j?.id;
    } else {
      const r = await f("https://api.postmarkapp.com/email", {
        method: "POST", headers: { "X-Postmark-Server-Token": env.POSTMARK_SERVER_TOKEN!, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ From: from, To: to, Subject: m.subject, TextBody: m.text, HtmlBody: m.html, ReplyTo: m.replyTo || undefined, MessageStream: "outbound" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || (j?.ErrorCode ?? 0) !== 0) throw new Error(j?.Message || `Postmark answered ${r.status}`);
      providerId = j?.MessageID;
    }
    await db.emailMessage.update({ where: { id: row.id }, data: { status: "SENT", providerId: providerId ?? null, sentAt: new Date() } });
    return { id: row.id, status: "SENT" as const };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await db.emailMessage.update({ where: { id: row.id }, data: { status: "FAILED", error } });
    return { id: row.id, status: "FAILED" as const, error };
  }
}

/** One short sentence for a screen, given what sendEmail returned. */
export function emailOutcome(r: Awaited<ReturnType<typeof sendEmail>>, to: string, link?: string) {
  if (r.status === "SENT") return `Emailed to ${to}.`;
  if (r.status === "FAILED") return `Couldn't email ${to}: ${r.error}${link ? ` You can send this link yourself: ${link}` : ""}`;
  return `Email isn't set up yet, so nothing was sent; it's saved in the email log.${link ? ` Send this link yourself: ${link}` : ""}`;
}
