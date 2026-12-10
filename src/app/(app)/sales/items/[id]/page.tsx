import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { ItemForm } from "../item-form";
import { itemAccounts } from "../accounts";
import { saveItemAction } from "../../actions";
import { adjustStockAction, voidAdjustmentAction } from "../stock-actions";
import { ActionForm } from "@/components/docs/action-form";
import { formatQuantity } from "@/lib/documents/calc";
import { averageCost, isLow } from "@/lib/inventory/calc";
import { formatDate, todayISO } from "@/lib/dates";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const item = await db.item.findFirst({ where: { id, companyId: ctx.company.id } });
  if (!item) notFound();
  const { income, expense, assets } = await itemAccounts(ctx.company.id);
  const stock = item.type === "INVENTORY";
  const [adjustments, offsets] = stock ? await Promise.all([
    db.inventoryAdjustment.findMany({ where: { itemId: id }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 20 }),
    db.account.findMany({ where: { companyId: ctx.company.id, isActive: true, type: { in: ["EXPENSE", "EQUITY"] } }, orderBy: { code: "asc" } }),
  ]) : [[], []];
  const sold = await db.invoiceLine.aggregate({ where: { itemId: id, invoice: { status: "POSTED" } }, _sum: { amount: true }, _count: true });
  return (
    <div className={stock ? "" : "max-w-[720px]"}>
      <Link href="/sales/items" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Products & services</Link>
      <PageHeader title={item.name} description={`Sold on ${sold._count} invoice line${sold._count === 1 ? "" : "s"} · ${formatAmount(sold._sum.amount ?? 0n, cur, { symbol: true })} in sales`} />
      <div className={stock ? "grid gap-6 xl:grid-cols-[minmax(0,720px)_1fr]" : ""}>
      {ctx.can("ledger.post") ? (
        <div className="pn-card content-start p-6">
          <ItemForm
            assets={assets}
            hasStock={stock && (item.qtyOnHand !== 0n || adjustments.length > 0)}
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
              assetAccountId: item.assetAccountId, reorderPoint: item.reorderPoint != null ? formatQuantity(item.reorderPoint) : "",
            }}
          />
        </div>
      ) : <div />}
      {stock && (
        <aside className="grid content-start gap-6">
          <section className="pn-card p-5">
            <h2 className="text-[16px]">Stock</h2>
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[14px]">
              <dt className="text-muted">On hand</dt><dd className={`text-right font-semibold ${isLow(item) ? "text-danger" : ""}`}>{formatQuantity(item.qtyOnHand)}{isLow(item) ? " · reorder" : ""}</dd>
              <dt className="text-muted">Value</dt><dd className="text-right">{formatAmount(item.stockValue, cur, { symbol: true })}</dd>
              <dt className="text-muted">Average cost</dt><dd className="text-right">{averageCost(item) != null ? formatAmount(averageCost(item)!, cur, { symbol: true }) : "—"}</dd>
            </dl>
            <p className="mt-3 text-[13px] text-muted">Buy stock on a bill or expense; sell it on an invoice or sales receipt. Use an adjustment for counts, damage or opening stock.</p>
          </section>
          {ctx.can("ledger.post") && (
            <section className="pn-card p-5">
              <h2 className="mb-3 text-[16px]">Adjust stock</h2>
              <ActionForm action={adjustStockAction} hidden={{ itemId: item.id }} button="Save adjustment">
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="pn-label" htmlFor="counted">Counted quantity</label><input className="pn-input text-right" id="counted" name="counted" inputMode="decimal" placeholder={formatQuantity(item.qtyOnHand)} /></div>
                  <div><label className="pn-label" htmlFor="change">Or change by</label><input className="pn-input text-right" id="change" name="change" placeholder="+10 or -2" /></div>
                  <div><label className="pn-label" htmlFor="adate">Date</label><input className="pn-input" type="date" id="adate" name="date" defaultValue={todayISO()} /></div>
                  <div><label className="pn-label" htmlFor="avalue">Value added</label><input className="pn-input text-right" id="avalue" name="value" inputMode="decimal" placeholder={item.purchaseCost != null ? "At cost" : "0.00"} /></div>
                </div>
                <div>
                  <label className="pn-label" htmlFor="offset">Balance against</label>
                  <select className="pn-input" id="offset" name="offsetAccountId" defaultValue="">
                    <option value="">Default: opening balance equity when adding, inventory adjustments when removing</option>
                    {offsets.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                  </select>
                  <p className="pn-hint">For opening stock, choose Opening balance equity. Removals are valued at average cost.</p>
                </div>
                <div><label className="pn-label" htmlFor="amemo">Note</label><input className="pn-input" id="amemo" name="memo" placeholder="Year-end count" /></div>
              </ActionForm>
            </section>
          )}
          {adjustments.length > 0 && (
            <section className="pn-card p-5">
              <h2 className="text-[16px]">Recent adjustments</h2>
              <ul className="mt-3 grid gap-2 text-[14px]">
                {adjustments.map((a) => (
                  <li key={a.id} className={`flex flex-wrap items-center justify-between gap-2 ${a.status === "VOID" ? "opacity-60" : ""}`}>
                    <span>{formatDate(a.date)} · {a.quantityDelta > 0n ? "+" : "−"}{formatQuantity(a.quantityDelta > 0n ? a.quantityDelta : -a.quantityDelta)}{a.memo ? ` · ${a.memo}` : ""}{a.status === "VOID" ? " (void)" : ""}</span>
                    <span className="flex items-center gap-2">{formatAmount(a.valueDelta, cur)}{ctx.can("ledger.post") && a.status === "POSTED" && <ActionForm inline action={voidAdjustmentAction} hidden={{ id: a.id }} button="Void" className="pn-btn pn-btn-ghost pn-btn-sm" confirmText="Void this adjustment?" />}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      )}
      </div>
    </div>
  );
}
