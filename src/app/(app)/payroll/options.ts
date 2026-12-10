import { db } from "@/lib/db";
import { moneyAccounts } from "@/lib/documents/queries";
import { PAY_FROM_DETAIL_TYPES } from "@/lib/payroll/service";
import { FREQUENCIES, KIND_LABEL } from "@/lib/payroll/calc";

export const KINDS = (Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => ({ value: k, label: KIND_LABEL[k] }));

/** Account choices for the payroll settings form. */
export async function settingsOptions(companyId: string) {
  const [expense, liability, payFrom] = await Promise.all([
    db.account.findMany({ where: { companyId, isActive: true, type: "EXPENSE" }, orderBy: { code: "asc" } }),
    db.account.findMany({ where: { companyId, isActive: true, type: "LIABILITY", detailType: { notIn: ["Accounts payable", "Credit card"] } }, orderBy: { code: "asc" } }),
    moneyAccounts(companyId, PAY_FROM_DETAIL_TYPES),
  ]);
  const opt = (a: { id: string; code: string; name: string }) => ({ id: a.id, label: `${a.code} ${a.name}` });
  return { frequencies: FREQUENCIES.map((f) => ({ value: f.value, label: f.label })), expense: expense.map(opt), liability: liability.map(opt), payFrom };
}
