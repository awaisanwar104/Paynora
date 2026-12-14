import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { REPORT_KINDS, REPORT_PERMISSION, isReportKind, type ReportKind } from "@/lib/reports/build";
import { PRESETS } from "@/lib/reports/range";
import { PageHeader } from "@/components/page-header";
import { DeleteSaved } from "./saved-list";

export const metadata = { title: "Reports" };

const GROUPS: { title: string; kinds: ReportKind[] }[] = [
  { title: "Financial statements", kinds: ["profit-and-loss", "balance-sheet", "cash-flow"] },
  { title: "Classes, locations and budgets", kinds: ["pl-by-class", "pl-by-location", "budget-vs-actual"] },
  { title: "Who owes what", kinds: ["ar-aging", "ap-aging", "open-invoices", "unpaid-bills", "customer-balances", "vendor-balances"] },
  { title: "Sales and spending", kinds: ["sales-by-customer", "sales-by-item", "estimates", "expenses-by-vendor", "open-purchase-orders"] },
  { title: "Stock, assets and mileage", kinds: ["inventory-valuation", "fixed-asset-register", "mileage-log"] },
  { title: "Projects and payroll", kinds: ["project-profitability", "payroll-summary"] },
  { title: "For your accountant", kinds: ["general-ledger", "trial-balance", "transaction-list"] },
];

export default async function ReportsPage() {
  const ctx = await requirePermission("ledger.view");
  const saved = await db.savedReport.findMany({ where: { companyId: ctx.company.id }, orderBy: { name: "asc" } });
  const allowed = (k: ReportKind) => !REPORT_PERMISSION[k] || ctx.can(REPORT_PERMISSION[k]!);
  const presetLabel = (k?: string) => PRESETS.find(([p]) => p === k)?.[1];
  return (
    <>
      <PageHeader title="Reports" description="Built straight from your ledger. Download any report as CSV, print it, or save your settings as a custom report." />
      {saved.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-[16px]">Your custom reports</h2>
          <div className="pn-card overflow-hidden">
            <table className="pn-table">
              <tbody>
                {saved.filter((s) => isReportKind(s.kind) && allowed(s.kind)).map((s) => {
                  const p = s.params as Record<string, string>;
                  return (
                    <tr key={s.id}>
                      <td><Link className="font-medium text-brand-text hover:underline" href={`/reports/${s.kind}?${new URLSearchParams({ ...p, saved: s.id })}`}>{s.name}</Link></td>
                      <td className="text-muted">{REPORT_KINDS[s.kind as ReportKind].title}{presetLabel(p.preset) ? ` · ${presetLabel(p.preset)}` : p.from ? ` · ${p.from} to ${p.to}` : ""}{p.columns && p.columns !== "total" ? ` · by ${p.columns}` : ""}</td>
                      <td className="text-right"><DeleteSaved id={s.id} name={s.name} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="grid gap-8">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h2 className="mb-3 text-[16px]">{g.title}</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {g.kinds.filter(allowed).map((k) => (
                <Link key={k} href={`/reports/${k}`} className="pn-card block p-6 transition-colors hover:border-brand-text/40">
                  <h3 className="text-[18px] leading-[26px]">{REPORT_KINDS[k].title}</h3>
                  <p className="mt-2 text-muted">{REPORT_KINDS[k].text}</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
