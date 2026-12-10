import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, isoDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatQuantity } from "@/lib/documents/calc";
import { employeeName } from "@/lib/payroll/calc";
import { Money, PageHeader } from "@/components/page-header";
import { EmployeeForm } from "../../forms";

export const metadata = { title: "Employee" };

export default async function EmployeePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("payroll.manage");
  const cur = ctx.company.currency;
  const e = await db.employee.findFirst({ where: { id, companyId: ctx.company.id } });
  if (!e) notFound();
  const stubs = await db.payStub.findMany({ where: { employeeId: e.id }, include: { payRun: true }, orderBy: { payRun: { payDate: "desc" } }, take: 50 });
  return (
    <>
      <Link href="/payroll/employees" className="text-brand-text">← Employees</Link>
      <PageHeader title={employeeName(e)} description={e.jobTitle ?? undefined} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Employee added. They&apos;ll be included in the next pay run.</p>}
      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <EmployeeForm today={isoDate(new Date())} employee={{
          id: e.id, firstName: e.firstName, lastName: e.lastName, email: e.email ?? "", phone: e.phone ?? "", address: e.address ?? "", jobTitle: e.jobTitle ?? "",
          payType: e.payType, payRate: formatAmount(e.payRate, cur), defaultHours: e.defaultHours != null ? formatQuantity(e.defaultHours) : "", startDate: isoDate(e.startDate), isActive: e.isActive,
        }} />
        <section className="pn-card self-start overflow-hidden">
          <h2 className="px-5 pt-5 pb-3 text-[16px]">Pay history</h2>
          {stubs.length === 0 ? <p className="px-5 pb-5 text-muted">Not paid yet.</p> : (
            <table className="pn-table">
              <thead><tr><th>Pay date</th><th className="pn-num">Gross</th><th className="pn-num">Net</th><th /></tr></thead>
              <tbody>
                {stubs.map((s) => (
                  <tr key={s.id} className={s.payRun.status === "VOID" ? "opacity-50" : ""}>
                    <td><Link href={`/payroll/runs/${s.payRunId}`} className="hover:text-brand-text">{formatDate(s.payRun.payDate)}</Link>{s.payRun.status === "VOID" && <span className="ml-2 text-muted">void</span>}</td>
                    <td className="pn-num"><Money minor={s.gross} currency={cur} /></td>
                    <td className="pn-num"><Money minor={s.net} currency={cur} /></td>
                    <td className="text-right"><Link href={`/print/paystub/${s.id}`} target="_blank" className="pn-btn pn-btn-ghost pn-btn-sm">Stub</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
