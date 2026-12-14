import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { docState, type DocState } from "@/lib/documents/calc";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/docs/status";

export const metadata = { title: "Invoices" };

const FILTERS: { key: string; label: string; states: DocState[] }[] = [
  { key: "all", label: "All", states: ["OPEN", "PARTIAL", "OVERDUE", "PAID", "VOID"] },
  { key: "unpaid", label: "Unpaid", states: ["OPEN", "PARTIAL", "OVERDUE"] },
  { key: "overdue", label: "Overdue", states: ["OVERDUE"] },
  { key: "paid", label: "Paid", states: ["PAID"] },
];

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const today = new Date();
  const q = sp.q?.trim();
  const all = await db.invoice.findMany({
    where: {
      companyId: ctx.company.id,
      ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { customer: { displayName: { contains: q, mode: "insensitive" } } }] } : {}),
    },
    include: { customer: { select: { displayName: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 500,
  });
  const rows = all.map((i) => ({ ...i, state: docState(i, today) }));
  const filter = FILTERS.find((f) => f.key === sp.show) ?? FILTERS[0];
  const shown = rows.filter((r) => filter.states.includes(r.state));
  const unpaid = rows.filter((r) => ["OPEN", "PARTIAL", "OVERDUE"].includes(r.state));
  const overdue = rows.filter((r) => r.state === "OVERDUE");
  const due = (r: { total: bigint; amountPaid: bigint }) => r.total - r.amountPaid;
  const homeDue = (r: { homeTotal: bigint; homePaid: bigint }) => r.homeTotal - r.homePaid;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const paid30 = await db.payment.aggregate({ where: { companyId: ctx.company.id, status: "POSTED", date: { gte: since } }, _sum: { homeAmount: true } });

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Bill customers and track what you're owed."
        actions={ctx.can("ledger.post") && (
          <>
            <Link href="/sales/payments/new" className="pn-btn pn-btn-secondary">Receive payment</Link>
            <Link href="/sales/invoices/new" className="pn-btn pn-btn-primary">New invoice</Link>
          </>
        )}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Summary label="Unpaid" value={unpaid.reduce((s, r) => s + homeDue(r), 0n)} cur={cur} note={`${unpaid.length} invoice${unpaid.length === 1 ? "" : "s"}`} />
        <Summary label="Overdue" value={overdue.reduce((s, r) => s + homeDue(r), 0n)} cur={cur} note={`${overdue.length} invoice${overdue.length === 1 ? "" : "s"}`} danger={overdue.length > 0} />
        <Summary label="Paid in the last 30 days" value={paid30._sum.homeAmount ?? 0n} cur={cur} note="Customer payments received" />
      </div>
      <form className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/sales?show=${f.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`pn-btn pn-btn-sm ${f.key === filter.key ? "pn-btn-primary" : "pn-btn-secondary"}`}>
            {f.label}
          </Link>
        ))}
        <input type="hidden" name="show" value={filter.key} />
        <input name="q" defaultValue={q} placeholder="Search number or customer" className="pn-input ml-auto max-w-[260px]" aria-label="Search invoices" />
      </form>
      {shown.length === 0 ? (
        <EmptyState title={rows.length === 0 ? "No invoices yet" : "Nothing here"}>
          {rows.length === 0 && <>Create your first invoice. It posts to your books automatically.{ctx.can("ledger.post") && <div className="mt-4"><Link href="/sales/invoices/new" className="pn-btn pn-btn-primary">New invoice</Link></div>}</>}
        </EmptyState>
      ) : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead>
              <tr><th>Number</th><th>Customer</th><th>Date</th><th>Due</th><th>Status</th><th className="pn-num">Total</th><th className="pn-num">Balance due</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={r.state === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/sales/invoices/${r.id}`} className="font-medium text-brand-text hover:underline">{r.number}</Link></td>
                  <td>{r.customer.displayName}</td>
                  <td className="text-muted">{formatDate(r.date)}</td>
                  <td className="text-muted">{formatDate(r.dueDate)}</td>
                  <td><StatusBadge state={r.state} /></td>
                  <td className="pn-num"><Money minor={r.total} currency={r.currency} /></td>
                  <td className="pn-num">{r.state === "VOID" ? "" : <Money minor={due(r)} currency={r.currency} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Summary({ label, value, cur, note, danger }: { label: string; value: bigint; cur: string; note: string; danger?: boolean }) {
  return (
    <div className="pn-card p-5">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className={`mt-1 text-[26px] font-semibold leading-[34px] ${danger ? "text-danger" : ""}`}><Money minor={value} currency={cur} /></p>
      <p className="mt-1 text-[13px] text-muted">{note}</p>
    </div>
  );
}
