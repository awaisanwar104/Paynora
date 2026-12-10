import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Credit notes" };

export default async function CreditsPage() {
  const ctx = await requirePermission("ledger.view");
  const rows = await db.creditNote.findMany({ where: { companyId: ctx.company.id }, include: { customer: { select: { displayName: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500 });
  return (
    <>
      <PageHeader title="Credit notes" description="Money you owe customers back. Apply it to their invoices or refund it."
        actions={ctx.can("ledger.post") && <Link href="/sales/credits/new" className="pn-btn pn-btn-primary">New credit note</Link>} />
      {rows.length === 0 ? <EmptyState title="No credit notes yet">Issue one for a return, a discount after the fact, or a billing mistake.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Number</th><th>Customer</th><th>Date</th><th>Status</th><th className="pn-num">Total</th><th className="pn-num">Unused</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.status === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/sales/credits/${r.id}`} className="font-medium text-brand-text hover:underline">{r.number}</Link></td>
                  <td>{r.customer.displayName}</td>
                  <td className="text-muted">{formatDate(r.date)}</td>
                  <td>{r.status === "VOID" ? <span className="pn-badge pn-badge-neutral">Void</span> : r.amountUsed >= r.total ? <span className="pn-badge pn-badge-success">Used</span> : r.amountUsed > 0n ? <span className="pn-badge pn-badge-warning">Partly used</span> : <span className="pn-badge pn-badge-info">Available</span>}</td>
                  <td className="pn-num"><Money minor={r.total} currency={r.currency} /></td>
                  <td className="pn-num">{r.status === "VOID" ? "" : <Money minor={r.total - r.amountUsed} currency={r.currency} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
