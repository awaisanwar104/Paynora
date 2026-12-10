import Link from "next/link";
import { formatQuantity } from "@/lib/documents/calc";
import { isLow } from "@/lib/inventory/calc";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { EmptyState, Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Products and services" };

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ q?: string; inactive?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const q = sp.q?.trim();
  const items = await db.item.findMany({
    where: {
      companyId: ctx.company.id,
      ...(sp.inactive ? {} : { isActive: true }),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } }] } : {}),
    },
    include: { incomeAccount: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  return (
    <>
      <PageHeader
        title="Products & services"
        description="What you sell. Pick these on invoices to fill in the price, account and tax."
        actions={ctx.can("ledger.post") && <Link href="/sales/items/new" className="pn-btn pn-btn-primary">New product or service</Link>}
      />
      <form className="mb-4 flex flex-wrap items-center gap-3">
        <input name="q" defaultValue={q} placeholder="Search name or SKU" className="pn-input max-w-[320px]" aria-label="Search products and services" />
        <label className="flex items-center gap-2 text-muted"><input type="checkbox" name="inactive" value="1" defaultChecked={!!sp.inactive} /> Show inactive</label>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>
      {items.length === 0 ? (
        <EmptyState title={q ? "Nothing matches" : "No products or services yet"}>
          {!q && ctx.can("ledger.post") && <div className="mt-4"><Link href="/sales/items/new" className="pn-btn pn-btn-primary">Add one</Link></div>}
        </EmptyState>
      ) : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Name</th><th>Type</th><th>SKU</th><th>Income account</th><th>Taxable</th><th className="pn-num">On hand</th><th className="pn-num">Price</th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className={i.isActive ? "" : "opacity-60"}>
                  <td><Link href={`/sales/items/${i.id}`} className="font-medium hover:text-brand-text">{i.name}</Link></td>
                  <td className="text-muted">{i.type === "SERVICE" ? "Service" : i.type === "INVENTORY" ? "Stock" : "Product"}</td>
                  <td className="font-mono text-[13px] text-muted">{i.sku}</td>
                  <td className="text-muted">{i.incomeAccount.name}</td>
                  <td className="text-muted">{i.taxable ? "Yes" : "No"}</td>
                  <td className={`pn-num ${isLow(i) ? "font-semibold text-danger" : ""}`}>{i.type === "INVENTORY" ? formatQuantity(i.qtyOnHand) : ""}</td>
                  <td className="pn-num">{i.salesPrice != null ? <Money minor={i.salesPrice} currency={cur} /> : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
