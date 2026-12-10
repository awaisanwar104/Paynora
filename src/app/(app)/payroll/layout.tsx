import { requirePermission } from "@/lib/auth";
import { SubNav } from "@/components/docs/subnav";

export default async function PayrollLayout({ children }: { children: React.ReactNode }) {
  await requirePermission("payroll.manage");
  return (
    <>
      <SubNav tabs={[
        { href: "/payroll", label: "Pay runs", match: ["/payroll/run", "/payroll/runs"] },
        { href: "/payroll/employees", label: "Employees" },
        { href: "/payroll/items", label: "Taxes and deductions" },
        { href: "/payroll/liabilities", label: "Payroll liabilities" },
        { href: "/payroll/settings", label: "Settings" },
      ]} />
      {children}
    </>
  );
}
