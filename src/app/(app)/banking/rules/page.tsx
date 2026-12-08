import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "Bank rules" };

const DIR = { OUT: "Money out", IN: "Money in", ANY: "Either way" };

export default async function RulesPage({ searchParams }: { searchParams: Promise<{ saved?: string; deleted?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const rules = await db.bankRule.findMany({
    where: { companyId: ctx.company.id },
    include: { category: { select: { code: true, name: true } }, bankAccount: { select: { name: true } }, _count: { select: { transactions: true } } },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
  });
  return (
    <>
      <PageHeader title="Bank rules" description="Tell Paynora how to categorize lines it sees again and again."
        actions={ctx.can("ledger.post") && <Link href="/banking/rules/new" className="pn-btn pn-btn-primary">New rule</Link>} />
      {sp.saved && <p className="pn-alert pn-alert-success mb-6" role="status">Rule saved. Lines waiting for review were checked against it.</p>}
      {sp.deleted && <p className="pn-alert pn-alert-success mb-6" role="status">Rule deleted.</p>}
      {rules.length === 0 ? (
        <EmptyState title="No rules yet">Even without rules, Paynora suggests categories: it learns from the lines you add and knows common merchants. Rules make it certain.</EmptyState>
      ) : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Order</th><th>When the description contains</th><th>Money</th><th>Account</th><th>Categorize as</th><th>Auto-add</th><th className="pn-num">Used</th></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} className={r.isActive ? "" : "opacity-60"}>
                  <td className="text-muted">{r.priority}</td>
                  <td>
                    <Link href={`/banking/rules/${r.id}`} className="font-medium text-brand-text hover:underline">&ldquo;{r.contains}&rdquo;</Link>
                    {r.name !== r.contains && <span className="ml-2 text-muted">{r.name}</span>}
                    {(r.amountMin != null || r.amountMax != null) && <span className="block text-[12px] text-muted">amount {r.amountMin != null ? `from ${formatAmount(r.amountMin, cur)}` : ""} {r.amountMax != null ? `to ${formatAmount(r.amountMax, cur)}` : ""}</span>}
                  </td>
                  <td className="text-muted">{DIR[r.direction]}</td>
                  <td className="text-muted">{r.bankAccount?.name ?? "Any"}</td>
                  <td>{r.category.code} {r.category.name}{r.payee && <span className="block text-[12px] text-muted">payee: {r.payee}</span>}</td>
                  <td>{r.autoAdd ? <span className="pn-badge pn-badge-success">Yes</span> : <span className="text-muted">No</span>}</td>
                  <td className="pn-num">{r._count.transactions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
