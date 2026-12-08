// Receipts: images or PDFs kept with the books and linked to the expense or bank line they prove.
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { createExpense } from "../documents/service";

export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/gif", "application/pdf"];
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export async function saveReceipt(companyId: string, actor: Actor, file: { name: string; type: string; bytes: Uint8Array }, details: { vendorName?: string | null; date?: Date | null; amount?: bigint | null; note?: string | null }) {
  if (file.bytes.length === 0) throw new LedgerError("Choose a file.");
  if (file.bytes.length > MAX_RECEIPT_BYTES) throw new LedgerError("Receipts can be at most 5 MB.");
  if (!RECEIPT_TYPES.includes(file.type)) throw new LedgerError("Upload a photo (JPG, PNG, WebP, HEIC) or a PDF.");
  if (details.amount != null && details.amount < 0n) throw new LedgerError("The amount can't be negative.");
  return db.$transaction(async (tx) => {
    const r = await tx.receipt.create({
      data: {
        companyId, fileName: file.name.slice(0, 200), mimeType: file.type, size: file.bytes.length, data: Buffer.from(file.bytes),
        vendorName: details.vendorName || null, date: details.date ? toLedgerDate(details.date) : null, amount: details.amount ?? null, note: details.note || null,
        uploadedById: actor.userId,
      },
      select: { id: true, fileName: true },
    });
    await audit(tx, companyId, actor, { action: "receipt.upload", entityType: "Receipt", entityId: r.id, summary: `Uploaded receipt ${r.fileName}` });
    return r;
  });
}

/** Turn a receipt into an expense and keep the receipt attached to it. */
export async function expenseFromReceipt(companyId: string, actor: Actor, receiptId: string, input: { vendorId?: string | null; date: Date; paymentAccountId: string; categoryAccountId: string; amount: bigint; memo?: string | null }) {
  const r = await db.receipt.findFirst({ where: { id: receiptId, companyId } });
  if (!r) throw new LedgerError("Receipt not found.");
  if (r.expenseId) throw new LedgerError("This receipt already has an expense.");
  const exp = await createExpense(companyId, actor, {
    vendorId: input.vendorId || null, date: input.date, paymentAccountId: input.paymentAccountId,
    memo: input.memo || r.vendorName || null, reference: null,
    lines: [{ accountId: input.categoryAccountId, amount: input.amount, description: r.note || null }],
  });
  await db.receipt.update({ where: { id: r.id }, data: { expenseId: exp.id, amount: input.amount, date: toLedgerDate(input.date) } });
  return exp;
}

export async function attachReceiptToBankLine(companyId: string, actor: Actor, receiptId: string, bankTransactionId: string | null) {
  const r = await db.receipt.findFirst({ where: { id: receiptId, companyId } });
  if (!r) throw new LedgerError("Receipt not found.");
  if (bankTransactionId && !(await db.bankTransaction.findFirst({ where: { id: bankTransactionId, companyId } }))) throw new LedgerError("Bank line not found.");
  await db.receipt.update({ where: { id: r.id }, data: { bankTransactionId } });
  await audit(db, companyId, actor, { action: "receipt.attach", entityType: "Receipt", entityId: r.id, summary: bankTransactionId ? `Attached receipt ${r.fileName} to a bank line` : `Detached receipt ${r.fileName}` });
}

export async function deleteReceipt(companyId: string, actor: Actor, receiptId: string) {
  const r = await db.receipt.findFirst({ where: { id: receiptId, companyId }, select: { id: true, fileName: true, expenseId: true } });
  if (!r) throw new LedgerError("Receipt not found.");
  if (r.expenseId) throw new LedgerError("This receipt backs an expense. Void the expense first if it was wrong.");
  await db.$transaction(async (tx) => {
    await tx.receipt.delete({ where: { id: r.id } });
    await audit(tx, companyId, actor, { action: "receipt.delete", entityType: "Receipt", entityId: r.id, summary: `Deleted receipt ${r.fileName}` });
  });
}
