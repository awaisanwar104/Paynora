// Data for the budget editor page.
import { db } from "../db";
import { formatAmount } from "../money";
import { fiscalMonth, tagOptions } from "./service";

export async function budgetFormData(company: { id: string; currency: string; fiscalYearStartMonth: number }, budgetId?: string) {
  const [accounts, tags, budget] = await Promise.all([
    db.account.findMany({ where: { companyId: company.id, isActive: true, type: { in: ["INCOME", "EXPENSE"] } }, select: { id: true, code: true, name: true, type: true }, orderBy: { code: "asc" } }),
    db.trackingClass.findMany({ where: { companyId: company.id }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      .then(async (classes) => ({ classes, locations: (await tagOptions(company.id)).locations })),
    budgetId ? db.budget.findFirst({ where: { id: budgetId, companyId: company.id }, include: { lines: true } }) : null,
  ]);
  const now = new Date();
  const thisFy = now.getUTCMonth() + 1 >= company.fiscalYearStartMonth ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const fiscalYear = budget?.fiscalYear ?? thisFy;
  const amounts: Record<string, string[]> = {};
  for (const l of budget?.lines ?? []) {
    amounts[l.accountId] ??= Array(12).fill("");
    amounts[l.accountId][l.month - 1] = formatAmount(l.amount, company.currency, { symbol: false }).replace(/,/g, "");
  }
  return {
    budget,
    accounts: accounts as { id: string; code: string; name: string; type: "INCOME" | "EXPENSE" }[],
    ...tags,
    amounts,
    fiscalYear,
    years: [thisFy - 1, thisFy, thisFy + 1, thisFy + 2].concat(budget && budget.fiscalYear < thisFy - 1 ? [budget.fiscalYear] : []).sort(),
    months: Array.from({ length: 12 }, (_, i) => fiscalMonth(fiscalYear, company.fiscalYearStartMonth, i + 1).label),
  };
}
