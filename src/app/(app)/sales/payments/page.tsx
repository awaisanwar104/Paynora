import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";

export const metadata = { title: "Payments" };

export default async function PaymentsPage() {
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const rows = await db.payment.findMany({
    where: { companyId: ctx.company.id },
    include: { customer: { select: { displayName: true } }, depositAccount: { select: { name: true } }, applications: { include: { invoice: { select: { number: true } } } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 500,
  });
  return (
    <>
      <PageHeader title="Payments received" description="Money customers paid you, and the invoices it settled."
        actions={ctx.can("ledger.post") && <Link href="/sales/payments/new" className="pn-btn pn-btn-primary">Receive payment</Link>} />
      {rows.length === 0 ? <EmptyState title="No payments yet">When a customer pays an invoice, record it here.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Date</th><th>Customer</th><th>Invoices</th><th>Deposited to</th><th>Status</th><th className="pn-num">Amount</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className={p.status === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/sales/payments/${p.id}`} className="font-medium text-brand-text hover:underline">{formatDate(p.date)}</Link></td>
                  <td>{p.customer.displayName}</td>
                  <td className="text-muted">{p.applications.map((a) => a.invoice.number).join(", ")}</td>
                  <td className="text-muted">{p.depositAccount.name}</td>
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
