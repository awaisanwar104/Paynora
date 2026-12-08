import { db } from "../db";
import { TYPE_LABEL } from "../ledger/account-types";

export type CategoryOption = { id: string; label: string; group: string };

/** Accounts a bank line can be categorized to: anything active except receivables and payables. */
export async function categoryOptions(companyId: string): Promise<CategoryOption[]> {
  const rows = await db.account.findMany({
    where: { companyId, isActive: true, detailType: { notIn: ["Accounts receivable", "Accounts payable"] } },
    orderBy: [{ type: "asc" }, { code: "asc" }],
    select: { id: true, code: true, name: true, type: true },
  });
  const order = ["EXPENSE", "INCOME", "ASSET", "LIABILITY", "EQUITY"];
  return rows
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.code.localeCompare(b.code))
    .map((a) => ({ id: a.id, label: `${a.code} ${a.name}`, group: TYPE_LABEL[a.type] }));
}
