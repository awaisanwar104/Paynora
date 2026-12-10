import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { formatDate, isoDate, parseISODate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { customerStatement } from "@/lib/documents/sales-more";
import { PrintButton } from "../../../../reports/[kind]/print-button";

export const metadata = { title: "Customer statement" };

export default async function StatementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const to = parseISODate(sp.to) ?? new Date();
  const from = parseISODate(sp.from) ?? new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 2, 1));
  const st = await customerStatement(ctx.company.id, id, from, to);
  if (!st) notFound();
  const m = (v: bigint) => formatAmount(v, st.currency, { symbol: true });
  const today = new Date();
  return (
    <>
      <Link href={`/sales/customers/${id}`} className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3 print:hidden">← {st.customer.displayName}</Link>
      <form className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <div><label className="pn-label" htmlFor="from">From</label><input className="pn-input" type="date" id="from" name="from" defaultValue={isoDate(st.from)} /></div>
        <div><label className="pn-label" htmlFor="to">To</label><input className="pn-input" type="date" id="to" name="to" defaultValue={isoDate(st.to)} /></div>
        <button className="pn-btn pn-btn-primary">Update</button>
        <PrintButton />
      </form>
      <article className="pn-card bg-surface p-10 text-[14px] leading-[22px] print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <p className="text-[22px] font-semibold">{ctx.company.name}</p>
          <div className="text-right">
            <p className="text-[28px] font-semibold uppercase leading-[34px] tracking-wide text-brand-text">Statement</p>
            <p className="text-muted">{formatDate(st.from)} to {formatDate(st.to)}</p>
          </div>
        </header>
        <section className="mt-8 flex flex-wrap justify-between gap-6">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Statement for</p>
            <p className="font-medium">{st.customer.displayName}</p>
            {st.customer.billingAddress && <p className="whitespace-pre-line">{st.customer.billingAddress}</p>}
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1 self-start text-right">
            <dt className="text-muted">Balance due</dt><dd className="text-[18px] font-semibold">{m(st.closing)}</dd>
            <dt className="text-muted">Currency</dt><dd>{st.currency}</dd>
          </dl>
        </section>
        <table className="mt-8 w-full border-collapse">
          <thead>
            <tr className="border-b-2 border-ink text-left text-[12px] uppercase tracking-wide text-muted">
              <th className="py-2 pr-3 font-semibold">Date</th><th className="py-2 pr-3 font-semibold">Activity</th>
              <th className="py-2 pr-3 text-right font-semibold">Charges</th><th className="py-2 pr-3 text-right font-semibold">Credits</th><th className="py-2 text-right font-semibold">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line"><td className="py-2 pr-3">{formatDate(st.from)}</td><td className="py-2 pr-3 text-muted">Balance brought forward</td><td /><td /><td className="py-2 text-right tabular-nums">{m(st.opening)}</td></tr>
            {st.lines.map((l, i) => (
              <tr key={i} className="border-b border-line">
                <td className="py-2 pr-3">{formatDate(l.date)}</td>
                <td className="py-2 pr-3"><Link href={l.href} className="hover:underline print:no-underline">{l.kind} {l.number}</Link></td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.charge ? formatAmount(l.charge, st.currency) : ""}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.credit ? formatAmount(l.credit, st.currency) : ""}</td>
                <td className="py-2 text-right tabular-nums">{formatAmount(l.balance, st.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {st.open.length > 0 && (
          <section className="mt-8">
            <h2 className="text-[14px] font-semibold uppercase tracking-wide text-muted">Open invoices</h2>
            <table className="mt-2 w-full border-collapse">
              <tbody>
                {st.open.map((o) => (
                  <tr key={o.id} className="border-b border-line">
                    <td className="py-2 pr-3">{o.number}</td><td className="py-2 pr-3 text-muted">Due {formatDate(o.dueDate)}{o.dueDate < today ? " · overdue" : ""}</td>
                    <td className="py-2 text-right tabular-nums">{m(o.open)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <p className="mt-8 border-t border-line pt-4 text-right text-[18px] font-semibold">Amount due: {m(st.closing)}</p>
      </article>
    </>
  );
}
