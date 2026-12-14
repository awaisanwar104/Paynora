// Every report as one table model, so it can be shown on screen, exported to CSV and saved.
import { db } from "../db";
import { formatDate, isoDate } from "../dates";
import { formatAmount } from "../money";
import { accountBalances, balanceSheet, trialBalance, type AccountBalance } from "../ledger/service";
import { naturalBalance, toLedgerDate } from "../ledger/validate";
import { toHome } from "../fx";
import { fiscalYearStart } from "../dates";
import { AGING_BUCKETS, agingBucket } from "../documents/calc";
import { payablesAging, receivablesAging } from "../documents/service";
import { periods, resolveAsOf, resolveRange, type RangeParams } from "./range";
import type { Permission } from "../permissions";
import { formatDuration, projectFigures } from "../projects/service";
import { payrollSummary } from "../payroll/service";
import {
  budgetReport, contactBalancesReport, estimatesReport, fixedAssetReport, inventoryValuationReport, mileageReport, openInvoicesReport,
  openPurchaseOrdersReport, plByTagReport, salesByItemReport, transactionListReport, unpaidBillsReport,
} from "./more";

export type Cell = bigint | string | null;
export interface ReportRow { label: string; cells: Cell[]; kind?: "section" | "row" | "total" | "grand"; indent?: boolean; href?: string }
export interface Report { title: string; subtitle: string; columns: string[]; rows: ReportRow[]; note?: string; check?: { ok: boolean; text: string } }
export interface Params extends RangeParams { columns?: string; account?: string; budget?: string }
type Company = { id: string; currency: string; fiscalYearStartMonth: number };

export const REPORT_KINDS = {
  "profit-and-loss": { title: "Profit and loss", text: "Income minus expenses for a period, as one column or by month or quarter.", dates: "range", options: ["columns"] },
  "balance-sheet": { title: "Balance sheet", text: "What you own, what you owe and your equity on a date.", dates: "asOf", options: [] },
  "cash-flow": { title: "Cash flow statement", text: "Where cash came from and went: operating, investing and financing.", dates: "range", options: [] },
  "general-ledger": { title: "General ledger", text: "Every posted line, account by account, with running balances.", dates: "range", options: ["account"] },
  "trial-balance": { title: "Trial balance", text: "Every account's debit or credit balance. Proves your books balance.", dates: "asOf", options: [] },
  "sales-by-customer": { title: "Sales by customer", text: "What each customer bought in a period, before and after tax.", dates: "range", options: [] },
  "expenses-by-vendor": { title: "Expenses by vendor", text: "Spending per vendor or payee: bills, expenses and bank lines.", dates: "range", options: [] },
  "ar-aging": { title: "Receivables aging", text: "Unpaid invoices by customer, grouped by days past due.", dates: "none", options: [] },
  "ap-aging": { title: "Payables aging", text: "Unpaid bills by vendor, grouped by days past due.", dates: "none", options: [] },
  "project-profitability": { title: "Project profitability", text: "Income, costs and estimated labour per project, and what each one earns.", dates: "none", options: [] },
  "payroll-summary": { title: "Payroll summary", text: "Gross pay, taxes, deductions and net pay per employee for a period.", dates: "range", options: [] },
  "pl-by-class": { title: "Profit and loss by class", text: "Income and expenses side by side for each class.", dates: "range", options: [] },
  "pl-by-location": { title: "Profit and loss by location", text: "Income and expenses side by side for each location.", dates: "range", options: [] },
  "budget-vs-actual": { title: "Budget vs actual", text: "What you planned against what happened, account by account.", dates: "none", options: ["budget"] },
  "sales-by-item": { title: "Sales by product or service", text: "Quantity, sales, cost and margin for each product or service.", dates: "range", options: [] },
  "inventory-valuation": { title: "Inventory valuation", text: "Stock on hand, average cost and value, with items to reorder.", dates: "none", options: [] },
  "open-invoices": { title: "Open invoices", text: "Every invoice not yet fully paid, oldest due first.", dates: "none", options: [] },
  "unpaid-bills": { title: "Unpaid bills", text: "Every bill not yet fully paid, oldest due first.", dates: "none", options: [] },
  "customer-balances": { title: "Customer balances", text: "What each customer owes, less credits they haven't used.", dates: "none", options: [] },
  "vendor-balances": { title: "Vendor balances", text: "What you owe each vendor, less credits you haven't used.", dates: "none", options: [] },
  "open-purchase-orders": { title: "Open purchase orders", text: "Orders placed with vendors that haven't been billed or closed.", dates: "none", options: [] },
  "estimates": { title: "Estimates", text: "Estimates in a period and where each one stands.", dates: "range", options: [] },
  "transaction-list": { title: "Transaction list", text: "Every journal entry in a period, with where it came from.", dates: "range", options: [] },
  "fixed-asset-register": { title: "Fixed asset register", text: "Each asset's cost, depreciation so far and book value.", dates: "none", options: [] },
  "mileage-log": { title: "Mileage log", text: "Trips in a period, with business distance and its deductible value.", dates: "range", options: [] },
} as const;
export type ReportKind = keyof typeof REPORT_KINDS;
/** Reports that need more than ledger.view: pay is private. */
export const REPORT_PERMISSION: Partial<Record<ReportKind, Permission>> = { "payroll-summary": "payroll.manage" };
export const isReportKind = (k: string): k is ReportKind => k in REPORT_KINDS;

const dayBefore = (d: Date) => new Date(d.getTime() - 86_400_000);

export async function buildReport(kind: ReportKind, company: Company, p: Params, today = new Date()): Promise<Report> {
  const t = toLedgerDate(today);
  const fy = company.fiscalYearStartMonth;
  switch (kind) {
    case "profit-and-loss": return profitAndLossReport(company, resolveRange(p, t, fy), p.columns === "month" || p.columns === "quarter" ? p.columns : "total");
    case "balance-sheet": return balanceSheetReport(company, resolveAsOf(p, t, fy));
    case "trial-balance": return trialBalanceReport(company, resolveAsOf(p, t, fy));
    case "cash-flow": return cashFlowReport(company, resolveRange(p, t, fy));
    case "general-ledger": return generalLedgerReport(company, resolveRange(p, t, fy), p.account);
    case "sales-by-customer": return salesByCustomerReport(company, resolveRange(p, t, fy));
    case "expenses-by-vendor": return expensesByVendorReport(company, resolveRange(p, t, fy));
    case "ar-aging": return agingReport(company, "ar", t);
    case "ap-aging": return agingReport(company, "ap", t);
    case "project-profitability": return projectReport(company);
    case "payroll-summary": return payrollReport(company, resolveRange(p, t, fy));
    case "pl-by-class": return plByTagReport(company, resolveRange(p, t, fy), "class");
    case "pl-by-location": return plByTagReport(company, resolveRange(p, t, fy), "location");
    case "budget-vs-actual": return budgetReport(company, p.budget);
    case "sales-by-item": return salesByItemReport(company, resolveRange(p, t, fy));
    case "inventory-valuation": return inventoryValuationReport(company);
    case "open-invoices": return openInvoicesReport(company);
    case "unpaid-bills": return unpaidBillsReport(company);
    case "customer-balances": return contactBalancesReport(company, "customer");
    case "vendor-balances": return contactBalancesReport(company, "vendor");
    case "open-purchase-orders": return openPurchaseOrdersReport(company);
    case "estimates": return estimatesReport(company, resolveRange(p, t, fy));
    case "transaction-list": return transactionListReport(company, resolveRange(p, t, fy));
    case "fixed-asset-register": return fixedAssetReport(company);
    case "mileage-log": return mileageReport(company, resolveRange(p, t, fy));
  }
}

const span = (r: { from: Date; to: Date }) => `${formatDate(r.from)} to ${formatDate(r.to)}`;
const acctRow = (a: { id: string; code: string; name: string }, cells: Cell[]): ReportRow => ({ label: `${a.code} ${a.name}`, cells, indent: true, href: `/accounts/${a.id}` });

// ---------------------------------------------------------------- profit and loss

async function profitAndLossReport(c: Company, r: { from: Date; to: Date }, by: "total" | "month" | "quarter"): Promise<Report> {
  const cols = by === "total" ? [{ ...r, label: "Total" }] : periods(r.from, r.to, by);
  const sets = await Promise.all(cols.map((p) => accountBalances(c.id, { from: p.from, to: p.to })));
  if (by !== "total") { sets.push(await accountBalances(c.id, r)); cols.push({ ...r, label: "Total" }); }
  const rows: ReportRow[] = [];
  const section = (type: "INCOME" | "EXPENSE", title: string) => {
    const ids = new Set(sets.flatMap((s) => s.filter((a) => a.type === type && a.balance !== 0n).map((a) => a.id)));
    const accts = sets[0].filter((a) => ids.has(a.id));
    rows.push({ label: title, cells: cols.map(() => null), kind: "section" });
    for (const a of accts) rows.push(acctRow(a, sets.map((s) => s.find((x) => x.id === a.id)!.balance)));
    const totals = sets.map((s) => s.filter((a) => a.type === type).reduce((n, a) => n + a.balance, 0n));
    rows.push({ label: `Total ${title.toLowerCase()}`, cells: totals, kind: "total" });
    return totals;
  };
  const inc = section("INCOME", "Income");
  const exp = section("EXPENSE", "Expenses");
  rows.push({ label: "Net income", cells: inc.map((v, i) => v - exp[i]), kind: "grand" });
  return { title: "Profit and loss", subtitle: span(r), columns: cols.map((x) => x.label), rows };
}

// ---------------------------------------------------------------- balance sheet and trial balance

async function balanceSheetReport(c: Company, asOf: Date): Promise<Report> {
  const bs = await balanceSheet(c.id, asOf, fiscalYearStart(asOf, c.fiscalYearStartMonth));
  const rows: ReportRow[] = [];
  const sec = (title: string, list: AccountBalance[], total: bigint, extra: ReportRow[] = []) => {
    rows.push({ label: title, cells: [null], kind: "section" });
    list.forEach((a) => rows.push(acctRow(a, [a.balance])));
    rows.push(...extra);
    rows.push({ label: `Total ${title.toLowerCase()}`, cells: [total], kind: "total" });
  };
  sec("Assets", bs.assets, bs.totalAssets);
  sec("Liabilities", bs.liabilities, bs.totalLiabilities);
  sec("Equity", bs.equity, bs.totalEquity, [
    { label: "Retained earnings (prior years)", cells: [bs.priorEarnings], indent: true },
    { label: "Net income (this fiscal year)", cells: [bs.currentEarnings], indent: true },
  ]);
  rows.push({ label: "Total liabilities and equity", cells: [bs.totalLiabilities + bs.totalEquity], kind: "grand" });
  return { title: "Balance sheet", subtitle: `As of ${formatDate(asOf)}`, columns: ["Amount"], rows, check: { ok: bs.balanced, text: bs.balanced ? "Assets equal liabilities plus equity" : "Out of balance" } };
}

async function trialBalanceReport(c: Company, asOf: Date): Promise<Report> {
  const tb = await trialBalance(c.id, asOf);
  return {
    title: "Trial balance", subtitle: `As of ${formatDate(asOf)}`, columns: ["Debit", "Credit"],
    rows: [
      ...tb.lines.map((l) => ({ ...acctRow(l, [l.tbDebit || null, l.tbCredit || null]), indent: false })),
      { label: "Total", cells: [tb.totalDebit, tb.totalCredit], kind: "grand" as const },
    ],
    check: { ok: tb.balanced, text: tb.balanced ? "Balanced: debits equal credits" : "Out of balance" },
  };
}

// ---------------------------------------------------------------- cash flow (indirect method)

const OPERATING_ASSETS = ["Accounts receivable", "Inventory", "Other current asset"];
const INVESTING_ASSETS = ["Fixed asset", "Other asset"];
const CASH = ["Bank", "Cash"];

async function cashFlowReport(c: Company, r: { from: Date; to: Date }): Promise<Report> {
  const [start, end, pl] = await Promise.all([accountBalances(c.id, { to: dayBefore(r.from) }), accountBalances(c.id, { to: r.to }), accountBalances(c.id, r)]);
  const delta = (a: AccountBalance) => a.balance - (start.find((s) => s.id === a.id)?.balance ?? 0n);
  const netIncome = pl.filter((a) => a.type === "INCOME").reduce((n, a) => n + a.balance, 0n) - pl.filter((a) => a.type === "EXPENSE").reduce((n, a) => n + a.balance, 0n);
  const rows: ReportRow[] = [];
  const block = (title: string, items: { a: AccountBalance; v: bigint }[], lead: ReportRow[] = []) => {
    rows.push({ label: title, cells: [null], kind: "section" }, ...lead);
    const shown = items.filter((x) => x.v !== 0n);
    shown.forEach((x) => {
      const grew = x.a.type === "ASSET" ? x.v < 0n : x.v > 0n; // assets growing use cash; liabilities and equity growing bring it in
      rows.push({ ...acctRow(x.a, [x.v]), label: `${grew ? "Increase" : "Decrease"} in ${x.a.name}` });
    });
    const total = lead.reduce((n, l) => n + (l.cells[0] as bigint), 0n) + shown.reduce((n, x) => n + x.v, 0n);
    rows.push({ label: `Net cash from ${title.toLowerCase().replace(" activities", "")} activities`, cells: [total], kind: "total" });
    return total;
  };
  const operating = block("Operating activities", [
    ...end.filter((a) => a.type === "ASSET" && OPERATING_ASSETS.includes(a.detailType)).map((a) => ({ a, v: -delta(a) })),
    ...end.filter((a) => a.type === "LIABILITY" && a.detailType !== "Long-term liability").map((a) => ({ a, v: delta(a) })),
  ], [{ label: "Net income", cells: [netIncome], indent: true }]);
  const investing = block("Investing activities", end.filter((a) => a.type === "ASSET" && INVESTING_ASSETS.includes(a.detailType)).map((a) => ({ a, v: -delta(a) })));
  const financing = block("Financing activities", [
    ...end.filter((a) => a.type === "LIABILITY" && a.detailType === "Long-term liability").map((a) => ({ a, v: delta(a) })),
    ...end.filter((a) => a.type === "EQUITY").map((a) => ({ a, v: delta(a) })),
  ]);
  const cashStart = start.filter((a) => CASH.includes(a.detailType)).reduce((n, a) => n + a.balance, 0n);
  const cashEnd = end.filter((a) => CASH.includes(a.detailType)).reduce((n, a) => n + a.balance, 0n);
  const net = operating + investing + financing;
  rows.push(
    { label: "Net change in cash", cells: [net], kind: "grand" },
    { label: "Cash at the start", cells: [cashStart] },
    { label: "Cash at the end", cells: [cashEnd], kind: "total" },
  );
  return { title: "Cash flow statement", subtitle: span(r), columns: ["Amount"], rows, check: { ok: net === cashEnd - cashStart, text: net === cashEnd - cashStart ? "Agrees with the change in your bank and cash accounts" : "Doesn't agree with the change in cash" } };
}

// ---------------------------------------------------------------- general ledger

async function generalLedgerReport(c: Company, r: { from: Date; to: Date }, accountId?: string): Promise<Report> {
  const accounts = await db.account.findMany({ where: { companyId: c.id, ...(accountId ? { id: accountId } : {}) }, orderBy: { code: "asc" } });
  const opening = await accountBalances(c.id, { to: dayBefore(r.from) });
  const lines = await db.journalLine.findMany({
    where: { accountId: { in: accounts.map((a) => a.id) }, entry: { companyId: c.id, date: { gte: toLedgerDate(r.from), lte: toLedgerDate(r.to) } } },
    include: { entry: { select: { id: true, number: true, date: true, memo: true } } },
    orderBy: [{ entry: { date: "asc" } }, { entry: { number: "asc" } }, { position: "asc" }],
    take: 20000,
  });
  const rows: ReportRow[] = [];
  for (const a of accounts) {
    const mine = lines.filter((l) => l.accountId === a.id);
    const open = opening.find((o) => o.id === a.id)?.balance ?? 0n;
    if (mine.length === 0 && open === 0n) continue;
    rows.push({ label: `${a.code} ${a.name}`, cells: [null, null, null, null, null], kind: "section", href: `/accounts/${a.id}` });
    rows.push({ label: "Opening balance", cells: [isoDate(r.from), null, null, null, open], indent: true });
    let run = open, dr = 0n, cr = 0n;
    for (const l of mine) {
      run += naturalBalance(a.type, l.debit, l.credit);
      dr += l.debit; cr += l.credit;
      rows.push({ label: `#${l.entry.number} ${l.description || l.entry.memo || ""}`.trim(), cells: [isoDate(l.entry.date), l.entry.memo ?? "", l.debit || null, l.credit || null, run], indent: true, href: `/journal/${l.entry.id}` });
    }
    rows.push({ label: `Total ${a.name}`, cells: [null, null, dr, cr, run], kind: "total" });
  }
  return { title: "General ledger", subtitle: span(r), columns: ["Date", "Memo", "Debit", "Credit", "Balance"], rows, note: lines.length === 20000 ? "Showing the first 20,000 lines. Narrow the dates or pick one account." : undefined };
}

// ---------------------------------------------------------------- by contact

async function salesByCustomerReport(c: Company, r: { from: Date; to: Date }): Promise<Report> {
  const range = { gte: toLedgerDate(r.from), lte: toLedgerDate(r.to) };
  const [invoices, receipts, customers] = await Promise.all([
    db.invoice.findMany({ where: { companyId: c.id, status: "POSTED", date: range }, select: { customerId: true, subtotal: true, total: true, homeTotal: true, fxRate: true, currency: true } }),
    db.salesReceipt.findMany({ where: { companyId: c.id, status: "POSTED", date: range }, select: { customerId: true, subtotal: true, total: true } }),
    db.customer.findMany({ where: { companyId: c.id }, select: { id: true, displayName: true } }),
  ]);
  const by = new Map<string, { label: string; href?: string; n: number; sales: bigint; total: bigint }>();
  const add = (id: string | null, sales: bigint, total: bigint) => {
    const k = id ?? "none";
    const e = by.get(k) ?? { label: id ? customers.find((x) => x.id === id)?.displayName ?? "?" : "No customer (sales receipts)", href: id ? `/sales/customers/${id}` : undefined, n: 0, sales: 0n, total: 0n };
    e.n++; e.sales += sales; e.total += total; by.set(k, e);
  };
  // Foreign invoices count at the rate they were posted at; tax is the rest of the home total.
  for (const i of invoices) add(i.customerId, toHome(i.subtotal, i.fxRate, i.currency, c.currency), i.homeTotal);
  for (const x of receipts) add(x.customerId, x.subtotal, x.total);
  const list = [...by.values()].sort((a, b) => Number(b.sales - a.sales));
  const s = (k: "sales" | "total") => list.reduce((n, x) => n + x[k], 0n);
  return {
    title: "Sales by customer", subtitle: span(r), columns: ["Documents", "Sales", "Tax", "Total"],
    rows: [
      ...list.map((x) => ({ label: x.label, cells: [String(x.n), x.sales, x.total - x.sales, x.total], href: x.href })),
      { label: "Total", cells: [String(list.reduce((n, x) => n + x.n, 0)), s("sales"), s("total") - s("sales"), s("total")], kind: "grand" as const },
    ],
    note: "Invoices and sales receipts dated in the period, excluding void ones, in your home currency.",
  };
}

async function expensesByVendorReport(c: Company, r: { from: Date; to: Date }): Promise<Report> {
  const range = { gte: toLedgerDate(r.from), lte: toLedgerDate(r.to) };
  const [bills, expenses, bank, vendors] = await Promise.all([
    db.bill.groupBy({ by: ["vendorId"], where: { companyId: c.id, status: "POSTED", date: range }, _sum: { homeTotal: true } }),
    db.expense.groupBy({ by: ["vendorId"], where: { companyId: c.id, status: "POSTED", date: range }, _sum: { total: true } }),
    db.bankTransaction.findMany({ where: { companyId: c.id, status: "ADDED", amount: { lt: 0 }, date: range, category: { type: "EXPENSE" } }, select: { payee: true, description: true, amount: true } }),
    db.vendor.findMany({ where: { companyId: c.id }, select: { id: true, displayName: true } }),
  ]);
  const by = new Map<string, { label: string; href?: string; cells: [bigint, bigint, bigint] }>();
  const add = (key: string, label: string, i: 0 | 1 | 2, v: bigint, href?: string) => {
    const e = by.get(key) ?? { label, href, cells: [0n, 0n, 0n] };
    e.cells[i] += v; by.set(key, e);
  };
  const vname = (id: string | null) => (id ? vendors.find((v) => v.id === id)?.displayName ?? "?" : "No vendor");
  bills.forEach((b) => add(`v:${b.vendorId}`, vname(b.vendorId), 0, b._sum.homeTotal ?? 0n, `/expenses/vendors/${b.vendorId}`));
  expenses.forEach((e) => add(e.vendorId ? `v:${e.vendorId}` : "none", vname(e.vendorId), 1, e._sum.total ?? 0n, e.vendorId ? `/expenses/vendors/${e.vendorId}` : undefined));
  bank.forEach((t) => {
    const name = t.payee || t.description;
    const v = vendors.find((x) => x.displayName.toLowerCase() === name.toLowerCase());
    add(v ? `v:${v.id}` : `p:${name.toLowerCase()}`, v?.displayName ?? name, 2, -t.amount, v ? `/expenses/vendors/${v.id}` : undefined);
  });
  const list = [...by.values()].sort((a, b) => Number(b.cells[0] + b.cells[1] + b.cells[2] - (a.cells[0] + a.cells[1] + a.cells[2])));
  const tot = [0, 1, 2].map((i) => list.reduce((n, x) => n + x.cells[i], 0n));
  return {
    title: "Expenses by vendor", subtitle: span(r), columns: ["Bills", "Expenses", "Bank lines", "Total"],
    rows: [
      ...list.map((x) => ({ label: x.label, href: x.href, cells: [x.cells[0] || null, x.cells[1] || null, x.cells[2] || null, x.cells[0] + x.cells[1] + x.cells[2]] as Cell[] })),
      { label: "Total", cells: [...tot, tot[0] + tot[1] + tot[2]], kind: "grand" as const },
    ],
    note: "Bills and expenses dated in the period (not void), plus bank lines added straight to an expense category, by payee.",
  };
}

// ---------------------------------------------------------------- aging

async function agingReport(c: Company, which: "ar" | "ap", today: Date): Promise<Report> {
  const docs = which === "ar"
    ? (await receivablesAging(c.id)).map((d) => ({ ...d, party: d.customer, href: `/sales/customers/${d.customer.id}` }))
    : (await payablesAging(c.id)).map((d) => ({ ...d, party: d.vendor, href: `/expenses/vendors/${d.vendor.id}` }));
  const by = new Map<string, { label: string; href: string; cells: bigint[] }>();
  for (const d of docs) {
    const e = by.get(d.party.id) ?? { label: d.party.displayName, href: d.href, cells: AGING_BUCKETS.map(() => 0n) };
    e.cells[agingBucket(d.dueDate, today)] += d.homeTotal - d.homePaid;
    by.set(d.party.id, e);
  }
  const list = [...by.values()].sort((a, b) => a.label.localeCompare(b.label));
  const totals = AGING_BUCKETS.map((_, i) => list.reduce((n, x) => n + x.cells[i], 0n));
  const sum = (xs: bigint[]) => xs.reduce((n, v) => n + v, 0n);
  return {
    title: which === "ar" ? "Receivables aging" : "Payables aging", subtitle: `As of ${formatDate(today)}`, columns: [...AGING_BUCKETS, "Total"],
    rows: [...list.map((x) => ({ label: x.label, href: x.href, cells: [...x.cells.map((v) => v || null), sum(x.cells)] })), { label: "Total", cells: [...totals, sum(totals)], kind: "grand" as const }],
  };
}

// ---------------------------------------------------------------- CSV

export function reportCsv(r: Report, currency: string): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const cell = (c: Cell) => (c === null ? "" : typeof c === "bigint" ? formatAmount(c, currency).replace(/,/g, "") : c);
  const lines = [[r.title], [r.subtitle], [], ["", ...r.columns], ...r.rows.map((row) => [(row.indent ? "  " : "") + row.label, ...row.cells.map(cell)])];
  return "﻿" + lines.map((l) => l.map((x) => esc(String(x))).join(",")).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- projects and payroll

async function projectReport(c: Company): Promise<Report> {
  const rows = await projectFigures(c.id);
  const sum = (k: "income" | "costs" | "laborCost" | "profit") => rows.reduce((s, r) => s + r[k], 0n);
  const minutes = rows.reduce((s, r) => s + r.minutes, 0);
  return {
    title: "Project profitability",
    subtitle: "All projects to date",
    columns: ["Income", "Costs", "Labour", "Profit", "Hours"],
    rows: [
      ...rows.map((r): ReportRow => ({ label: `${r.name}${r.customer ? ` · ${r.customer}` : ""}${r.status === "COMPLETED" ? " (completed)" : ""}`, cells: [r.income, r.costs, r.laborCost, r.profit, formatDuration(r.minutes)], href: `/projects/${r.id}` })),
      { label: "Total", cells: [sum("income"), sum("costs"), sum("laborCost"), sum("profit"), formatDuration(minutes)], kind: "grand" },
    ],
    note: "Income is invoiced amounts before tax; costs are bills and expenses tagged to the project. Labour is estimated from employees' pay rates for the time they logged.",
  };
}

async function payrollReport(c: Company, r: { from: Date; to: Date }): Promise<Report> {
  const rows = await payrollSummary(c.id, r.from, r.to);
  const sum = (k: "gross" | "employeeTaxes" | "deductions" | "employerTaxes" | "net") => rows.reduce((s, x) => s + x[k], 0n);
  return {
    title: "Payroll summary",
    subtitle: span(r),
    columns: ["Gross pay", "Employee taxes", "Deductions", "Net pay", "Employer taxes", "Total cost"],
    rows: [
      ...rows.map((x): ReportRow => ({ label: x.name, cells: [x.gross, x.employeeTaxes, x.deductions, x.net, x.employerTaxes, x.gross + x.employerTaxes] })),
      { label: "Total", cells: [sum("gross"), sum("employeeTaxes"), sum("deductions"), sum("net"), sum("employerTaxes"), sum("gross") + sum("employerTaxes")], kind: "grand" },
    ],
  };
}
