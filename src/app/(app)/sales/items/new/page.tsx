import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { ItemForm } from "../item-form";
import { itemAccounts } from "../accounts";
import { saveItemAction } from "../../actions";

export const metadata = { title: "New product or service" };

export default async function NewItemPage() {
  const ctx = await requirePermission("ledger.post");
  const { income, expense, assets } = await itemAccounts(ctx.company.id);
  return (
    <div className="max-w-[720px]">
      <PageHeader title="New product or service" />
      <div className="pn-card p-6"><ItemForm action={saveItemAction} income={income} expense={expense} assets={assets} submitLabel="Create" /></div>
    </div>
  );
}
