// Purchase orders and vendor credits (with refunds from vendors).
import { db, type Tx } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx } from "../ledger/service";
import { LedgerError, toLedgerDate, type LineInput } from "../ledger/validate";
import { exchangeLine, homeRelief, toHome } from "../fx";
import { lineAmount, validateApplications, type OpenDoc } from "./calc";
import { applyToBill, createBillTx } from "./service";
import { nextDocNumber } from "./sales-more";
import { activeAccount, assertSpendAccount, DEPOSIT_DETAIL_TYPES, fxAccount, money, rateFor, systemAccount } from "./shared";

// ================================================================ purchase orders

export interface PoLineInput {
  itemId?: string | null;
  accountId?: string | null;
  description?: string | null;
  quantity: bigint; // thousandths
  unitCost: bigint;
}

export interface PurchaseOrderInput {
  vendorId: string;
  date: Date;
  expectedDate?: Date | null;
  memo?: string | null;
  shipTo?: string | null;
  lines: PoLineInput[];
}

async function priceOrderLines(tx: Tx, companyId: string, lines: PoLineInput[]) {
  const used = lines.filter((l) => l.itemId || l.accountId || l.unitCost !== 0n);
  if (used.length === 0) throw new LedgerError("Add at least one line to the order.");
  const out = [];
  for (const [i, l] of used.entries()) {
    const n = i + 1;
    const item = l.itemId ? await tx.item.findFirst({ where: { id: l.itemId, companyId } }) : null;
    if (l.itemId && !item) throw new LedgerError(`Line ${n}: that product doesn't exist.`);
    if (l.quantity <= 0n) throw new LedgerError(`Line ${n}: enter a quantity above zero.`);
    const accountId = item?.type === "INVENTORY" ? item.assetAccountId : l.accountId || item?.expenseAccountId;
    if (!accountId) throw new LedgerError(`Line ${n}: choose a product or a category.`);
    const account = await activeAccount(tx, companyId, accountId, `a category on line ${n}`);
    if (item?.type !== "INVENTORY") assertSpendAccount(account);
    out.push({ itemId: item?.id ?? null, accountId, description: (l.description || item?.name || "").trim() || null, quantity: l.quantity, unitCost: l.unitCost, amount: lineAmount(l.quantity, l.unitCost), position: i });
  }
  return out;
}

export async function createPurchaseOrder(companyId: string, actor: Actor, input: PurchaseOrderInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const vendor = await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } });
    if (!vendor) throw new LedgerError("Choose a vendor.");
    if (!vendor.isActive) throw new LedgerError(`${vendor.displayName} is inactive.`);
    if (input.expectedDate && toLedgerDate(input.expectedDate) < toLedgerDate(input.date)) throw new LedgerError("The expected date can't be before the order date.");
    const lines = await priceOrderLines(tx, companyId, input.lines);
    const total = lines.reduce((s, l) => s + l.amount, 0n);
    if (total <= 0n) throw new LedgerError("An order needs a total above zero.");
    const number = await nextDocNumber(tx, companyId, "nextPoNumber", "PO-");
    const po = await tx.purchaseOrder.create({
      data: {
        companyId, number, vendorId: vendor.id, date: toLedgerDate(input.date), expectedDate: input.expectedDate ? toLedgerDate(input.expectedDate) : null,
        memo: input.memo || null, shipTo: input.shipTo || null, currency: vendor.currency ?? home, total, createdById: actor.userId,
        lines: { create: lines },
      },
    });
    await audit(tx, companyId, actor, { action: "po.create", entityType: "PurchaseOrder", entityId: po.id, summary: `Created purchase order ${number} to ${vendor.displayName}, ${money(total, po.currency)}`, after: po });
    return po;
  });
}

export async function closePurchaseOrder(companyId: string, actor: Actor, id: string, reopen = false) {
  return db.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findFirst({ where: { id, companyId } });
    if (!po) throw new LedgerError("Purchase order not found.");
    if (po.status === "BILLED") throw new LedgerError("This order has been billed. Void the bill to change it.");
    const status = reopen ? "OPEN" : "CLOSED";
    await tx.purchaseOrder.update({ where: { id }, data: { status } });
    await audit(tx, companyId, actor, { action: reopen ? "po.reopen" : "po.close", entityType: "PurchaseOrder", entityId: id, summary: `${reopen ? "Reopened" : "Closed"} purchase order ${po.number}`, before: { status: po.status }, after: { status } });
  });
}

/** The goods (or the vendor's invoice) arrived: turn the order into a bill, which posts it. */
export async function billPurchaseOrder(companyId: string, actor: Actor, id: string, input: { date: Date; billNumber?: string | null; fxRate?: bigint | null }) {
  return db.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findFirst({ where: { id, companyId }, include: { lines: { orderBy: { position: "asc" } } } });
    if (!po) throw new LedgerError("Purchase order not found.");
    if (po.status !== "OPEN") throw new LedgerError(po.status === "BILLED" ? "This order has already been billed." : "This order is closed. Reopen it first.");
    const bill = await createBillTx(tx, companyId, actor, {
      vendorId: po.vendorId, date: input.date, billNumber: input.billNumber || null, fxRate: input.fxRate, memo: po.memo ?? `From purchase order ${po.number}`,
      lines: po.lines.map((l) => ({ accountId: l.accountId, itemId: l.itemId, quantity: l.quantity, amount: l.amount, description: l.description })),
    });
    await tx.purchaseOrder.update({ where: { id }, data: { status: "BILLED", billId: bill.id } });
    await audit(tx, companyId, actor, { action: "po.bill", entityType: "PurchaseOrder", entityId: id, summary: `Billed purchase order ${po.number}`, after: { billId: bill.id } });
    return bill;
  });
}

// ================================================================ vendor credits

export interface VendorCreditInput {
  vendorId: string;
  date: Date;
  reference?: string | null;
  memo?: string | null;
  fxRate?: bigint | null;
  lines: { accountId: string; amount: bigint; description?: string | null }[];
}

/** A vendor owes you: payables down, the expense categories down. */
export async function createVendorCredit(companyId: string, actor: Actor, input: VendorCreditInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const vendor = await tx.vendor.findFirst({ where: { id: input.vendorId, companyId } });
    if (!vendor) throw new LedgerError("Choose a vendor.");
    const currency = vendor.currency ?? home;
    const fxRate = await rateFor(tx, companyId, home, currency, input.date, input.fxRate);
    const lines = input.lines.filter((l) => l.accountId || l.amount !== 0n);
    if (lines.length === 0) throw new LedgerError("Add at least one line.");
    for (const [i, l] of lines.entries()) {
      if (l.amount <= 0n) throw new LedgerError(`Line ${i + 1}: enter an amount above zero.`);
      const a = await activeAccount(tx, companyId, l.accountId, `a category on line ${i + 1}`);
      if (a.detailType === "Inventory") throw new LedgerError(`Line ${i + 1}: returning stock to a vendor isn't supported yet. Use a stock adjustment, then a credit to another category.`);
      assertSpendAccount(a);
    }
    const total = lines.reduce((s, l) => s + l.amount, 0n);
    const homeParts = lines.map((l) => ({ ...l, amount: toHome(l.amount, fxRate, currency, home) }));
    const homeTotal = homeParts.reduce((s, l) => s + l.amount, 0n);
    const ap = await systemAccount(tx, companyId, "Accounts payable");
    const label = `Vendor credit${input.reference ? ` ${input.reference}` : ""} · ${vendor.displayName}`;
    const entry = await postEntryTx(tx, companyId, actor, {
      date: input.date, memo: label, reference: input.reference || null, source: "vendor credit",
      lines: [
        { accountId: ap.id, debit: homeTotal, credit: 0n, description: label },
        ...homeParts.map((l) => ({ accountId: l.accountId, debit: 0n, credit: l.amount, description: l.description || label })),
      ],
    });
    const vc = await tx.vendorCredit.create({
      data: {
        companyId, vendorId: vendor.id, reference: input.reference || null, date: toLedgerDate(input.date), memo: input.memo || null,
        currency, fxRate, total, homeTotal, journalEntryId: entry.id, createdById: actor.userId,
        lines: { create: lines.map((l, i) => ({ accountId: l.accountId, amount: l.amount, description: l.description || null, position: i })) },
      },
    });
    await audit(tx, companyId, actor, { action: "vendorcredit.create", entityType: "VendorCredit", entityId: vc.id, summary: `Recorded a ${money(total, currency)} credit from ${vendor.displayName}`, after: vc });
    return vc;
  });
}

export async function voidVendorCredit(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const vc = await tx.vendorCredit.findFirst({ where: { id, companyId }, include: { vendor: true } });
    if (!vc) throw new LedgerError("Vendor credit not found.");
    if (vc.status === "VOID") throw new LedgerError("This credit is already void.");
    if (vc.amountUsed > 0n) throw new LedgerError("This credit has been used. Remove it from bills and void its refunds first.");
    await reverseEntryTx(tx, companyId, actor, vc.journalEntryId, { memo: `Void of credit from ${vc.vendor.displayName}` });
    await tx.vendorCredit.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "vendorcredit.void", entityType: "VendorCredit", entityId: id, summary: `Voided a credit from ${vc.vendor.displayName}`, before: { status: vc.status }, after: { status: "VOID" } });
  });
}

async function takeVendorCredit(tx: Tx, id: string, amount: bigint, home: bigint) {
  const n = await tx.$executeRaw`UPDATE "VendorCredit" SET "amountUsed" = "amountUsed" + ${amount}, "homeUsed" = "homeUsed" + ${home}
    WHERE id = ${id} AND status = 'POSTED' AND "amountUsed" + ${amount} BETWEEN 0 AND total AND "homeUsed" + ${home} BETWEEN 0 AND "homeTotal"`;
  if (n !== 1) throw new LedgerError("That credit changed while you were working. Reload and try again.");
}

/** Use a vendor credit against that vendor's open bills. */
export async function applyVendorCredit(companyId: string, actor: Actor, id: string, date: Date, applications: { docId: string; amount: bigint }[]) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const vc = await tx.vendorCredit.findFirst({ where: { id, companyId }, include: { vendor: true } });
    if (!vc || vc.status !== "POSTED") throw new LedgerError("Vendor credit not found.");
    const used = applications.filter((a) => a.amount !== 0n);
    const sum = used.reduce((s, a) => s + a.amount, 0n);
    const available = vc.total - vc.amountUsed;
    if (sum > available) throw new LedgerError(`Only ${money(available, vc.currency)} of this credit is left.`);
    const bills = await tx.bill.findMany({ where: { companyId, vendorId: vc.vendorId, status: "POSTED", currency: vc.currency } });
    const byId = new Map(bills.map((b) => [b.id, b]));
    const open = new Map<string, OpenDoc>(bills.map((b) => [b.id, { id: b.id, label: `Bill ${b.billNumber ?? b.date.toISOString().slice(0, 10)}`, total: b.total, amountPaid: b.amountPaid }]));
    const apps = validateApplications(sum, used, open);
    const ap = await systemAccount(tx, companyId, "Accounts payable");
    let paid = vc.amountUsed, homePaid = vc.homeUsed;
    const out = [];
    for (const a of apps) {
      const b = byId.get(a.docId)!;
      const homeAmount = homeRelief({ total: b.total, paid: b.amountPaid, homeTotal: b.homeTotal, homePaid: b.homePaid, fxRate: b.fxRate, currency: b.currency }, a.amount, home);
      const creditHome = homeRelief({ total: vc.total, paid, homeTotal: vc.homeTotal, homePaid, fxRate: vc.fxRate, currency: vc.currency }, a.amount, home);
      paid += a.amount; homePaid += creditHome;
      let journalEntryId: string | null = null;
      // Bill side wants AP down by homeAmount; the credit already took AP down by creditHome.
      const diff = homeAmount - creditHome;
      if (diff !== 0n) {
        const label = `Vendor credit on bill ${b.billNumber ?? ""}`.trim();
        const fx = exchangeLine((await fxAccount(tx, companyId)).id, -diff, "out", `Exchange difference · ${label}`)!;
        const apLine: LineInput = diff > 0n
          ? { accountId: ap.id, debit: diff, credit: 0n, description: label }
          : { accountId: ap.id, debit: 0n, credit: -diff, description: label };
        journalEntryId = (await postEntryTx(tx, companyId, actor, { date, memo: label, reference: vc.reference, source: "vendor credit", lines: [apLine, fx] })).id;
      }
      await applyToBill(tx, b.id, a.amount, homeAmount);
      await takeVendorCredit(tx, vc.id, a.amount, creditHome);
      out.push(await tx.vendorCreditApplication.create({ data: { creditId: vc.id, billId: b.id, date: toLedgerDate(date), amount: a.amount, homeAmount, creditHome, journalEntryId, createdById: actor.userId } }));
    }
    await audit(tx, companyId, actor, { action: "vendorcredit.apply", entityType: "VendorCredit", entityId: vc.id, summary: `Applied ${money(sum, vc.currency)} of credit from ${vc.vendor.displayName}`, after: out });
    return out;
  });
}

export async function removeVendorCreditApplication(companyId: string, actor: Actor, applicationId: string) {
  return db.$transaction(async (tx) => {
    const a = await tx.vendorCreditApplication.findFirst({ where: { id: applicationId, credit: { companyId } }, include: { credit: { include: { vendor: true } } } });
    if (!a) throw new LedgerError("That credit isn't applied.");
    if (a.journalEntryId) await reverseEntryTx(tx, companyId, actor, a.journalEntryId, { memo: "Removed a vendor credit from a bill" });
    await applyToBill(tx, a.billId, -a.amount, -a.homeAmount);
    await takeVendorCredit(tx, a.creditId, -a.amount, -a.creditHome);
    await tx.vendorCreditApplication.delete({ where: { id: a.id } });
    await audit(tx, companyId, actor, { action: "vendorcredit.unapply", entityType: "VendorCredit", entityId: a.creditId, summary: `Removed a credit from ${a.credit.vendor.displayName} from a bill`, before: a });
  });
}

/** The vendor paid the credit back: bank up, payables up. */
export async function recordVendorRefund(companyId: string, actor: Actor, input: { creditId: string; date: Date; amount: bigint; accountId: string; reference?: string | null; fxRate?: bigint | null }) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const vc = await tx.vendorCredit.findFirst({ where: { id: input.creditId, companyId }, include: { vendor: true } });
    if (!vc || vc.status !== "POSTED") throw new LedgerError("Vendor credit not found.");
    if (input.amount <= 0n) throw new LedgerError("Enter a refund above zero.");
    const left = vc.total - vc.amountUsed;
    if (input.amount > left) throw new LedgerError(`Only ${money(left, vc.currency)} of this credit is left.`);
    const to = await activeAccount(tx, companyId, input.accountId, "an account to deposit to");
    if (to.type !== "ASSET" || !DEPOSIT_DETAIL_TYPES.includes(to.detailType)) throw new LedgerError("Deposit refunds into a bank or cash account.");
    const fxRate = await rateFor(tx, companyId, home, vc.currency, input.date, input.fxRate);
    const homeAmount = toHome(input.amount, fxRate, vc.currency, home);
    if (homeAmount <= 0n) throw new LedgerError("This refund is too small to record at that exchange rate.");
    const creditHome = homeRelief({ total: vc.total, paid: vc.amountUsed, homeTotal: vc.homeTotal, homePaid: vc.homeUsed, fxRate: vc.fxRate, currency: vc.currency }, input.amount, home);
    const ap = await systemAccount(tx, companyId, "Accounts payable");
    const label = `Refund from ${vc.vendor.displayName}`;
    const lines: LineInput[] = [
      { accountId: to.id, debit: homeAmount, credit: 0n, description: label },
      { accountId: ap.id, debit: 0n, credit: creditHome, description: label },
    ];
    const fx = exchangeLine((await fxAccount(tx, companyId)).id, homeAmount - creditHome, "in", `Exchange difference · ${label}`);
    const entry = await postEntryTx(tx, companyId, actor, { date: input.date, memo: label, reference: input.reference || vc.reference, source: "vendor refund", lines: fx ? [...lines, fx] : lines });
    await takeVendorCredit(tx, vc.id, input.amount, creditHome);
    const r = await tx.vendorRefund.create({ data: { companyId, creditId: vc.id, date: toLedgerDate(input.date), amount: input.amount, homeAmount: creditHome, fxRate, accountId: to.id, reference: input.reference || null, journalEntryId: entry.id, createdById: actor.userId } });
    await audit(tx, companyId, actor, { action: "vendorrefund.create", entityType: "VendorRefund", entityId: r.id, summary: `Received a ${money(input.amount, vc.currency)} refund from ${vc.vendor.displayName}`, after: r });
    return r;
  });
}

export async function voidVendorRefund(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const r = await tx.vendorRefund.findFirst({ where: { id, companyId }, include: { credit: { include: { vendor: true } } } });
    if (!r) throw new LedgerError("Refund not found.");
    if (r.status === "VOID") throw new LedgerError("This refund is already void.");
    await reverseEntryTx(tx, companyId, actor, r.journalEntryId, { memo: `Void of refund from ${r.credit.vendor.displayName}` });
    await takeVendorCredit(tx, r.creditId, -r.amount, -r.homeAmount);
    await tx.vendorRefund.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "vendorrefund.void", entityType: "VendorRefund", entityId: id, summary: `Voided a refund from ${r.credit.vendor.displayName}`, before: { status: r.status }, after: { status: "VOID" } });
  });
}
