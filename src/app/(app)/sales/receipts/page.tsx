import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";

export const metadata = { title: "Sales receipts" };

export default async function ReceiptsPage() {
  const ctx = await requirePermission("ledger.view");
  const rows = await db.salesReceipt.findMany({ where: { companyId: ctx.company.id }, include: { customer: { select: { displayName: true } }, depositAccount: { select: { name: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500 });
  return (
    <>
      <PageHeader title="Sales receipts" description="Sales paid on the spot, with no invoice to chase."
        actions={ctx.can("ledger.post") && <Link href="/sales/receipts/new" className="pn-btn pn-btn-primary">New sales receipt</Link>} />
      {rows.length === 0 ? <EmptyState title="No sales receipts yet">Use a sales receipt when the customer pays at the time of sale.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Number</th><th>Customer</th><th>Date</th><th>Deposited to</th><th>Status</th><th className="pn-num">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.status === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/sales/receipts/${r.id}`} className="font-medium text-brand-text hover:underline">{r.number}</Link></td>
                  <td>{r.customer?.displayName ?? <span className="text-muted">Cash sale</span>}</td>
                  <td className="text-muted">{formatDate(r.date)}</td>
                  <td className="text-muted">{r.depositAccount.name}</td>
                  <td><PostedBadge status={r.status} /></td>
                  <td className="pn-num"><Money minor={r.total} currency={ctx.company.currency} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
