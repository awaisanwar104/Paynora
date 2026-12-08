import Link from "next/link";
import { formatAmount } from "@/lib/money";
import type { Report } from "@/lib/reports/build";

/** Render any report table: a label column, then one column per value. */
export function ReportView({ report, company, currency }: { report: Report; company: string; currency: string }) {
  const wide = report.columns.length > 3;
  return (
    <article className={`pn-card mx-auto p-8 print:border-0 print:p-0 print:shadow-none ${wide ? "max-w-none" : "max-w-[880px]"}`}>
      <header className="mb-6 text-center">
        <div className="font-medium text-muted">{company}</div>
        <h1 className="mt-1 text-[28px] leading-[38px]">{report.title}</h1>
        <div className="mt-1 text-muted">{report.subtitle}</div>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr className="border-b-2 border-ink text-[12px] uppercase tracking-wide text-muted">
              <th className="py-2 pr-4 text-left font-semibold" />
              {report.columns.map((c) => <th key={c} className="whitespace-nowrap py-2 pl-4 text-right font-semibold">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {report.rows.length === 0 && <tr><td colSpan={report.columns.length + 1} className="py-6 text-center text-muted">Nothing in this period.</td></tr>}
            {report.rows.map((r, i) => {
              const cls = r.kind === "section" ? "pt-5 pb-1 font-semibold text-[15px]" : r.kind === "total" ? "border-t border-line font-semibold" : r.kind === "grand" ? "border-t-2 border-ink font-semibold text-[15px]" : "";
              return (
                <tr key={i} className={r.kind === "total" || r.kind === "grand" ? "" : "hover:bg-sunken/60"}>
                  <td className={`py-1.5 pr-4 ${cls} ${r.indent ? "pl-4" : ""}`}>
                    {r.href ? <Link href={r.href} className="hover:text-brand-text">{r.label}</Link> : r.label}
                  </td>
                  {r.cells.map((c, j) => (
                    <td key={j} className={`whitespace-nowrap py-1.5 pl-4 text-right tabular-nums ${cls} ${typeof c === "bigint" && c < 0n ? "text-danger" : ""} ${typeof c === "string" ? "text-muted" : ""}`}>
                      {c === null ? "" : typeof c === "bigint" ? formatAmount(c, currency, { symbol: r.kind === "grand" }) : c}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {report.check && (
        <p className="mt-6 text-center"><span className={`pn-badge ${report.check.ok ? "pn-badge-success" : "pn-badge-danger"}`}>{report.check.text}</span></p>
      )}
      {report.note && <p className="mt-4 text-center text-[13px] text-muted">{report.note}</p>}
    </article>
  );
}
