import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Vendor credits" };

export default async function VendorCreditsPage() {
  const ctx = await requirePermission("ledger.view");
  const rows = await db.vendorCredit.findMany({ where: { companyId: ctx.company.id }, include: { vendor: { select: { displayName: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500 });
  return (
    <>
      <PageHeader title="Vendor credits" description="Credits vendors owe you. Use them against their bills, or record the refund when it arrives."
        actions={ctx.can("ledger.post") && <Link href="/expenses/credits/new" className="pn-btn pn-btn-primary">New vendor credit</Link>} />
      {rows.length === 0 ? <EmptyState title="No vendor credits yet">Record one when a vendor credits you for a return or an overcharge.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Vendor</th><th>Reference</th><th>Date</th><th>Status</th><th className="pn-num">Total</th><th className="pn-num">Unused</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.status === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/expenses/credits/${r.id}`} className="font-medium text-brand-text hover:underline">{r.vendor.displayName}</Link></td>
                  <td className="text-muted">{r.reference}</td>
                  <td className="text-muted">{formatDate(r.date)}</td>
                  <td>{r.status === "VOID" ? <span className="pn-badge pn-badge-neutral">Void</span> : r.amountUsed >= r.total ? <span className="pn-badge pn-badge-success">Used</span> : <span className="pn-badge pn-badge-info">Available</span>}</td>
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
