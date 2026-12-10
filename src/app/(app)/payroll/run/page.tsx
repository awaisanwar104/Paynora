import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { isoDate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatQuantity } from "@/lib/documents/calc";
import { moneyAccounts } from "@/lib/documents/queries";
import { PAY_FROM_DETAIL_TYPES } from "@/lib/payroll/service";
import { employeeName, nextPeriod } from "@/lib/payroll/calc";
import { EmptyState, PageHeader } from "@/components/page-header";
import { PayRunForm } from "../forms";

export const metadata = { title: "Run payroll" };

export default async function RunPayrollPage() {
  const ctx = await requirePermission("payroll.manage");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  const settings = await db.payrollSettings.findUnique({ where: { companyId } });
  if (!settings) redirect("/payroll");
  const [employees, last, payFrom, items] = await Promise.all([
    db.employee.findMany({ where: { companyId, isActive: true }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    db.payRun.findFirst({ where: { companyId, status: "POSTED" }, orderBy: { periodEnd: "desc" } }),
    moneyAccounts(companyId, PAY_FROM_DETAIL_TYPES),
    db.payrollItem.count({ where: { companyId, isActive: true } }),
  ]);
  const period = nextPeriod(settings.frequency, last?.periodEnd ?? null, new Date(todayISO()));
  return (
    <>
      <PageHeader title="Run payroll" description="Check hours, preview the figures, then run. Paynora posts one journal entry for the whole run." />
      {items === 0 && (
        <p className="pn-alert mb-6 bg-warning-soft text-warning">
          You haven&apos;t added any taxes or deductions, so employees will be paid their full gross pay. <Link href="/payroll/items" className="underline">Add them first</Link> if you withhold any.
        </p>
      )}
      {employees.length === 0 ? <EmptyState title="No active employees"><Link href="/payroll/employees/new" className="text-brand-text underline">Add an employee</Link> to run payroll.</EmptyState> : (
        <PayRunForm
          employees={employees.map((e) => ({
            id: e.id,
            name: employeeName(e),
            payType: e.payType,
            rate: e.payType === "SALARY" ? `${formatAmount(e.payRate, cur, { symbol: true })} a year` : `${formatAmount(e.payRate, cur, { symbol: true })} an hour`,
            defaultHours: e.defaultHours != null ? formatQuantity(e.defaultHours) : "",
          }))}
          payFrom={payFrom}
          defaults={{ periodStart: isoDate(period.start), periodEnd: isoDate(period.end), payDate: isoDate(period.end), payFromAccountId: settings.defaultPayFromId }}
        />
      )}
    </>
  );
}
