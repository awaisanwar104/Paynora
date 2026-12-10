// Read helpers shared by document pages.
import { db } from "../db";
import { formatDate } from "../dates";
import { formatAmount } from "../money";
import type { OpenDoc } from "@/components/docs/apply-form";

export async function moneyAccounts(companyId: string, detailTypes: string[]) {
  const rows = await db.account.findMany({ where: { companyId, isActive: true, detailType: { in: detailTypes } }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, detailType: true } });
  // Bank accounts first, so the usual choice is the default.
  rows.sort((a, b) => detailTypes.indexOf(a.detailType) - detailTypes.indexOf(b.detailType));
  return rows.map((a) => ({ id: a.id, label: `${a.code} ${a.name}` }));
}

export async function spendAccounts(companyId: string) {
  const rows = await db.account.findMany({
    where: { companyId, isActive: true, OR: [{ type: "EXPENSE" }, { type: "ASSET", detailType: { notIn: ["Accounts receivable", "Bank", "Cash"] } }] },
    orderBy: { code: "asc" }, select: { id: true, code: true, name: true },
  });
  return rows.map((a) => ({ id: a.id, label: `${a.code} ${a.name}` }));
}

const toOpen = (cur: string) => (d: { id: string; label: string; date: Date; dueDate: Date; total: bigint; amountPaid: bigint }): OpenDoc => ({
  id: d.id, label: d.label, date: formatDate(d.date), dueDate: formatDate(d.dueDate),
  total: formatAmount(d.total, cur), open: formatAmount(d.total - d.amountPaid, cur), openMinor: String(d.total - d.amountPaid),
});

export async function openInvoices(companyId: string, customerId: string, cur: string) {
  // cur is the customer's currency: every one of their invoices is in it.
  const rows = await db.invoice.findMany({ where: { companyId, customerId, status: "POSTED" }, orderBy: [{ dueDate: "asc" }, { number: "asc" }] });
  return rows.filter((r) => r.amountPaid < r.total).map((r) => toOpen(cur)({ ...r, label: r.number }));
}

export async function openBills(companyId: string, vendorId: string, cur: string) {
  const rows = await db.bill.findMany({ where: { companyId, vendorId, status: "POSTED" }, orderBy: [{ dueDate: "asc" }, { date: "asc" }] });
  return rows.filter((r) => r.amountPaid < r.total).map((r) => toOpen(cur)({ ...r, label: r.billNumber ? `Bill ${r.billNumber}` : `Bill of ${formatDate(r.date)}` }));
}
