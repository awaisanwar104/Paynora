import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { EstimateBadge } from "./badge";

export const metadata = { title: "Estimates" };

export default async function EstimatesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const show = ["PENDING", "ACCEPTED", "DECLINED", "INVOICED"].includes(sp.show ?? "") ? (sp.show as "PENDING") : undefined;
  const rows = await db.estimate.findMany({ where: { companyId: ctx.company.id, ...(show ? { status: show } : {}) }, include: { customer: { select: { displayName: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500 });
  const filters: [string, string][] = [["", "All"], ["PENDING", "Pending"], ["ACCEPTED", "Accepted"], ["INVOICED", "Invoiced"], ["DECLINED", "Declined"]];
  return (
    <>
      <PageHeader title="Estimates" description="Quotes for customers. Turn an accepted one into an invoice in one click."
        actions={ctx.can("ledger.post") && <Link href="/sales/estimates/new" className="pn-btn pn-btn-primary">New estimate</Link>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {filters.map(([k, l]) => <Link key={k} href={k ? `/sales/estimates?show=${k}` : "/sales/estimates"} className={`pn-btn pn-btn-sm ${(show ?? "") === k ? "pn-btn-primary" : "pn-btn-secondary"}`}>{l}</Link>)}
      </div>
      {rows.length === 0 ? <EmptyState title="No estimates here">Send a customer a quote before you do the work.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Number</th><th>Customer</th><th>Date</th><th>Expires</th><th>Status</th><th className="pn-num">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/sales/estimates/${r.id}`} className="font-medium text-brand-text hover:underline">{r.number}</Link></td>
                  <td>{r.customer.displayName}</td>
                  <td className="text-muted">{formatDate(r.date)}</td>
                  <td className="text-muted">{r.expiryDate ? formatDate(r.expiryDate) : "—"}</td>
                  <td><EstimateBadge status={r.status} /></td>
                  <td className="pn-num"><Money minor={r.total} currency={r.currency} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
