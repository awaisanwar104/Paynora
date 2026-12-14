// Part 5 reports: tags, budgets, products and stock, open documents, balances, logs and registers.
// Money cells are home-currency amounts; a document's own foreign amount is shown as text.
import { db } from "../db";
import { formatDate, isoDate } from "../dates";
import { formatAmount } from "../money";
import { accountBalances, type AccountBalance } from "../ledger/service";
import { toLedgerDate } from "../ledger/validate";
import { formatQuantity } from "../documents/calc";
import { decimalToMilli } from "../documents/service";
import { toHome } from "../fx";
import { budgetVsActual } from "../tracking/service";
import type { Cell, Report, ReportRow } from "./build";

type Company = { id: string; currency: string; fiscalYearStartMonth: number };
type Range = { from: Date; to: Date };

const span = (r: Range) => `${formatDate(r.from)} to ${formatDate(r.to)}`;
const range = (r: Range) => ({ gte: toLedgerDate(r.from), lte: toLedgerDate(r.to) });
const sum = (xs: bigint[]) => xs.reduce((n, v) => n + v, 0n);
const foreign = (amount: bigint, currency: string, home: string) => (currency === home ? "" : `${formatAmount(amount, currency)} ${currency}`);
const grand = (label: string, cells: Cell[]): ReportRow => ({ label, cells, kind: "grand" });

// ---------------------------------------------------------------- profit and loss by class or location

export async function plByTagReport(c: Company, r: Range, kind: "class" | "location"): Promise<Report> {
  const tags = kind === "class"
    ? await db.trackingClass.findMany({ where: { companyId: c.id }, orderBy: { name: "asc" } })
    : await db.location.findMany({ where: { companyId: c.id }, orderBy: { name: "asc" } });
  const key = kind === "class" ? "classId" : "locationId";
  const cols = [...tags.map((t) => ({ id: t.id, label: t.name })), { id: "none", label: `No ${kind}` }];
  const sets = await Promise.all(cols.map((t) => accountBalances(c.id, r, { [key]: t.id })));
  const plOf = (s: AccountBalance[]) => s.some((a) => (a.type === "INCOME" || a.type === "EXPENSE") && a.balance !== 0n);
  const keep = cols.map((_, i) => plOf(sets[i]) || i === cols.length - 1);
  const shownCols = cols.filter((_, i) => keep[i]);
  const shownSets = sets.filter((_, i) => keep[i]);
  const total = await accountBalances(c.id, r);
  const all = [...shownSets, total];
  const rows: ReportRow[] = [];
  const section = (type: "INCOME" | "EXPENSE", title: string) => {
    const ids = new Set(all.flatMap((s) => s.filter((a) => a.type === type && a.balance !== 0n).map((a) => a.id)));
    rows.push({ label: title, cells: all.map(() => null), kind: "section" });
    for (const a of total.filter((x) => ids.has(x.id))) rows.push({ label: `${a.code} ${a.name}`, cells: all.map((s) => s.find((x) => x.id === a.id)!.balance), indent: true, href: `/accounts/${a.id}` });
    const t = all.map((s) => s.filter((a) => a.type === type).reduce((n, a) => n + a.balance, 0n));
    rows.push({ label: `Total ${title.toLowerCase()}`, cells: t, kind: "total" });
    return t;
  };
  const inc = section("INCOME", "Income");
  const exp = section("EXPENSE", "Expenses");
  rows.push(grand("Net income", inc.map((v, i) => v - exp[i])));
  return {
    title: `Profit and loss by ${kind}`, subtitle: span(r), columns: [...shownCols.map((x) => x.label), "Total"], rows,
    note: tags.length === 0 ? `You haven't set up any ${kind === "class" ? "classes" : "locations"} yet. Add them in Settings, then pick one on invoices, bills, expenses and journal entries.` : `Lines without a ${kind} are under "No ${kind}". Columns with no income or expenses in the period are left out.`,
  };
}

// ---------------------------------------------------------------- budget vs actual

export async function budgetReport(c: Company, budgetId?: string): Promise<Report> {
  const id = budgetId || (await db.budget.findFirst({ where: { companyId: c.id }, orderBy: [{ fiscalYear: "desc" }, { name: "asc" }] }))?.id;
  const data = id ? await budgetVsActual(c.id, id, c.fiscalYearStartMonth) : null;
  if (!data) return { title: "Budget vs actual", subtitle: "No budget", columns: ["Budget", "Actual", "Over or under", "% of budget"], rows: [], note: "You haven't made a budget yet. Make one in Settings → Budgets." };
  const { budget, months, rows: lines } = data;
  const rows: ReportRow[] = [];
  const pct = (a: bigint, b: bigint) => (b === 0n ? "" : `${(Number((a * 1000n) / b) / 10).toFixed(1)}%`);
  const section = (type: "INCOME" | "EXPENSE", title: string) => {
    const mine = lines.filter((l) => l.account.type === type);
    rows.push({ label: title, cells: [null, null, null, null], kind: "section" });
    for (const l of mine) {
      const b = sum(l.budgeted), a = sum(l.actual);
      rows.push({ label: `${l.account.code} ${l.account.name}`, cells: [b, a, a - b, pct(a, b)], indent: true, href: `/accounts/${l.account.id}` });
    }
    const b = sum(mine.map((l) => sum(l.budgeted))), a = sum(mine.map((l) => sum(l.actual)));
    rows.push({ label: `Total ${title.toLowerCase()}`, cells: [b, a, a - b, pct(a, b)], kind: "total" });
    return [b, a];
  };
  const [bi, ai] = section("INCOME", "Income");
  const [be, ae] = section("EXPENSE", "Expenses");
  rows.push(grand("Net income", [bi - be, ai - ae, ai - ae - (bi - be), pct(ai - ae, bi - be)]));
  const tag = budget.class ? ` · class ${budget.class.name}` : budget.location ? ` · location ${budget.location.name}` : "";
  return {
    title: `Budget vs actual: ${budget.name}`, subtitle: `${formatDate(months[0].from)} to ${formatDate(months[11].to)}${tag}`,
    columns: ["Budget", "Actual", "Over or under", "% of budget"], rows,
    note: "For income, a positive difference means you earned more than planned; for expenses, it means you spent more.",
  };
}

// ---------------------------------------------------------------- sales by product or service

export async function salesByItemReport(c: Company, r: Range): Promise<Report> {
  const where = { status: "POSTED" as const, companyId: c.id, date: range(r) };
  const [inv, rec, cn] = await Promise.all([
    db.invoiceLine.findMany({ where: { invoice: where }, select: { itemId: true, quantity: true, amount: true, costAmount: true, item: { select: { name: true } }, invoice: { select: { currency: true, fxRate: true } } } }),
    db.salesReceiptLine.findMany({ where: { receipt: where }, select: { itemId: true, quantity: true, amount: true, costAmount: true, item: { select: { name: true } } } }),
    db.creditNoteLine.findMany({ where: { creditNote: where }, select: { itemId: true, quantity: true, amount: true, costAmount: true, item: { select: { name: true } }, creditNote: { select: { currency: true, fxRate: true } } } }),
  ]);
  const by = new Map<string, { label: string; href?: string; qty: bigint; sales: bigint; cost: bigint }>();
  const add = (itemId: string | null, name: string | undefined, qty: bigint, sales: bigint, cost: bigint) => {
    const k = itemId ?? "none";
    const e = by.get(k) ?? { label: name ?? "No product or service", href: itemId ? `/sales/items/${itemId}` : undefined, qty: 0n, sales: 0n, cost: 0n };
    e.qty += qty; e.sales += sales; e.cost += cost; by.set(k, e);
  };
  for (const l of inv) add(l.itemId, l.item?.name, decimalToMilli(l.quantity), toHome(l.amount, l.invoice.fxRate, l.invoice.currency, c.currency), l.costAmount);
  for (const l of rec) add(l.itemId, l.item?.name, l.quantity, l.amount, l.costAmount);
  for (const l of cn) add(l.itemId, l.item?.name, -l.quantity, -toHome(l.amount, l.creditNote.fxRate, l.creditNote.currency, c.currency), -l.costAmount);
  const list = [...by.values()].sort((a, b) => Number(b.sales - a.sales));
  const t = { sales: sum(list.map((x) => x.sales)), cost: sum(list.map((x) => x.cost)) };
  return {
    title: "Sales by product or service", subtitle: span(r), columns: ["Quantity", "Sales", "Cost of sales", "Gross margin"],
    rows: [
      ...list.map((x): ReportRow => ({ label: x.label, href: x.href, cells: [formatQuantity(x.qty), x.sales, x.cost || null, x.sales - x.cost] })),
      grand("Total", [null, t.sales, t.cost, t.sales - t.cost]),
    ],
    note: "Invoices and sales receipts dated in the period, less credit notes, before tax. Cost of sales is filled in for stock-tracked products.",
  };
}

// ---------------------------------------------------------------- inventory valuation

export async function inventoryValuationReport(c: Company): Promise<Report> {
  const items = await db.item.findMany({ where: { companyId: c.id, type: "INVENTORY" }, orderBy: { name: "asc" } });
  const value = sum(items.map((i) => i.stockValue));
  const accountIds = [...new Set(items.map((i) => i.assetAccountId).filter((x): x is string => !!x))];
  const books = (await accountBalances(c.id)).filter((a) => accountIds.includes(a.id)).reduce((n, a) => n + a.balance, 0n);
  const ok = books === value;
  return {
    title: "Inventory valuation", subtitle: `As of ${formatDate(new Date())}`, columns: ["On hand", "Average cost", "Value", "Reorder point", ""],
    rows: [
      ...items.map((i): ReportRow => ({
        label: `${i.name}${i.sku ? ` (${i.sku})` : ""}${i.isActive ? "" : " (inactive)"}`, href: `/sales/items/${i.id}`,
        cells: [formatQuantity(i.qtyOnHand), i.qtyOnHand > 0n ? (i.stockValue * 1000n) / i.qtyOnHand : null, i.stockValue, i.reorderPoint == null ? "" : formatQuantity(i.reorderPoint), i.reorderPoint != null && i.qtyOnHand <= i.reorderPoint ? "Reorder" : ""],
      })),
      grand("Total", [null, null, value, null, null]),
    ],
    check: items.length ? { ok, text: ok ? "Agrees with your inventory accounts" : `Your inventory accounts show ${formatAmount(books, c.currency)}: a journal entry may have been posted to them directly` } : undefined,
  };
}

// ---------------------------------------------------------------- open documents

export async function openInvoicesReport(c: Company): Promise<Report> {
  const list = await db.invoice.findMany({ where: { companyId: c.id, status: "POSTED" }, include: { customer: { select: { displayName: true } } }, orderBy: [{ dueDate: "asc" }, { number: "asc" }] });
  const open = list.filter((i) => i.amountPaid < i.total);
  return {
    title: "Open invoices", subtitle: `As of ${formatDate(new Date())}`, columns: ["Date", "Due", "Customer", "In its currency", "Open"],
    rows: [
      ...open.map((i): ReportRow => ({ label: `Invoice ${i.number}`, href: `/sales/invoices/${i.id}`, cells: [isoDate(i.date), isoDate(i.dueDate), i.customer.displayName, foreign(i.total - i.amountPaid, i.currency, c.currency), i.homeTotal - i.homePaid] })),
      grand("Total", [null, null, null, null, sum(open.map((i) => i.homeTotal - i.homePaid))]),
    ],
  };
}

export async function unpaidBillsReport(c: Company): Promise<Report> {
  const list = await db.bill.findMany({ where: { companyId: c.id, status: "POSTED" }, include: { vendor: { select: { displayName: true } } }, orderBy: [{ dueDate: "asc" }, { date: "asc" }] });
  const open = list.filter((b) => b.amountPaid < b.total);
  return {
    title: "Unpaid bills", subtitle: `As of ${formatDate(new Date())}`, columns: ["Date", "Due", "Vendor", "In its currency", "Open"],
    rows: [
      ...open.map((b): ReportRow => ({ label: b.billNumber ? `Bill ${b.billNumber}` : "Bill", href: `/expenses/bills/${b.id}`, cells: [isoDate(b.date), isoDate(b.dueDate), b.vendor.displayName, foreign(b.total - b.amountPaid, b.currency, c.currency), b.homeTotal - b.homePaid] })),
      grand("Total", [null, null, null, null, sum(open.map((b) => b.homeTotal - b.homePaid))]),
    ],
  };
}

export async function contactBalancesReport(c: Company, which: "customer" | "vendor"): Promise<Report> {
  const rows: { label: string; href: string; currency: string | null; open: bigint; credits: bigint }[] = [];
  if (which === "customer") {
    const list = await db.customer.findMany({
      where: { companyId: c.id },
      include: { invoices: { where: { status: "POSTED" }, select: { homeTotal: true, homePaid: true } }, creditNotes: { where: { status: "POSTED" }, select: { homeTotal: true, homeUsed: true } } },
      orderBy: { displayName: "asc" },
    });
    for (const x of list) rows.push({ label: x.displayName, href: `/sales/customers/${x.id}`, currency: x.currency, open: sum(x.invoices.map((i) => i.homeTotal - i.homePaid)), credits: sum(x.creditNotes.map((n) => n.homeTotal - n.homeUsed)) });
  } else {
    const list = await db.vendor.findMany({
      where: { companyId: c.id },
      include: { bills: { where: { status: "POSTED" }, select: { homeTotal: true, homePaid: true } }, vendorCredits: { where: { status: "POSTED" }, select: { homeTotal: true, homeUsed: true } } },
      orderBy: { displayName: "asc" },
    });
    for (const x of list) rows.push({ label: x.displayName, href: `/expenses/vendors/${x.id}`, currency: x.currency, open: sum(x.bills.map((b) => b.homeTotal - b.homePaid)), credits: sum(x.vendorCredits.map((n) => n.homeTotal - n.homeUsed)) });
  }
  const shown = rows.filter((r) => r.open !== 0n || r.credits !== 0n);
  return {
    title: which === "customer" ? "Customer balances" : "Vendor balances", subtitle: `As of ${formatDate(new Date())}`,
    columns: [which === "customer" ? "Open invoices" : "Open bills", "Unused credits", "Balance"],
    rows: [
      ...shown.map((r): ReportRow => ({ label: r.currency ? `${r.label} (${r.currency})` : r.label, href: r.href, cells: [r.open, r.credits ? -r.credits : null, r.open - r.credits] })),
      grand("Total", [sum(shown.map((r) => r.open)), -sum(shown.map((r) => r.credits)), sum(shown.map((r) => r.open - r.credits))]),
    ],
    note: which === "customer" ? "What each customer owes you, less credit notes they haven't used yet." : "What you owe each vendor, less vendor credits you haven't used yet.",
  };
}

export async function openPurchaseOrdersReport(c: Company): Promise<Report> {
  const list = await db.purchaseOrder.findMany({ where: { companyId: c.id, status: "OPEN" }, include: { vendor: { select: { displayName: true } } }, orderBy: [{ date: "asc" }, { number: "asc" }] });
  const home = list.filter((p) => p.currency === c.currency);
  return {
    title: "Open purchase orders", subtitle: `As of ${formatDate(new Date())}`, columns: ["Date", "Expected", "Vendor", "In its currency", "Total"],
    rows: [
      ...list.map((p): ReportRow => ({ label: `PO ${p.number}`, href: `/expenses/purchase-orders/${p.id}`, cells: [isoDate(p.date), p.expectedDate ? isoDate(p.expectedDate) : "", p.vendor.displayName, foreign(p.total, p.currency, c.currency), p.currency === c.currency ? p.total : null] })),
      grand(`Total in ${c.currency}`, [null, null, null, null, sum(home.map((p) => p.total))]),
    ],
    note: list.length !== home.length ? "Orders in other currencies show their own amount; they get a rate when you turn them into a bill." : undefined,
  };
}

export async function estimatesReport(c: Company, r: Range): Promise<Report> {
  const list = await db.estimate.findMany({ where: { companyId: c.id, date: range(r) }, include: { customer: { select: { displayName: true } } }, orderBy: [{ date: "asc" }, { number: "asc" }] });
  const label = { PENDING: "Pending", ACCEPTED: "Accepted", DECLINED: "Declined", INVOICED: "Invoiced" } as const;
  const counts = Object.entries(label).map(([k, v]) => `${list.filter((e) => e.status === k).length} ${v.toLowerCase()}`).join(", ");
  return {
    title: "Estimates", subtitle: span(r), columns: ["Date", "Customer", "Status", "In its currency", "Total"],
    rows: list.map((e): ReportRow => ({ label: `Estimate ${e.number}`, href: `/sales/estimates/${e.id}`, cells: [isoDate(e.date), e.customer.displayName, label[e.status], foreign(e.total, e.currency, c.currency), e.currency === c.currency ? e.total : null] })),
    note: list.length ? `${counts}.` : "No estimates in this period.",
  };
}

// ---------------------------------------------------------------- lists and registers

export async function transactionListReport(c: Company, r: Range): Promise<Report> {
  const entries = await db.journalEntry.findMany({
    where: { companyId: c.id, date: range(r) },
    include: { lines: { select: { debit: true } } },
    orderBy: [{ date: "asc" }, { number: "asc" }], take: 5000,
  });
  return {
    title: "Transaction list", subtitle: span(r), columns: ["Date", "Source", "Memo", "Status", "Amount"],
    rows: entries.map((e): ReportRow => ({ label: `#${e.number}`, href: `/journal/${e.id}`, cells: [isoDate(e.date), e.source, e.memo ?? "", e.status === "REVERSED" ? "Reversed" : "", sum(e.lines.map((l) => l.debit))] })),
    note: entries.length === 5000 ? "Showing the first 5,000 entries. Narrow the dates." : `${entries.length} journal entries.`,
  };
}

export async function mileageReport(c: Company, r: Range): Promise<Report> {
  const trips = await db.mileageTrip.findMany({ where: { companyId: c.id, date: range(r) }, include: { customer: { select: { displayName: true } } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] });
  const biz = trips.filter((t) => t.business);
  const unit = trips[0]?.unit ?? "mi";
  return {
    title: "Mileage log", subtitle: span(r), columns: ["Date", "Driver", "Route", "Distance", "Type", "Deductible"],
    rows: [
      ...trips.map((t): ReportRow => ({
        label: t.purpose + (t.customer ? ` · ${t.customer.displayName}` : ""), href: "/mileage",
        cells: [isoDate(t.date), t.driver + (t.vehicle ? ` (${t.vehicle})` : ""), [t.origin, t.destination].filter(Boolean).join(" → "), `${formatQuantity(t.distance)} ${t.unit}`, t.business ? "Business" : "Personal", t.amount || null],
      })),
      grand("Total business", [null, null, null, `${formatQuantity(sum(biz.map((t) => t.distance)))} ${unit}`, null, sum(biz.map((t) => t.amount))]),
    ],
    note: "Deductible is business distance times the rate when the trip was logged. It's for your records and tax return; it isn't posted to your books.",
  };
}

export async function fixedAssetReport(c: Company): Promise<Report> {
  const list = await db.fixedAsset.findMany({ where: { companyId: c.id }, orderBy: [{ status: "asc" }, { name: "asc" }] });
  const active = list.filter((a) => a.status === "ACTIVE");
  return {
    title: "Fixed asset register", subtitle: `As of ${formatDate(new Date())}`, columns: ["Purchased", "Life", "Cost", "Depreciated", "Book value", "Status"],
    rows: [
      ...list.map((a): ReportRow => ({
        label: a.name, href: `/assets/${a.id}`,
        cells: [isoDate(a.purchaseDate), `${a.lifeMonths} months`, a.cost, a.depreciated, a.status === "ACTIVE" ? a.cost - a.depreciated : null, a.status === "ACTIVE" ? "In use" : `Disposed ${a.disposedAt ? isoDate(a.disposedAt) : ""}`.trim()],
      })),
      grand("Total in use", [null, null, sum(active.map((a) => a.cost)), sum(active.map((a) => a.depreciated)), sum(active.map((a) => a.cost - a.depreciated)), null]),
    ],
  };
}
