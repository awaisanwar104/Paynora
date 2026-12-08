import { db } from "@/lib/db";

export async function itemAccounts(companyId: string) {
  const accounts = await db.account.findMany({
    where: { companyId, isActive: true, type: { in: ["INCOME", "EXPENSE"] } },
    select: { id: true, code: true, name: true, type: true },
    orderBy: { code: "asc" },
  });
  return { income: accounts.filter((a) => a.type === "INCOME"), expense: accounts.filter((a) => a.type === "EXPENSE") };
}
