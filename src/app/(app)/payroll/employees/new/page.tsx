import { requirePermission } from "@/lib/auth";
import { todayISO } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { EmployeeForm } from "../../forms";

export const metadata = { title: "Add employee" };

export default async function NewEmployeePage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const sp = await searchParams;
  await requirePermission("payroll.manage");
  return (
    <div className="max-w-[820px]">
      <PageHeader title="Add employee" />
      {sp.setup && <p className="pn-alert pn-alert-success mb-6" role="status">Payroll is set up. Add your first employee.</p>}
      <EmployeeForm today={todayISO()} />
    </div>
  );
}
