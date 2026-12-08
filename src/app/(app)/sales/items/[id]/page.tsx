import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { ItemForm } from "../item-form";
import { itemAccounts } from "../accounts";
import { saveItemAction } from "../../actions";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const item = await db.item.findFirst({ where: { id, companyId: ctx.company.id } });
  if (!item) notFound();
  const { income, expense } = await itemAccounts(ctx.company.id);
  const sold = await db.invoiceLine.aggregate({ where: { itemId: id, invoice: { status: "POSTED" } }, _sum: { amount: true }, _count: true });
  return (
    <div className="max-w-[720px]">
      <Link href="/sales/items" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Products & services</Link>
      <PageHeader title={item.name} description={`Sold on ${sold._count} invoice line${sold._count === 1 ? "" : "s"} · ${formatAmount(sold._sum.amount ?? 0n, cur, { symbol: true })} in sales`} />
      {ctx.can("ledger.post") && (
        <div className="pn-card p-6">
          <ItemForm
            action={saveItemAction}
            income={income}
            expense={expense}
            submitLabel="Save changes"
            item={{
              id: item.id, name: item.name, sku: item.sku, type: item.type, description: item.description,
              salesPrice: item.salesPrice != null ? formatAmount(item.salesPrice, cur) : "",
              incomeAccountId: item.incomeAccountId,
              purchaseCost: item.purchaseCost != null ? formatAmount(item.purchaseCost, cur) : "",
              expenseAccountId: item.expenseAccountId, taxable: item.taxable, isActive: item.isActive,
            }}
          />
        </div>
      )}
    </div>
  );
}
