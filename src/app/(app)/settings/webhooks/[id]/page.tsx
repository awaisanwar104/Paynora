import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { dispatchPending, MAX_ATTEMPTS } from "@/lib/integrations/webhooks";
import { PageHeader } from "@/components/page-header";
import { HookButton, SecretField } from "../../integration-forms";

export const metadata = { title: "Webhook" };

const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export default async function WebhookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("api.manage");
  const hook = await db.webhookEndpoint.findFirst({ where: { id, companyId: ctx.company.id } });
  if (!hook) notFound();
  // Opening the page also sends anything still waiting whose retry time has come.
  await dispatchPending(ctx.company.id);
  const deliveries = await db.webhookDelivery.findMany({ where: { endpointId: id }, orderBy: { createdAt: "desc" }, take: 50 });
  return (
    <>
      <Link href="/settings/webhooks" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Webhooks</Link>
      <PageHeader title={hook.url} description={hook.events.includes("*") ? "Every event" : hook.events.join(", ")} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Webhook added. Send a test event to check your endpoint.</p>}
      <section className="pn-card mb-6 grid gap-4 p-6">
        <div className="flex flex-wrap items-center gap-3">
          {hook.isActive ? <span className="pn-badge pn-badge-success">On</span> : <span className="pn-badge pn-badge-neutral">Paused</span>}
          <HookButton id={hook.id} op="test" label="Send test event" />
          <HookButton id={hook.id} op={hook.isActive ? "pause" : "resume"} label={hook.isActive ? "Pause" : "Turn on"} />
          <HookButton id={hook.id} op="delete" label="Remove" danger confirmText="Remove this webhook? Its delivery history is deleted too." />
        </div>
        <div>
          <p className="mb-2 text-muted">Check each request came from Paynora: the <code className="font-mono">Paynora-Signature</code> header is <code className="font-mono">t=&lt;time&gt;,v1=&lt;HMAC-SHA256 of &quot;time.body&quot; with this secret&gt;</code>.</p>
          <SecretField secret={hook.secret} />
        </div>
      </section>
      <h2 className="mb-3 text-[18px]">Recent deliveries</h2>
      {deliveries.length === 0 ? <p className="text-muted">Nothing sent yet.</p> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table min-w-[720px]">
            <thead><tr><th>When</th><th>Event</th><th>Result</th><th className="pn-num">Tries</th><th /></tr></thead>
            <tbody>{deliveries.map((d) => (
              <tr key={d.id}>
                <td className="text-muted">{when(d.createdAt)}</td>
                <td className="font-mono text-[13px]">{d.event}</td>
                <td>
                  {d.status === "SUCCEEDED" ? <span className="pn-badge pn-badge-success">Delivered {d.responseCode}</span> : d.status === "FAILED" ? <span className="pn-badge pn-badge-danger">Failed</span> : <span className="pn-badge pn-badge-warning">{d.attempts ? "Retrying" : "Waiting"}</span>}
                  {d.error && <span className="ml-2 text-[13px] text-muted">{d.error}</span>}
                </td>
                <td className="pn-num">{d.attempts}/{MAX_ATTEMPTS}</td>
                <td className="text-right">{d.status !== "SUCCEEDED" && <HookButton id={hook.id} op="retry" deliveryId={d.id} label="Retry now" />}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
