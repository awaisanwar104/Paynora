import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";

export const metadata = { title: "Bill payments" };

export default async function BillPaymentsPage() {
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const rows = await db.billPayment.findMany({
    where: { companyId: ctx.company.id },
    include: { vendor: { select: { displayName: true } }, paymentAccount: { select: { name: true } }, applications: true },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 500,
  });
  return (
    <>
      <PageHeader title="Bill payments" description="Money you paid vendors against their bills."
        actions={ctx.can("ledger.post") && <Link href="/expenses/pay/new" className="pn-btn pn-btn-primary">Pay bills</Link>} />
      {rows.length === 0 ? <EmptyState title="No bill payments yet">Pay a vendor&apos;s open bills from here.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Date</th><th>Vendor</th><th>Bills</th><th>Paid from</th><th>Status</th><th className="pn-num">Amount</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className={p.status === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/expenses/payments/${p.id}`} className="font-medium text-brand-text hover:underline">{formatDate(p.date)}</Link></td>
                  <td>{p.vendor.displayName}</td>
                  <td className="text-muted">{p.applications.length}</td>
                  <td className="text-muted">{p.paymentAccount.name}</td>
                  <td><PostedBadge status={p.status} /></td>
                  <td className="pn-num"><Money minor={p.amount} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
