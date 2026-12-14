// Account choices for the fixed asset form.
import { db } from "../db";

export async function assetAccountOptions(companyId: string) {
  const rows = await db.account.findMany({ where: { companyId, isActive: true, type: { in: ["ASSET", "EXPENSE"] } }, select: { id: true, code: true, name: true, type: true, detailType: true }, orderBy: { code: "asc" } });
  const opt = (a: { id: string; code: string; name: string }) => ({ id: a.id, label: `${a.code} ${a.name}` });
  const fixed = rows.filter((a) => a.type === "ASSET" && !["Bank", "Cash", "Accounts receivable", "Inventory", "Accumulated depreciation"].includes(a.detailType) && !/accumulated/i.test(a.name));
  return {
    assetAccounts: fixed.map(opt),
    accumAccounts: rows.filter((a) => a.type === "ASSET" && (a.detailType === "Accumulated depreciation" || /accumulated/i.test(a.name))).map(opt),
    expenseAccounts: rows.filter((a) => a.type === "EXPENSE").map(opt),
    defaultExpense: rows.find((a) => a.type === "EXPENSE" && /depreciation/i.test(a.name))?.id ?? "",
  };
}
