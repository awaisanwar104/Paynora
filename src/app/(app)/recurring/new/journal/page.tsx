import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { tagOptions } from "@/lib/documents/form-data";
import { PageHeader } from "@/components/page-header";
import { EntryForm } from "../../../journal/new/entry-form";
import { createRecurringJournalAction } from "../../actions";

export const metadata = { title: "New recurring journal entry" };

export default async function Page() {
  const ctx = await requirePermission("ledger.post");
  const [accounts, tags] = await Promise.all([
    db.account.findMany({ where: { companyId: ctx.company.id, isActive: true }, select: { id: true, code: true, name: true, type: true }, orderBy: { code: "asc" } }),
    tagOptions(ctx.company.id),
  ]);
  return (
    <>
      <PageHeader title="New recurring journal entry" description="Accruals, depreciation you track by hand, or any entry that repeats." />
      <EntryForm accounts={accounts} currency={ctx.company.currency} today={todayISO()} {...tags} recurring action={createRecurringJournalAction} />
    </>
  );
}
