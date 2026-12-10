import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { EVENT_GROUPS } from "@/lib/integrations/webhooks";
import { PageHeader } from "@/components/page-header";
import { CreateHookForm } from "../integration-forms";

export const metadata = { title: "Webhooks" };

export default async function WebhooksPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("api.manage");
  const hooks = await db.webhookEndpoint.findMany({
    where: { companyId: ctx.company.id },
    include: { deliveries: { orderBy: { createdAt: "desc" }, take: 1 }, _count: { select: { deliveries: { where: { status: "FAILED" } } } } },
    orderBy: { createdAt: "asc" },
  });
  return (
    <>
      <Link href="/settings" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Settings</Link>
      <PageHeader title="Webhooks" description="Tell your other systems the moment something changes in your books. Each event is sent as a signed JSON POST." />
      {sp.deleted && <p className="pn-alert pn-alert-success mb-6" role="status">Webhook removed.</p>}
      {hooks.length > 0 && (
        <div className="pn-card mb-6 overflow-x-auto">
          <table className="pn-table min-w-[640px]">
            <thead><tr><th>Endpoint</th><th>Events</th><th>Last delivery</th><th>Status</th></tr></thead>
            <tbody>{hooks.map((h) => (
              <tr key={h.id}>
                <td><Link href={`/settings/webhooks/${h.id}`} className="font-medium hover:text-brand-text">{h.url}</Link></td>
                <td className="text-muted">{h.events.includes("*") ? "Everything" : `${h.events.length} ${h.events.length === 1 ? "event" : "events"}`}</td>
                <td className="text-muted">{h.deliveries[0] ? `${h.deliveries[0].event} · ${h.deliveries[0].status.toLowerCase()}` : "None yet"}</td>
                <td>{h.isActive ? <span className="pn-badge pn-badge-success">On</span> : <span className="pn-badge pn-badge-neutral">Paused</span>}{h._count.deliveries > 0 && <span className="ml-2 pn-badge pn-badge-danger">{h._count.deliveries} failed</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <h2 className="mb-3 text-[18px]">Add a webhook</h2>
      <CreateHookForm groups={EVENT_GROUPS} />
    </>
  );
}
