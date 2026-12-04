import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "../account-form";
import { createAccountAction } from "../actions";

export const metadata = { title: "New account" };

export default async function NewAccountPage() {
  const ctx = await requirePermission("accounts.manage");
  const parents = await db.account.findMany({
    where: { companyId: ctx.company.id, parentId: null, isActive: true },
    select: { id: true, code: true, name: true, type: true },
    orderBy: { code: "asc" },
  });
  return (
    <div className="max-w-[640px]">
      <PageHeader title="New account" description="Add an account to your chart of accounts." />
      <div className="pn-card p-6">
        <AccountForm action={createAccountAction} parents={parents} submitLabel="Create account" />
      </div>
    </div>
  );
}
