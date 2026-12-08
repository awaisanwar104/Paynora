import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { employeeName } from "@/lib/payroll/calc";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "Employees" };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ inactive?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("payroll.manage");
  const cur = ctx.company.currency;
  const employees = await db.employee.findMany({ where: { companyId: ctx.company.id, ...(sp.inactive ? {} : { isActive: true }) }, orderBy: [{ lastName: "asc" }, { firstName: "asc" }] });
  return (
    <>
      <PageHeader title="Employees" description="People on your payroll. Pay details are only visible to owners, admins and accountants."
        actions={<Link href="/payroll/employees/new" className="pn-btn pn-btn-primary">Add employee</Link>} />
      <form className="mb-4 flex items-center gap-3">
        <label className="flex items-center gap-2 text-muted"><input type="checkbox" name="inactive" value="1" defaultChecked={!!sp.inactive} /> Show inactive</label>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>
      {employees.length === 0 ? <EmptyState title="No employees yet">Add the people you pay through payroll.</EmptyState> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table min-w-[640px]">
            <thead><tr><th>Name</th><th>Job title</th><th>Pay</th><th>Started</th></tr></thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.id} className={e.isActive ? "" : "opacity-60"}>
                  <td><Link href={`/payroll/employees/${e.id}`} className="font-medium hover:text-brand-text">{employeeName(e)}</Link></td>
                  <td className="text-muted">{e.jobTitle}</td>
                  <td>{formatAmount(e.payRate, cur, { symbol: true })} {e.payType === "SALARY" ? "a year" : "an hour"}</td>
                  <td className="text-muted">{formatDate(e.startDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
