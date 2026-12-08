import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, parseISODate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "Journal entries" };
const PAGE = 50;

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ q?: string; from?: string; to?: string; page?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.JournalEntryWhereInput = { companyId: ctx.company.id };
  const from = parseISODate(sp.from), to = parseISODate(sp.to);
  if (from || to) where.date = { ...(from && { gte: from }), ...(to && { lte: to }) };
  const q = sp.q?.trim();
  if (q) {
    const n = Number(q.replace("#", ""));
    where.OR = [
      { memo: { contains: q, mode: "insensitive" } },
      { reference: { contains: q, mode: "insensitive" } },
      { lines: { some: { account: { name: { contains: q, mode: "insensitive" } } } } },
      ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : []),
    ];
  }
  const [entries, count] = await Promise.all([
    db.journalEntry.findMany({
      where,
      orderBy: [{ date: "desc" }, { number: "desc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { lines: { include: { account: { select: { name: true } } }, orderBy: { position: "asc" } } },
    }),
    db.journalEntry.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const qs = (p: number) => "?" + new URLSearchParams({ ...(sp.q && { q: sp.q }), ...(sp.from && { from: sp.from }), ...(sp.to && { to: sp.to }), page: String(p) });

  return (
    <>
      <PageHeader
        title="Journal entries"
        description={`${count} ${count === 1 ? "entry" : "entries"}`}
        actions={ctx.can("ledger.post") && <Link href="/journal/new" className="pn-btn pn-btn-primary">New journal entry</Link>}
      />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="pn-label" htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={sp.q} placeholder="Memo, reference, account or #number" className="pn-input w-[300px]" />
        </div>
        <div>
          <label className="pn-label" htmlFor="from">From</label>
          <input id="from" name="from" type="date" defaultValue={sp.from} className="pn-input" />
        </div>
        <div>
          <label className="pn-label" htmlFor="to">To</label>
          <input id="to" name="to" type="date" defaultValue={sp.to} className="pn-input" />
        </div>
        <button className="pn-btn pn-btn-secondary">Apply</button>
        {(sp.q || sp.from || sp.to) && <Link href="/journal" className="pn-btn pn-btn-ghost">Clear</Link>}
      </form>
      {entries.length === 0 ? (
        <EmptyState title={q || from || to ? "No entries match" : "No journal entries yet"}>
          {ctx.can("ledger.post") && !q && <Link href="/journal/new" className="pn-btn pn-btn-primary mt-4">Post your first entry</Link>}
        </EmptyState>
      ) : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead>
              <tr><th className="w-20">No.</th><th className="w-32">Date</th><th>Memo</th><th>Accounts</th><th>Status</th><th className="pn-num">Amount</th></tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const total = e.lines.reduce((s, l) => s + l.debit, 0n);
                const names = [...new Set(e.lines.map((l) => l.account.name))];
                return (
                  <tr key={e.id}>
                    <td><Link href={`/journal/${e.id}`} className="font-mono text-[13px] text-brand-text hover:underline">#{e.number}</Link></td>
                    <td className="whitespace-nowrap">{formatDate(e.date)}</td>
                    <td className="max-w-[260px] truncate"><Link href={`/journal/${e.id}`} className="font-medium hover:text-brand-text">{e.memo || "—"}</Link></td>
                    <td className="max-w-[280px] truncate text-muted">{names.slice(0, 3).join(", ")}{names.length > 3 ? ` +${names.length - 3}` : ""}</td>
                    <td>
                      {e.status === "REVERSED" ? <span className="pn-badge pn-badge-neutral">Reversed</span>
                        : e.reversalOfId ? <span className="pn-badge pn-badge-warning">Reversal</span>
                        : <span className="pn-badge pn-badge-success">Posted</span>}
                    </td>
                    <td className="pn-num font-medium">{formatAmount(total, cur, { symbol: true })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-end gap-2" aria-label="Pagination">
          {page > 1 && <Link className="pn-btn pn-btn-secondary pn-btn-sm" href={qs(page - 1)}>Previous</Link>}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages && <Link className="pn-btn pn-btn-secondary pn-btn-sm" href={qs(page + 1)}>Next</Link>}
        </nav>
      )}
    </>
  );
}
