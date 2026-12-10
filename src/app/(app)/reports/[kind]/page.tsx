import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { isoDate } from "@/lib/dates";
import { buildReport, isReportKind, REPORT_PERMISSION, REPORT_KINDS, type Params } from "@/lib/reports/build";
import { PRESETS, resolveAsOf, resolveRange } from "@/lib/reports/range";
import { toLedgerDate } from "@/lib/ledger/validate";
import { ReportView } from "@/components/report-view";
import { SaveReport } from "./save-report";
import { PrintButton } from "./print-button";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  return { title: isReportKind(kind) ? REPORT_KINDS[kind].title : "Report" };
}

export default async function ReportPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<Params & { saved?: string }> }) {
  const [{ kind }, sp] = await Promise.all([params, searchParams]);
  if (!isReportKind(kind)) notFound();
  const ctx = await requirePermission(REPORT_PERMISSION[kind] ?? "ledger.view");
  const meta = REPORT_KINDS[kind];
  const report = await buildReport(kind, ctx.company, sp);
  const today = toLedgerDate(new Date());
  const range = resolveRange(sp, today, ctx.company.fiscalYearStartMonth);
  const asOf = resolveAsOf(sp, today, ctx.company.fiscalYearStartMonth);
  const accounts = (meta.options as readonly string[]).includes("account") ? await db.account.findMany({ where: { companyId: ctx.company.id }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }) : [];
  const budgets = (meta.options as readonly string[]).includes("budget") ? await db.budget.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ fiscalYear: "desc" }, { name: "asc" }], select: { id: true, name: true, fiscalYear: true } }) : [];
  const current: Record<string, string> = Object.fromEntries(Object.entries({ preset: sp.preset, from: sp.from, to: sp.to, asOf: sp.asOf, columns: sp.columns, account: sp.account, budget: sp.budget }).filter(([, v]) => v) as [string, string][]);
  const qs = new URLSearchParams(current).toString();
  const savedName = sp.saved ? (await db.savedReport.findFirst({ where: { id: sp.saved, companyId: ctx.company.id } }))?.name : undefined;

  return (
    <>
      <Link href="/reports" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3 print:hidden">← Reports</Link>
      {savedName && <p className="mb-3 text-[13px] text-muted print:hidden">Saved report: <span className="font-medium text-ink">{savedName}</span></p>}
      {budgets.length > 1 && (
        <form className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
          <div>
            <label className="pn-label" htmlFor="budget">Budget</label>
            <select id="budget" name="budget" className="pn-input" defaultValue={sp.budget ?? budgets[0].id}>
              {budgets.map((b) => <option key={b.id} value={b.id}>{b.name} (FY {b.fiscalYear})</option>)}
            </select>
          </div>
          <button className="pn-btn pn-btn-primary">Run report</button>
        </form>
      )}
      {meta.dates !== "none" && (
        <form className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
          {meta.dates === "range" ? (
            <>
              <div>
                <label className="pn-label" htmlFor="preset">Period</label>
                <select id="preset" name="preset" className="pn-input" defaultValue={range.preset}>
                  <option value="">Custom dates</option>
                  {PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              <div><label className="pn-label" htmlFor="from">From</label><input id="from" name="from" type="date" defaultValue={isoDate(range.from)} className="pn-input" /></div>
              <div><label className="pn-label" htmlFor="to">To</label><input id="to" name="to" type="date" defaultValue={isoDate(range.to)} className="pn-input" /></div>
            </>
          ) : (
            <div><label className="pn-label" htmlFor="asOf">As of</label><input id="asOf" name="asOf" type="date" defaultValue={isoDate(asOf)} className="pn-input" /></div>
          )}
          {(meta.options as readonly string[]).includes("columns") && (
            <div>
              <label className="pn-label" htmlFor="columns">Columns</label>
              <select id="columns" name="columns" className="pn-input" defaultValue={sp.columns ?? "total"}>
                <option value="total">Total only</option>
                <option value="month">By month</option>
                <option value="quarter">By quarter</option>
              </select>
            </div>
          )}
          {accounts.length > 0 && (
            <div>
              <label className="pn-label" htmlFor="account">Account</label>
              <select id="account" name="account" className="pn-input max-w-[260px]" defaultValue={sp.account ?? ""}>
                <option value="">All accounts</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
              </select>
            </div>
          )}
          <button className="pn-btn pn-btn-primary">Run report</button>
          {meta.dates === "range" && <p className="w-full text-[12px] text-muted">Pick a period, or choose Custom dates and set From and To.</p>}
        </form>
      )}
      <div className="mb-6 flex flex-wrap items-center gap-2 print:hidden">
        <a href={`/reports/${kind}/csv${qs ? `?${qs}` : ""}`} className="pn-btn pn-btn-secondary">Download CSV</a>
        <PrintButton />
        <SaveReport kind={kind} params={current} title={meta.title} />
      </div>
      <ReportView report={report} company={ctx.company.name} currency={ctx.company.currency} />
    </>
  );
}
