// Stock adjustments: opening stock, recounts, damage and shrinkage. Each posts one entry between
// the item's inventory account and an offset account (an expense, or opening balance equity).
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { postEntryTx, reverseEntryTx } from "../ledger/service";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { formatQuantity } from "../documents/calc";
import { activeAccount, ensureAccount, money, stockIn, stockOut, stockUndoIn } from "../documents/shared";
import { isLow } from "./calc";

export const shrinkageAccount = (companyId: string) =>
  db.$transaction((tx) => ensureAccount(tx, companyId, { detailType: "Inventory adjustments", type: "EXPENSE", code: "5900", name: "Inventory adjustments" }));

export interface AdjustmentInput {
  itemId: string;
  date: Date;
  /** Thousandths: positive adds stock, negative removes it. */
  quantityDelta: bigint;
  /** Value of stock added (required when adding). Removals use the average cost. */
  value?: bigint | null;
  offsetAccountId?: string | null;
  memo?: string | null;
}

export async function adjustStock(companyId: string, actor: Actor, input: AdjustmentInput) {
  return db.$transaction(async (tx) => {
    const home = (await tx.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
    const item = await tx.item.findFirst({ where: { id: input.itemId, companyId } });
    if (!item || item.type !== "INVENTORY" || !item.assetAccountId) throw new LedgerError("Choose a product whose stock is tracked.");
    if (input.quantityDelta === 0n) throw new LedgerError("Enter how much stock to add or remove.");
    const offset = input.offsetAccountId
      ? await activeAccount(tx, companyId, input.offsetAccountId, "an offset account")
      : input.quantityDelta > 0n
        // Stock counted in with no offset chosen is opening stock: it balances against equity, not expenses.
        ? await ensureAccount(tx, companyId, { detailType: "Opening balance equity", type: "EQUITY", code: "3999", name: "Opening balance equity" })
        : await ensureAccount(tx, companyId, { detailType: "Inventory adjustments", type: "EXPENSE", code: "5900", name: "Inventory adjustments" });
    if (offset.id === item.assetAccountId || ["Bank", "Cash", "Accounts receivable", "Accounts payable"].includes(offset.detailType)) {
      throw new LedgerError("Choose an expense or equity account to balance the adjustment.");
    }
    let value: bigint;
    if (input.quantityDelta > 0n) {
      if (input.value == null || input.value < 0n) throw new LedgerError("Enter the value of the stock you're adding.");
      value = input.value;
      await stockIn(tx, item.id, input.quantityDelta, value);
    } else {
      value = await stockOut(tx, item, -input.quantityDelta);
    }
    const label = `Stock adjustment · ${item.name}`;
    const adding = input.quantityDelta > 0n;
    const entry = value === 0n ? null : await postEntryTx(tx, companyId, actor, {
      date: input.date, memo: input.memo || label, source: "inventory",
      lines: [
        { accountId: adding ? item.assetAccountId : offset.id, debit: value, credit: 0n, description: label },
        { accountId: adding ? offset.id : item.assetAccountId, debit: 0n, credit: value, description: label },
      ],
    });
    // Every adjustment posts an entry, so one with no value at all can't be recorded.
    if (!entry) throw new LedgerError("This adjustment has no value. Enter the value of the stock you're adding.");
    const adj = await tx.inventoryAdjustment.create({
      data: {
        companyId, itemId: item.id, date: toLedgerDate(input.date), quantityDelta: input.quantityDelta, valueDelta: adding ? value : -value,
        offsetAccountId: offset.id, memo: input.memo || null, journalEntryId: entry.id, createdById: actor.userId,
      },
    });
    await audit(tx, companyId, actor, {
      action: "inventory.adjust", entityType: "InventoryAdjustment", entityId: adj.id,
      summary: `${adding ? "Added" : "Removed"} ${formatQuantity(adding ? input.quantityDelta : -input.quantityDelta)} ${item.name} (${money(value, home)})`, after: adj,
    });
    return adj;
  });
}

export async function voidAdjustment(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const a = await tx.inventoryAdjustment.findFirst({ where: { id, companyId }, include: { item: true } });
    if (!a) throw new LedgerError("Adjustment not found.");
    if (a.status === "VOID") throw new LedgerError("This adjustment is already void.");
    await reverseEntryTx(tx, companyId, actor, a.journalEntryId, { memo: `Void of stock adjustment · ${a.item.name}` });
    if (a.quantityDelta > 0n) await stockUndoIn(tx, a.item, a.quantityDelta, a.valueDelta);
    else await stockIn(tx, a.itemId, -a.quantityDelta, -a.valueDelta);
    await tx.inventoryAdjustment.update({ where: { id }, data: { status: "VOID" } });
    await audit(tx, companyId, actor, { action: "inventory.void", entityType: "InventoryAdjustment", entityId: id, summary: `Voided a stock adjustment for ${a.item.name}`, before: { status: a.status }, after: { status: "VOID" } });
  });
}

/** Tracked products at or below their reorder point. */
export async function lowStock(companyId: string) {
  const items = await db.item.findMany({ where: { companyId, type: "INVENTORY", isActive: true, reorderPoint: { not: null } }, orderBy: { name: "asc" } });
  return items.filter(isLow);
}
