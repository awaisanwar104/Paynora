import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { docState, type DocState } from "@/lib/documents/calc";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/docs/status";

export const metadata = { title: "Bills" };

const FILTERS: { key: string; label: string; states: DocState[] }[] = [
  { key: "unpaid", label: "Unpaid", states: ["OPEN", "PARTIAL", "OVERDUE"] },
  { key: "overdue", label: "Overdue", states: ["OVERDUE"] },
  { key: "paid", label: "Paid", states: ["PAID"] },
  { key: "all", label: "All", states: ["OPEN", "PARTIAL", "OVERDUE", "PAID", "VOID"] },
];

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const today = new Date();
  const all = await db.bill.findMany({
    where: { companyId: ctx.company.id },
    include: { vendor: { select: { displayName: true } } },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    take: 500,
  });
  const rows = all.map((b) => ({ ...b, state: docState(b, today) }));
  const filter = FILTERS.find((f) => f.key === sp.show) ?? FILTERS[0];
  const shown = rows.filter((r) => filter.states.includes(r.state));
  const sum = (s: DocState[]) => rows.filter((r) => s.includes(r.state)).reduce((t, r) => t + r.homeTotal - r.homePaid, 0n);
  const dueSoon = rows.filter((r) => ["OPEN", "PARTIAL"].includes(r.state) && r.dueDate.getTime() - today.getTime() < 7 * 86_400_000).reduce((t, r) => t + r.homeTotal - r.homePaid, 0n);
  const canPost = ctx.can("ledger.post");
  return (
    <>
      <PageHeader
        title="Bills"
        description="What you owe vendors, and when it's due."
        actions={canPost && (
          <>
            <Link href="/expenses/pay/new" className="pn-btn pn-btn-secondary">Pay bills</Link>
            <Link href="/expenses/bills/new" className="pn-btn pn-btn-primary">New bill</Link>
          </>
        )}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card label="Unpaid" value={sum(["OPEN", "PARTIAL", "OVERDUE"])} cur={cur} />
        <Card label="Overdue" value={sum(["OVERDUE"])} cur={cur} danger />
        <Card label="Due in the next 7 days" value={dueSoon} cur={cur} />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/expenses?show=${f.key}`} className={`pn-btn pn-btn-sm ${f.key === filter.key ? "pn-btn-primary" : "pn-btn-secondary"}`}>{f.label}</Link>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState title={rows.length === 0 ? "No bills yet" : "Nothing here"}>
          {rows.length === 0 && <>Enter a bill when a vendor sends you one, then pay it when it&apos;s due.{canPost && <div className="mt-4"><Link href="/expenses/bills/new" className="pn-btn pn-btn-primary">New bill</Link></div>}</>}
        </EmptyState>
      ) : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Vendor</th><th>Bill no.</th><th>Date</th><th>Due</th><th>Status</th><th className="pn-num">Total</th><th className="pn-num">Open</th><th /></tr></thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id} className={b.state === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/expenses/bills/${b.id}`} className="font-medium text-brand-text hover:underline">{b.vendor.displayName}</Link></td>
                  <td className="text-muted">{b.billNumber}</td>
                  <td className="text-muted">{formatDate(b.date)}</td>
                  <td className="text-muted">{formatDate(b.dueDate)}</td>
                  <td><StatusBadge state={b.state} /></td>
                  <td className="pn-num"><Money minor={b.total} currency={b.currency} /></td>
                  <td className="pn-num">{b.state === "VOID" ? "" : <Money minor={b.total - b.amountPaid} currency={b.currency} />}</td>
                  <td className="text-right">{canPost && ["OPEN", "PARTIAL", "OVERDUE"].includes(b.state) && <Link href={`/expenses/pay/new?vendor=${b.vendorId}&bill=${b.id}`} className="pn-btn pn-btn-ghost pn-btn-sm">Pay</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Card({ label, value, cur, danger }: { label: string; value: bigint; cur: string; danger?: boolean }) {
  return (
    <div className="pn-card p-5">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className={`mt-1 text-[26px] font-semibold leading-[34px] ${danger && value > 0n ? "text-danger" : ""}`}><Money minor={value} currency={cur} /></p>
    </div>
  );
}
