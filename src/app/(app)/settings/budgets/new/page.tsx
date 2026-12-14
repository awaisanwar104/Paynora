import { requirePermission } from "@/lib/auth";
import { budgetFormData } from "@/lib/tracking/budget-form";
import { PageHeader } from "@/components/page-header";
import { BudgetEditor } from "../../books-forms";

export const metadata = { title: "New budget" };

export default async function NewBudgetPage() {
  const ctx = await requirePermission("accounts.manage");
  const d = await budgetFormData(ctx.company);
  return (
    <>
      <PageHeader title="New budget" />
      <BudgetEditor name="" fiscalYear={d.fiscalYear} classId="" locationId="" accounts={d.accounts} months={d.months} amounts={{}} classes={d.classes} locations={d.locations} years={d.years} />
    </>
  );
}
