import Link from "next/link";
import { formatAmount } from "@/lib/money";

export function ReportShell({ title, subtitle, company, children, controls }: { title: string; subtitle: string; company: string; children: React.ReactNode; controls: React.ReactNode }) {
  return (
    <>
      <Link href="/reports" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3 print:hidden">← Reports</Link>
      <form className="mb-6 flex flex-wrap items-end gap-3 print:hidden">{controls}<button className="pn-btn pn-btn-secondary">Run report</button></form>
      <article className="pn-card mx-auto max-w-[880px] p-10">
        <header className="mb-8 text-center">
          <div className="text-muted font-medium">{company}</div>
          <h1 className="mt-1 text-[28px] leading-[38px]">{title}</h1>
          <div className="mt-1 text-muted">{subtitle}</div>
        </header>
        {children}
      </article>
    </>
  );
}

export function Section({ title, rows, total, totalLabel, currency }: {
  title: string;
  rows: { id: string; code: string; name: string; balance: bigint }[];
  total: bigint;
  totalLabel: string;
  currency: string;
}) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 border-b border-line pb-2 text-[16px] leading-[24px]">{title}</h2>
      {rows.length === 0 && <p className="py-2 text-muted">None</p>}
      {rows.map((r) => (
        <div key={r.id} className="flex justify-between py-1.5 pl-4">
          {r.code ? (
            <Link href={`/accounts/${r.id}`} className="hover:text-brand-text">
              <span className="font-mono text-[12px] text-muted">{r.code}</span> {r.name}
            </Link>
          ) : (
            <span className="italic">{r.name}</span>
          )}
          <span className="tabular-nums">{formatAmount(r.balance, currency)}</span>
        </div>
      ))}
      <Line label={totalLabel} value={total} currency={currency} strong />
    </section>
  );
}

export function Line({ label, value, currency, strong, big }: { label: string; value: bigint; currency: string; strong?: boolean; big?: boolean }) {
  return (
    <div className={`flex justify-between py-2 ${strong ? "border-t border-line font-semibold" : "pl-4"} ${big ? "border-t-2 text-[16px]" : ""}`}>
      <span>{label}</span>
      <span className={`tabular-nums ${value < 0n ? "text-danger" : ""}`}>{formatAmount(value, currency, { symbol: strong })}</span>
    </div>
  );
}
