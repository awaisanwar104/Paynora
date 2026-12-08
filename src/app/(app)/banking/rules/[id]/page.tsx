import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatAmount } from "@/lib/money";
import { BANK_DETAIL_TYPES } from "@/lib/banking/service";
import { categoryOptions } from "@/lib/banking/options";
import { PageHeader } from "@/components/page-header";
import { ConfirmForm } from "@/components/confirm-form";
import { RuleForm } from "../rule-form";
import { deleteRuleAction } from "../../actions";

export const metadata = { title: "Bank rule" };

export default async function RulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.post");
  const r = await db.bankRule.findFirst({ where: { id, companyId: ctx.company.id } });
  if (!r) notFound();
  const [banks, options] = await Promise.all([
    db.account.findMany({ where: { companyId: ctx.company.id, isActive: true, detailType: { in: BANK_DETAIL_TYPES } }, orderBy: { code: "asc" } }),
    categoryOptions(ctx.company.id),
  ]);
  const cur = ctx.company.currency;
  return (
    <div className="grid max-w-[820px] gap-6">
      <PageHeader title={`Rule: ${r.name}`} />
      <div className="pn-card p-6">
        <RuleForm banks={banks.map((b) => ({ id: b.id, label: `${b.code} ${b.name}` }))} options={options}
          rule={{ id: r.id, name: r.name, contains: r.contains, direction: r.direction, bankAccountId: r.bankAccountId ?? "", amountMin: r.amountMin != null ? formatAmount(r.amountMin, cur) : "", amountMax: r.amountMax != null ? formatAmount(r.amountMax, cur) : "", categoryAccountId: r.categoryAccountId, payee: r.payee ?? "", priority: r.priority, autoAdd: r.autoAdd, isActive: r.isActive }} />
      </div>
      <ConfirmForm id={r.id} action={deleteRuleAction} title="Delete this rule" text="Lines it already categorized stay as they are." button="Delete rule" confirmText="Delete this rule?" />
    </div>
  );
}
