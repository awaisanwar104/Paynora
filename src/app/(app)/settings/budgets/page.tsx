import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { EmptyState, Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Budgets" };

export default async function BudgetsPage() {
  const ctx = await requirePermission("ledger.view");
  const budgets = await db.budget.findMany({
    where: { companyId: ctx.company.id }, orderBy: [{ fiscalYear: "desc" }, { name: "asc" }],
    include: { lines: { select: { amount: true, account: { select: { type: true } } } }, class: { select: { name: true } }, location: { select: { name: true } } },
  });
  return (
    <>
      <PageHeader title="Budgets" description="Plan income and spending by month, then compare with what happened in the Budget vs actual report."
        actions={ctx.can("accounts.manage") && <Link href="/settings/budgets/new" className="pn-btn pn-btn-primary">New budget</Link>} />
      {budgets.length === 0 ? <EmptyState title="No budgets yet">Start with last year&apos;s numbers and adjust.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Name</th><th>Fiscal year</th><th>For</th><th className="pn-num">Income</th><th className="pn-num">Expenses</th><th /></tr></thead>
            <tbody>
              {budgets.map((b) => {
                const sum = (t: string) => b.lines.filter((l) => l.account.type === t).reduce((s, l) => s + l.amount, 0n);
                return (
                  <tr key={b.id}>
                    <td><Link href={`/settings/budgets/${b.id}`} className="font-medium text-brand-text hover:underline">{b.name}</Link></td>
                    <td>{b.fiscalYear}</td>
                    <td className="text-muted">{[b.class?.name, b.location?.name].filter(Boolean).join(" · ") || "Whole company"}</td>
                    <td className="pn-num"><Money minor={sum("INCOME")} currency={ctx.company.currency} /></td>
                    <td className="pn-num"><Money minor={sum("EXPENSE")} currency={ctx.company.currency} /></td>
                    <td className="text-right"><Link href={`/reports/budget-vs-actual?budget=${b.id}`} className="text-brand-text hover:underline">Budget vs actual</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
