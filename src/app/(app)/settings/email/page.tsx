import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailProvider } from "@/lib/email/send";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { replyToAction, testEmailAction } from "../books-actions";

export const metadata = { title: "Email" };

const STATUS: Record<string, [string, string]> = { SENT: ["Sent", "text-success"], LOGGED: ["Not sent (email off)", "text-muted"], FAILED: ["Failed", "text-danger"], QUEUED: ["Sending", "text-muted"] };

export default async function EmailPage() {
  const ctx = await requirePermission("company.manage");
  const provider = emailProvider();
  const messages = await db.emailMessage.findMany({ where: { companyId: ctx.company.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return (
    <>
      <PageHeader title="Email" description="Invoices, reminders, statements and invites that Paynora emails for you." />
      <div className="grid max-w-[900px] gap-6">
        <section className="pn-card p-6">
          <h2 className="mb-1 text-[20px] leading-[30px]">Sending</h2>
          {provider ? (
            <p className="mb-4"><span className="text-success">On</span>, through {provider === "resend" ? "Resend" : "Postmark"}, from <code className="font-mono text-[13px]">{process.env.EMAIL_FROM}</code>.</p>
          ) : (
            <div className="mb-4 grid gap-2 text-[14px]">
              <p><span className="font-semibold text-warning">Off.</span> Nothing is emailed yet. Each message is saved below, and the screen that sends it shows a link you can pass on yourself.</p>
              <p className="text-muted">To switch it on, whoever runs this Paynora server adds an email service&apos;s key in the hosting settings: <code className="font-mono">RESEND_API_KEY</code> or <code className="font-mono">POSTMARK_SERVER_TOKEN</code>, plus <code className="font-mono">EMAIL_FROM</code> (an address on a domain verified with that service).</p>
            </div>
          )}
          <ActionForm action={testEmailAction} button={`Send a test to ${ctx.user.email}`} inline />
        </section>
        <section className="pn-card p-6">
          <h2 className="mb-1 text-[20px] leading-[30px]">Replies</h2>
          <p className="mb-3 text-[14px] text-muted">When a customer replies to an invoice or statement, where should it go? Blank means the person who sent it.</p>
          <ActionForm action={replyToAction} button="Save" inline>
            <div><label className="pn-label" htmlFor="replyTo">Reply-to address</label><input className="pn-input w-[300px]" id="replyTo" name="replyTo" type="email" defaultValue={ctx.company.replyToEmail ?? ""} placeholder="billing@yourcompany.com" /></div>
          </ActionForm>
        </section>
        <section className="pn-card overflow-hidden">
          <h2 className="p-6 pb-3 text-[20px] leading-[30px]">Email log</h2>
          {messages.length === 0 ? <p className="px-6 pb-6 text-muted">Nothing yet.</p> : (
            <ul className="divide-y divide-line">
              {messages.map((m) => {
                const [label, tone] = STATUS[m.status] ?? [m.status, "text-muted"];
                return (
                  <li key={m.id} className="px-6 py-3">
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2">
                        <span><span className="font-medium">{m.subject}</span> <span className="text-muted">to {m.toEmail}</span></span>
                        <span className={`text-[13px] ${tone}`}>{label} · {m.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span>
                      </summary>
                      {m.error && <p className="mt-2 text-[13px] text-danger">{m.error}</p>}
                      <pre className="mt-2 whitespace-pre-wrap break-words rounded-md bg-sunken p-3 font-sans text-[13px]">{m.text}</pre>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
