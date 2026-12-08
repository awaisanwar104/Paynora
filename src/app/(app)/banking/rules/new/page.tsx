import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { BANK_DETAIL_TYPES } from "@/lib/banking/service";
import { categoryOptions } from "@/lib/banking/options";
import { PageHeader } from "@/components/page-header";
import { RuleForm } from "../rule-form";

export const metadata = { title: "New bank rule" };

export default async function NewRulePage({ searchParams }: { searchParams: Promise<{ contains?: string; category?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.post");
  const [banks, options] = await Promise.all([
    db.account.findMany({ where: { companyId: ctx.company.id, isActive: true, detailType: { in: BANK_DETAIL_TYPES } }, orderBy: { code: "asc" } }),
    categoryOptions(ctx.company.id),
  ]);
  return (
    <div className="max-w-[820px]">
      <PageHeader title="New bank rule" />
      <div className="pn-card p-6">
        <RuleForm banks={banks.map((b) => ({ id: b.id, label: `${b.code} ${b.name}` }))} options={options}
          rule={sp.contains ? { name: "", contains: sp.contains, direction: "OUT", bankAccountId: "", amountMin: "", amountMax: "", categoryAccountId: sp.category ?? "", payee: "", priority: 100, autoAdd: false, isActive: true } : undefined} />
      </div>
    </div>
  );
}
