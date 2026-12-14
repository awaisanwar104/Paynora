import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { FIELDS } from "@/lib/imports/lists";
import { PageHeader } from "@/components/page-header";
import { ImportWizard } from "../books-forms";

export const metadata = { title: "Import lists" };

export default async function ImportPage() {
  const ctx = await requirePermission("ledger.post");
  const income = await db.account.findMany({ where: { companyId: ctx.company.id, type: "INCOME", isActive: true }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } });
  const fields = Object.fromEntries(Object.entries(FIELDS).map(([k, v]) => [k, v.map(({ key, label, required }) => ({ key, label, required }))]));
  return (
    <>
      <PageHeader title="Import lists" description="Bring in customers, vendors or products from a spreadsheet saved as CSV. You'll see every row checked before anything is saved." />
      <div className="max-w-[1000px]"><ImportWizard fields={fields} incomeAccounts={income.map((a) => ({ id: a.id, label: `${a.code} ${a.name}` }))} /></div>
    </>
  );
}
