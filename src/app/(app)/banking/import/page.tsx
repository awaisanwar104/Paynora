import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { BANK_DETAIL_TYPES } from "@/lib/banking/service";
import { PageHeader } from "@/components/page-header";
import { ImportForm } from "./import-form";

export const metadata = { title: "Import statement" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const accounts = await db.account.findMany({ where: { companyId: ctx.company.id, isActive: true, detailType: { in: BANK_DETAIL_TYPES } }, orderBy: { code: "asc" } });
  return (
    <>
      <PageHeader title="Import a statement" description="Download a statement from your bank's website as CSV, OFX or QFX and bring it in here." />
      <ImportForm accounts={accounts.map((a) => ({ id: a.id, label: `${a.code} ${a.name}`, isCard: a.detailType === "Credit card" }))} accountId={accounts.some((a) => a.id === sp.account) ? sp.account : undefined} currency={ctx.company.currency} />
    </>
  );
}
