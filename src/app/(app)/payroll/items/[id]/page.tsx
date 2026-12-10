import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { ItemForm } from "../../forms";
import { KINDS } from "../../options";

export const metadata = { title: "Edit payroll item" };

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("payroll.manage");
  const i = await db.payrollItem.findFirst({ where: { id, companyId: ctx.company.id } });
  if (!i) notFound();
  return (
    <>
      <Link href="/payroll/items" className="text-brand-text">← Taxes and deductions</Link>
      <PageHeader title={i.name} description="Changes apply from the next pay run. Past pay runs keep the rates they used." />
      <ItemForm kinds={KINDS} item={{ id: i.id, name: i.name, kind: i.kind, rate: (i.rateBps / 100).toString(), cap: i.annualWageCap != null ? formatAmount(i.annualWageCap, ctx.company.currency) : "", isActive: i.isActive }} />
    </>
  );
}
