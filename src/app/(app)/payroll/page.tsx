import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { payrollOwed } from "@/lib/payroll/service";
import { FREQUENCIES } from "@/lib/payroll/calc";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";
import { SettingsForm } from "./forms";
import { settingsOptions } from "./options";

export const metadata = { title: "Payroll" };

export default async function PayrollPage() {
  const ctx = await requirePermission("payroll.manage");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  const settings = await db.payrollSettings.findUnique({ where: { companyId } });
  if (!settings) {
    return (
      <div className="max-w-[820px]">
        <PageHeader title="Set up payroll" description="Pay your team, withhold taxes and deductions, and keep every pay run in your books." />
        <SettingsForm {...await settingsOptions(companyId)} current={null} />
        <p className="mt-4 text-[13px] text-muted">
          Paynora works out pay from the rates you enter for taxes and deductions. It doesn&apos;t file tax returns or know your
          country&apos;s tax tables, so check the rates with your accountant.
        </p>
      </div>
    );
  }
  const [runs, employees, owed] = await Promise.all([
    db.payRun.findMany({ where: { companyId }, include: { _count: { select: { stubs: true } } }, orderBy: [{ payDate: "desc" }, { number: "desc" }], take: 100 }),
    db.employee.count({ where: { companyId, isActive: true } }),
    payrollOwed(companyId),
  ]);
  const ytd = runs.filter((r) => r.status === "POSTED" && r.payDate.getUTCFullYear() === new Date().getUTCFullYear());
  const freq = FREQUENCIES.find((f) => f.value === settings.frequency)!.label.toLowerCase();
  return (
    <>
      <PageHeader title="Payroll" description={`${employees} active ${employees === 1 ? "employee" : "employees"}, paid ${freq}.`}
        actions={employees > 0 ? <Link href="/payroll/run" className="pn-btn pn-btn-primary">Run payroll</Link> : <Link href="/payroll/employees/new" className="pn-btn pn-btn-primary">Add an employee</Link>} />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="pn-card p-5"><p className="text-muted">Gross pay this year</p><p className="mt-1 text-[24px] font-semibold"><Money minor={ytd.reduce((s, r) => s + r.gross, 0n)} currency={cur} /></p></div>
        <div className="pn-card p-5"><p className="text-muted">Employer taxes this year</p><p className="mt-1 text-[24px] font-semibold"><Money minor={ytd.reduce((s, r) => s + r.employerTaxes, 0n)} currency={cur} /></p></div>
        <Link href="/payroll/liabilities" className="pn-card p-5 hover:border-brand"><p className="text-muted">Owed to tax office and others</p><p className="mt-1 text-[24px] font-semibold"><Money minor={owed} currency={cur} /></p></Link>
      </div>
      {runs.length === 0 ? <EmptyState title="No pay runs yet">{employees > 0 ? "Run payroll to pay your team for a period." : "Add your employees, then run payroll."}</EmptyState> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table min-w-[720px]">
            <thead><tr><th>No.</th><th>Pay date</th><th>Period</th><th className="pn-num">Employees</th><th className="pn-num">Gross</th><th className="pn-num">Net pay</th><th>Status</th></tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className={r.status === "VOID" ? "opacity-60" : ""}>
                  <td><Link href={`/payroll/runs/${r.id}`} className="font-medium hover:text-brand-text">Pay run {r.number}</Link></td>
                  <td>{formatDate(r.payDate)}</td>
                  <td className="text-muted">{formatDate(r.periodStart)} – {formatDate(r.periodEnd)}</td>
                  <td className="pn-num">{r._count.stubs}</td>
                  <td className="pn-num"><Money minor={r.gross} currency={cur} /></td>
                  <td className="pn-num"><Money minor={r.net} currency={cur} /></td>
                  <td><PostedBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
