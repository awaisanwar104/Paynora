import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { EntryForm } from "./entry-form";
import { tagOptions } from "@/lib/documents/form-data";

export const metadata = { title: "New journal entry" };

export default async function NewEntryPage() {
  const ctx = await requirePermission("ledger.post");
  const accounts = await db.account.findMany({
    where: { companyId: ctx.company.id, isActive: true },
    select: { id: true, code: true, name: true, type: true },
    orderBy: { code: "asc" },
  });
  return (
    <>
      <PageHeader
        title="New journal entry"
        description={
          <>Record a transaction with balanced debits and credits.{ctx.company.lockDate && <> Books are locked through {ctx.company.lockDate.toISOString().slice(0, 10)}.</>}</>
        }
      />
      <EntryForm accounts={accounts} currency={ctx.company.currency} today={todayISO()} {...(await tagOptions(ctx.company.id))} />
    </>
  );
}
