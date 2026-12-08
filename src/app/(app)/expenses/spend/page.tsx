import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";

export const metadata = { title: "Expenses" };

export default async function ExpensesPage() {
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const rows = await db.expense.findMany({
    where: { companyId: ctx.company.id },
    include: { vendor: { select: { displayName: true } }, paymentAccount: { select: { name: true } }, lines: { include: { account: { select: { name: true } } }, orderBy: { position: "asc" } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 500,
  });
  const month = new Date(); month.setUTCDate(1);
  const thisMonth = rows.filter((r) => r.status === "POSTED" && r.date >= new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1))).reduce((s, r) => s + r.total, 0n);
  return (
    <>
      <PageHeader title="Expenses" description="Spending paid on the spot: card, cash or bank."
        actions={ctx.can("ledger.post") && <Link href="/expenses/spend/new" className="pn-btn pn-btn-primary">New expense</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="pn-card p-5"><p className="text-[13px] font-medium text-muted">Spent this month</p><p className="mt-1 text-[26px] font-semibold leading-[34px]"><Money minor={thisMonth} currency={cur} /></p></div>
      </div>
      {rows.length === 0 ? <EmptyState title="No expenses yet">Record a receipt or card charge and pick what it was for.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Date</th><th>Payee</th><th>Category</th><th>Paid from</th><th>Status</th><th className="pn-num">Amount</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.status === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/expenses/spend/${r.id}`} className="font-medium text-brand-text hover:underline">{formatDate(r.date)}</Link></td>
                  <td>{r.vendor?.displayName ?? <span className="text-muted">—</span>}</td>
                  <td className="text-muted">{[...new Set(r.lines.map((l) => l.account.name))].join(", ")}</td>
                  <td className="text-muted">{r.paymentAccount.name}</td>
                  <td><PostedBadge status={r.status} /></td>
                  <td className="pn-num"><Money minor={r.total} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
