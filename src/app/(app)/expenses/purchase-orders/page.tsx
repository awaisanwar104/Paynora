import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { PO_BADGE } from "./badge";

export const metadata = { title: "Purchase orders" };


export default async function PurchaseOrdersPage() {
  const ctx = await requirePermission("ledger.view");
  const rows = await db.purchaseOrder.findMany({ where: { companyId: ctx.company.id }, include: { vendor: { select: { displayName: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500 });
  return (
    <>
      <PageHeader title="Purchase orders" description="What you've ordered from vendors. Turn an order into a bill when it arrives."
        actions={ctx.can("ledger.post") && <Link href="/expenses/purchase-orders/new" className="pn-btn pn-btn-primary">New purchase order</Link>} />
      {rows.length === 0 ? <EmptyState title="No purchase orders yet">Send vendors a purchase order so you can check their bill against what you ordered.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Number</th><th>Vendor</th><th>Date</th><th>Expected</th><th>Status</th><th className="pn-num">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/expenses/purchase-orders/${r.id}`} className="font-medium text-brand-text hover:underline">{r.number}</Link></td>
                  <td>{r.vendor.displayName}</td>
                  <td className="text-muted">{formatDate(r.date)}</td>
                  <td className="text-muted">{r.expectedDate ? formatDate(r.expectedDate) : "—"}</td>
                  <td><span className={`pn-badge ${PO_BADGE[r.status][0]}`}>{PO_BADGE[r.status][1]}</span></td>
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
