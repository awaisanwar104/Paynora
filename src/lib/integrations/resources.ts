// The public API's resources: how records are read, created and shown as JSON.
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { formatFxRate } from "../fx";
import { createExpense, createInvoice, saveCustomer, saveVendor } from "../documents/service";
import { postJournalEntry } from "../ledger/service";
import { logTime, saveProject } from "../projects/service";
import { parseQuantity } from "../documents/calc";
import { buildReport, isReportKind, REPORT_KINDS, REPORT_PERMISSION, type Report } from "../reports/build";
import { ApiError, dateIn, day, money, moneyIn, notFound, paging, readJson, type ApiContext } from "./api";

const str = z.string().trim().max(300);
const opt = str.optional().nullable();

// ---------------------------------------------------------------- shapes

type CustomerRow = Prisma.CustomerGetPayload<object>;
const customerJson = (c: CustomerRow) => ({
  id: c.id, object: "customer", display_name: c.displayName, company_name: c.companyName, email: c.email, phone: c.phone,
  billing_address: c.billingAddress, terms_days: c.terms, currency: c.currency, is_active: c.isActive, created_at: c.createdAt,
});

type VendorRow = Prisma.VendorGetPayload<object>;
const vendorJson = (v: VendorRow) => ({
  id: v.id, object: "vendor", display_name: v.displayName, company_name: v.companyName, email: v.email, phone: v.phone,
  address: v.address, terms_days: v.terms, currency: v.currency, is_active: v.isActive, created_at: v.createdAt,
});

type InvoiceRow = Prisma.InvoiceGetPayload<{ include: { lines: true; customer: true } }>;
const invoiceJson = (i: InvoiceRow, home: string, cur = i.currency) => ({
  id: i.id, object: "invoice", number: i.number, customer: { id: i.customerId, display_name: i.customer.displayName },
  project_id: i.projectId, date: day(i.date), due_date: day(i.dueDate), memo: i.memo, currency: cur,
  exchange_rate: cur === home ? null : formatFxRate(i.fxRate), home_total: money(i.homeTotal, home),
  subtotal: money(i.subtotal, cur), tax_total: money(i.taxTotal, cur), total: money(i.total, cur),
  amount_paid: money(i.amountPaid, cur), balance_due: money(i.status === "VOID" ? 0n : i.total - i.amountPaid, cur),
  status: i.status === "VOID" ? "void" : i.amountPaid >= i.total ? "paid" : i.amountPaid > 0n ? "partial" : "open",
  journal_entry_id: i.journalEntryId,
  lines: i.lines.sort((a, b) => a.position - b.position).map((l) => ({
    description: l.description, quantity: l.quantity.toString(), unit_price: money(l.unitPrice, cur), amount: money(l.amount, cur),
    account_id: l.accountId, item_id: l.itemId, tax_rate_id: l.taxRateId, tax_amount: money(l.taxAmount, cur),
  })),
  created_at: i.createdAt,
});

// ---------------------------------------------------------------- company and accounts

export async function getCompany(ctx: ApiContext) {
  const c = await db.company.findUniqueOrThrow({ where: { id: ctx.companyId } });
  return { id: c.id, object: "company", name: c.name, legal_name: c.legalName, currency: c.currency, country: c.country, fiscal_year_start_month: c.fiscalYearStartMonth, lock_date: day(c.lockDate) };
}

export async function listAccounts(ctx: ApiContext) {
  const rows = await db.account.findMany({ where: { companyId: ctx.companyId }, orderBy: { code: "asc" } });
  return { data: rows.map((a) => ({ id: a.id, object: "account", code: a.code, name: a.name, type: a.type.toLowerCase(), detail_type: a.detailType, parent_id: a.parentId, is_active: a.isActive })) };
}

// ---------------------------------------------------------------- contacts

const contactSchema = z.object({
  display_name: str.min(1),
  company_name: opt, email: z.string().trim().email().max(200).optional().nullable(), phone: opt, address: opt,
  terms_days: z.number().int().min(0).max(365).optional().nullable(), notes: z.string().max(2000).optional().nullable(),
});

const contactInput = (b: z.infer<typeof contactSchema>) => ({
  displayName: b.display_name, companyName: b.company_name ?? null, email: b.email ?? null, phone: b.phone ?? null,
  address: b.address ?? null, terms: b.terms_days ?? null, notes: b.notes ?? null,
});

export async function listCustomers(ctx: ApiContext) {
  const p = paging(ctx.url);
  const q = ctx.url.searchParams.get("q");
  const rows = await db.customer.findMany({ where: { companyId: ctx.companyId, ...(q ? { displayName: { contains: q, mode: "insensitive" } } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: p.take, cursor: p.cursor, skip: p.skip });
  const page = p.page(rows);
  return { ...page, data: page.data.map(customerJson) };
}

export async function getCustomer(ctx: ApiContext, id: string) {
  const c = await db.customer.findFirst({ where: { id, companyId: ctx.companyId } });
  return c ? customerJson(c) : notFound("Customer");
}

export async function createCustomerApi(req: Request, ctx: ApiContext) {
  const b = await readJson(req, contactSchema);
  return customerJson(await saveCustomer(ctx.companyId, ctx.actor, contactInput(b)));
}

export async function listVendors(ctx: ApiContext) {
  const p = paging(ctx.url);
  const rows = await db.vendor.findMany({ where: { companyId: ctx.companyId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: p.take, cursor: p.cursor, skip: p.skip });
  const page = p.page(rows);
  return { ...page, data: page.data.map(vendorJson) };
}

export async function createVendorApi(req: Request, ctx: ApiContext) {
  const b = await readJson(req, contactSchema);
  return vendorJson(await saveVendor(ctx.companyId, ctx.actor, contactInput(b)));
}

// ---------------------------------------------------------------- invoices

const amountField = z.union([z.string(), z.number()]);

const invoiceSchema = z.object({
  customer_id: z.string().min(1),
  date: z.string(),
  due_date: z.string().optional().nullable(),
  memo: z.string().max(2000).optional().nullable(),
  project_id: z.string().optional().nullable(),
  lines: z.array(z.object({
    item_id: z.string().optional().nullable(),
    account_id: z.string().optional().nullable(),
    description: z.string().max(500).default(""),
    quantity: amountField.default("1"),
    unit_price: amountField,
    tax_rate_id: z.string().optional().nullable(),
  })).min(1).max(200),
});

export async function listInvoices(ctx: ApiContext) {
  const p = paging(ctx.url);
  const customer = ctx.url.searchParams.get("customer_id");
  const rows = await db.invoice.findMany({
    where: { companyId: ctx.companyId, ...(customer ? { customerId: customer } : {}) },
    include: { lines: true, customer: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: p.take, cursor: p.cursor, skip: p.skip,
  });
  const page = p.page(rows);
  return { ...page, data: page.data.map((i) => invoiceJson(i, ctx.currency)) };
}

export async function getInvoice(ctx: ApiContext, id: string) {
  const i = await db.invoice.findFirst({ where: { id, companyId: ctx.companyId }, include: { lines: true, customer: true } });
  return i ? invoiceJson(i, ctx.currency) : notFound("Invoice");
}

export async function createInvoiceApi(req: Request, ctx: ApiContext) {
  const b = await readJson(req, invoiceSchema);
  const inv = await createInvoice(ctx.companyId, ctx.actor, {
    customerId: b.customer_id,
    date: dateIn(b.date, "date"),
    dueDate: b.due_date ? dateIn(b.due_date, "due_date") : null,
    memo: b.memo ?? null,
    projectId: b.project_id ?? null,
    lines: b.lines.map((l, i) => {
      let quantity: bigint | null;
      try { quantity = parseQuantity(String(l.quantity)); } catch { quantity = null; }
      if (quantity === null) throw new ApiError(422, "invalid", `lines.${i}.quantity: "${l.quantity}" isn't a quantity.`);
      return { itemId: l.item_id ?? null, accountId: l.account_id ?? null, description: l.description, quantity, unitPrice: moneyIn(l.unit_price, ctx.currency, `lines.${i}.unit_price`), taxRateId: l.tax_rate_id ?? null };
    }),
  });
  return getInvoice(ctx, inv.id);
}

// ---------------------------------------------------------------- bills, expenses, journal

export async function listBills(ctx: ApiContext) {
  const p = paging(ctx.url);
  const rows = await db.bill.findMany({ where: { companyId: ctx.companyId }, include: { vendor: true, lines: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: p.take, cursor: p.cursor, skip: p.skip });
  const page = p.page(rows);
  const cur = ctx.currency;
  return {
    ...page,
    data: page.data.map((b) => ({
      id: b.id, object: "bill", vendor: { id: b.vendorId, display_name: b.vendor.displayName }, bill_number: b.billNumber, project_id: b.projectId,
      date: day(b.date), due_date: day(b.dueDate), currency: b.currency, exchange_rate: b.currency === cur ? null : formatFxRate(b.fxRate),
      total: money(b.total, b.currency), amount_paid: money(b.amountPaid, b.currency), home_total: money(b.homeTotal, cur), status: b.status.toLowerCase(),
      lines: b.lines.map((l) => ({ account_id: l.accountId, description: l.description, amount: money(l.amount, b.currency) })), journal_entry_id: b.journalEntryId, created_at: b.createdAt,
    })),
  };
}

const expenseSchema = z.object({
  date: z.string(),
  payment_account_id: z.string().min(1),
  vendor_id: z.string().optional().nullable(),
  project_id: z.string().optional().nullable(),
  reference: opt,
  memo: z.string().max(2000).optional().nullable(),
  lines: z.array(z.object({ account_id: z.string().min(1), amount: amountField, description: z.string().max(300).default("") })).min(1).max(100),
});

export async function listExpenses(ctx: ApiContext) {
  const p = paging(ctx.url);
  const rows = await db.expense.findMany({ where: { companyId: ctx.companyId }, include: { vendor: true, lines: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: p.take, cursor: p.cursor, skip: p.skip });
  const page = p.page(rows);
  return { ...page, data: page.data.map((e) => expenseJson(e, ctx.currency)) };
}

function expenseJson(e: Prisma.ExpenseGetPayload<{ include: { vendor: true; lines: true } }>, cur: string) {
  return {
    id: e.id, object: "expense", vendor: e.vendor ? { id: e.vendor.id, display_name: e.vendor.displayName } : null, project_id: e.projectId,
    date: day(e.date), payment_account_id: e.paymentAccountId, reference: e.reference, memo: e.memo, total: money(e.total, cur), status: e.status.toLowerCase(),
    lines: e.lines.map((l) => ({ account_id: l.accountId, description: l.description, amount: money(l.amount, cur) })), journal_entry_id: e.journalEntryId, created_at: e.createdAt,
  };
}

export async function createExpenseApi(req: Request, ctx: ApiContext) {
  const b = await readJson(req, expenseSchema);
  const e = await createExpense(ctx.companyId, ctx.actor, {
    date: dateIn(b.date, "date"), paymentAccountId: b.payment_account_id, vendorId: b.vendor_id ?? null, projectId: b.project_id ?? null,
    reference: b.reference ?? null, memo: b.memo ?? null,
    lines: b.lines.map((l, i) => ({ accountId: l.account_id, amount: moneyIn(l.amount, ctx.currency, `lines.${i}.amount`), description: l.description })),
  });
  return expenseJson(await db.expense.findUniqueOrThrow({ where: { id: e.id }, include: { vendor: true, lines: true } }), ctx.currency);
}

type EntryRow = Prisma.JournalEntryGetPayload<{ include: { lines: true } }>;
const entryJson = (e: EntryRow, cur: string) => ({
  id: e.id, object: "journal_entry", number: e.number, date: day(e.date), memo: e.memo, reference: e.reference, source: e.source,
  status: e.status.toLowerCase(), reversal_of_id: e.reversalOfId,
  lines: e.lines.sort((a, b) => a.position - b.position).map((l) => ({ account_id: l.accountId, description: l.description, debit: money(l.debit, cur), credit: money(l.credit, cur) })),
  created_at: e.createdAt,
});

export async function listJournalEntries(ctx: ApiContext) {
  const p = paging(ctx.url);
  const from = ctx.url.searchParams.get("from"), to = ctx.url.searchParams.get("to");
  const date = { ...(from ? { gte: dateIn(from, "from") } : {}), ...(to ? { lte: dateIn(to, "to") } : {}) };
  const rows = await db.journalEntry.findMany({
    where: { companyId: ctx.companyId, ...(from || to ? { date } : {}) },
    include: { lines: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: p.take, cursor: p.cursor, skip: p.skip,
  });
  const page = p.page(rows);
  return { ...page, data: page.data.map((e) => entryJson(e, ctx.currency)) };
}

const entrySchema = z.object({
  date: z.string(), memo: z.string().max(500).optional().nullable(), reference: opt,
  lines: z.array(z.object({ account_id: z.string().min(1), debit: amountField.optional(), credit: amountField.optional(), description: opt })).min(2).max(200),
});

export async function createJournalEntryApi(req: Request, ctx: ApiContext) {
  const b = await readJson(req, entrySchema);
  const e = await postJournalEntry(ctx.companyId, ctx.actor, {
    date: dateIn(b.date, "date"), memo: b.memo ?? undefined, reference: b.reference ?? undefined,
    lines: b.lines.map((l, i) => ({
      accountId: l.account_id,
      debit: l.debit == null ? 0n : moneyIn(l.debit, ctx.currency, `lines.${i}.debit`),
      credit: l.credit == null ? 0n : moneyIn(l.credit, ctx.currency, `lines.${i}.credit`),
      description: l.description ?? undefined,
    })),
  });
  return entryJson(e, ctx.currency);
}

// ---------------------------------------------------------------- projects and time

export async function listProjects(ctx: ApiContext) {
  const rows = await db.project.findMany({ where: { companyId: ctx.companyId }, orderBy: { name: "asc" } });
  return { data: rows.map((p) => ({ id: p.id, object: "project", name: p.name, customer_id: p.customerId, status: p.status.toLowerCase(), hourly_rate: money(p.hourlyRate, ctx.currency), budget: money(p.budget, ctx.currency), created_at: p.createdAt })) };
}

const projectSchema = z.object({ name: str.min(1), customer_id: z.string().optional().nullable(), hourly_rate: amountField.optional().nullable(), budget: amountField.optional().nullable(), notes: z.string().max(2000).optional().nullable() });

export async function createProjectApi(req: Request, ctx: ApiContext) {
  const b = await readJson(req, projectSchema);
  const p = await saveProject(ctx.companyId, ctx.actor, {
    name: b.name, customerId: b.customer_id ?? null, notes: b.notes ?? null,
    hourlyRate: b.hourly_rate == null ? null : moneyIn(b.hourly_rate, ctx.currency, "hourly_rate"),
    budget: b.budget == null ? null : moneyIn(b.budget, ctx.currency, "budget"),
  });
  return { id: p.id, object: "project", name: p.name, customer_id: p.customerId, status: p.status.toLowerCase(), hourly_rate: money(p.hourlyRate, ctx.currency), budget: money(p.budget, ctx.currency), created_at: p.createdAt };
}

type TimeRow = Prisma.TimeEntryGetPayload<object>;
const timeJson = (t: TimeRow, cur: string) => ({
  id: t.id, object: "time_entry", date: day(t.date), minutes: t.minutes, person_name: t.personName, employee_id: t.employeeId,
  customer_id: t.customerId, project_id: t.projectId, item_id: t.itemId, description: t.description, billable: t.billable,
  rate: money(t.rate, cur), invoice_id: t.invoiceId, created_at: t.createdAt,
});

export async function listTime(ctx: ApiContext) {
  const p = paging(ctx.url);
  const project = ctx.url.searchParams.get("project_id");
  const rows = await db.timeEntry.findMany({ where: { companyId: ctx.companyId, ...(project ? { projectId: project } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: p.take, cursor: p.cursor, skip: p.skip });
  const page = p.page(rows);
  return { ...page, data: page.data.map((t) => timeJson(t, ctx.currency)) };
}

const timeSchema = z.object({
  date: z.string(), minutes: z.number().int().min(1).max(1440), employee_id: z.string().optional().nullable(), customer_id: z.string().optional().nullable(),
  project_id: z.string().optional().nullable(), item_id: z.string().optional().nullable(), description: z.string().max(500).optional().nullable(),
  billable: z.boolean().optional(), rate: amountField.optional().nullable(),
});

export async function createTimeApi(req: Request, ctx: ApiContext) {
  const b = await readJson(req, timeSchema);
  const t = await logTime(ctx.companyId, ctx.actor, {
    date: dateIn(b.date, "date"), minutes: b.minutes, employeeId: b.employee_id ?? null, customerId: b.customer_id ?? null, projectId: b.project_id ?? null,
    itemId: b.item_id ?? null, description: b.description ?? null, billable: b.billable ?? false, rate: b.rate == null ? null : moneyIn(b.rate, ctx.currency, "rate"),
  });
  return timeJson(t, ctx.currency);
}

// ---------------------------------------------------------------- reports

function reportJson(kind: string, r: Report, cur: string) {
  return {
    object: "report", kind, title: r.title, subtitle: r.subtitle, currency: cur, columns: r.columns,
    rows: r.rows.map((row) => ({ label: row.label, type: row.kind ?? "row", cells: row.cells.map((c) => (typeof c === "bigint" ? money(c, cur) : c)) })),
    check: r.check ?? null, note: r.note ?? null,
  };
}

export async function getReport(ctx: ApiContext, kind: string) {
  if (!isReportKind(kind)) throw new ApiError(404, "not_found", `Unknown report. Use one of: ${Object.keys(REPORT_KINDS).join(", ")}.`);
  if (REPORT_PERMISSION[kind]) throw new ApiError(403, "forbidden", "This report holds private payroll figures and isn't available through the API.");
  const company = await db.company.findUniqueOrThrow({ where: { id: ctx.companyId } });
  const q = ctx.url.searchParams;
  const params = { preset: q.get("preset") ?? undefined, from: q.get("from") ?? undefined, to: q.get("to") ?? undefined, asOf: q.get("as_of") ?? undefined, columns: q.get("columns") ?? undefined, account: q.get("account_id") ?? undefined };
  return reportJson(kind, await buildReport(kind, company, params), company.currency);
}
