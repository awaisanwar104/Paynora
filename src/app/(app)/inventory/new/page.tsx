import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { activeChannels, stockSourceAccounts } from "@/lib/inventory/selling";
import { SellerItemForm } from "../item-form";
import { createItemAction } from "../actions";

export const metadata = { title: "Add an item" };

export default async function NewItemPage() {
  const ctx = await requirePermission("ledger.post");
  const cid = ctx.company.id;
  const [channels, sources, cats, locs] = await Promise.all([
    activeChannels(cid), stockSourceAccounts(cid),
    db.item.findMany({ where: { companyId: cid, category: { not: null } }, distinct: ["category"], select: { category: true }, take: 100 }),
    db.item.findMany({ where: { companyId: cid, location: { not: null } }, distinct: ["location"], select: { location: true }, take: 100 }),
  ]);
  return (
    <div className="max-w-[860px]">
      <Link href="/inventory" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Inventory</Link>
      <PageHeader title="Add an item" description="Add photos and files once it's saved." />
      <div className="pn-card p-6">
        <SellerItemForm
          action={createItemAction} isNew currency={ctx.company.currency}
          channels={channels.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
          sources={sources.map((s) => ({ id: s.id, label: `${s.code} ${s.name}` }))}
          categories={cats.map((c) => c.category!)} locations={locs.map((l) => l.location!)}
        />
      </div>
    </div>
  );
}
