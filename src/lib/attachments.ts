// Files attached to documents and journal entries (contracts, supplier invoices, delivery notes…).
// Stored in the database like receipts, so backups cover them. 5 MB each, 20 per document.
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { LedgerError } from "./ledger/validate";

export const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PER_DOC = 20;

/** What can carry attachments, how to find it, and where its page is. */
const KINDS = {
  invoice: { find: (companyId: string, id: string) => db.invoice.findFirst({ where: { id, companyId }, select: { number: true } }).then((x) => x && `invoice ${x.number}`), href: (id: string) => `/sales/invoices/${id}` },
  estimate: { find: (companyId: string, id: string) => db.estimate.findFirst({ where: { id, companyId }, select: { number: true } }).then((x) => x && `estimate ${x.number}`), href: (id: string) => `/sales/estimates/${id}` },
  receipt: { find: (companyId: string, id: string) => db.salesReceipt.findFirst({ where: { id, companyId }, select: { number: true } }).then((x) => x && `sales receipt ${x.number}`), href: (id: string) => `/sales/receipts/${id}` },
  credit: { find: (companyId: string, id: string) => db.creditNote.findFirst({ where: { id, companyId }, select: { number: true } }).then((x) => x && `credit note ${x.number}`), href: (id: string) => `/sales/credits/${id}` },
  bill: { find: (companyId: string, id: string) => db.bill.findFirst({ where: { id, companyId }, select: { billNumber: true } }).then((x) => x && `bill${x.billNumber ? ` ${x.billNumber}` : ""}`), href: (id: string) => `/expenses/bills/${id}` },
  expense: { find: (companyId: string, id: string) => db.expense.findFirst({ where: { id, companyId }, select: { id: true } }).then((x) => x && "expense"), href: (id: string) => `/expenses/spend/${id}` },
  po: { find: (companyId: string, id: string) => db.purchaseOrder.findFirst({ where: { id, companyId }, select: { number: true } }).then((x) => x && `purchase order ${x.number}`), href: (id: string) => `/expenses/purchase-orders/${id}` },
  "vendor-credit": { find: (companyId: string, id: string) => db.vendorCredit.findFirst({ where: { id, companyId }, select: { id: true } }).then((x) => x && "vendor credit"), href: (id: string) => `/expenses/credits/${id}` },
  item: { find: (companyId: string, id: string) => db.item.findFirst({ where: { id, companyId }, select: { name: true } }).then((x) => x && x.name), href: (id: string) => `/inventory/${id}` },
  journal: { find: (companyId: string, id: string) => db.journalEntry.findFirst({ where: { id, companyId }, select: { number: true } }).then((x) => x && `journal entry #${x.number}`), href: (id: string) => `/journal/${id}` },
} as const;

export type AttachmentKind = keyof typeof KINDS;
export const isAttachmentKind = (k: string): k is AttachmentKind => k in KINDS;
export const attachmentHref = (k: AttachmentKind, id: string) => KINDS[k].href(id);

const ALLOWED = /^(application\/pdf|image\/(png|jpeg|webp|gif|heic)|text\/(plain|csv)|application\/(zip|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|msword|vnd\.ms-excel))$/;

export async function addAttachment(companyId: string, actor: Actor, kind: AttachmentKind, entityId: string, file: { name: string; type: string; bytes: Uint8Array }) {
  const what = await KINDS[kind].find(companyId, entityId);
  if (!what) throw new LedgerError("That document doesn't exist.");
  if (file.bytes.byteLength === 0) throw new LedgerError("Choose a file.");
  if (file.bytes.byteLength > MAX_BYTES) throw new LedgerError("Files can be up to 5 MB.");
  const type = file.type || "application/octet-stream";
  if (!ALLOWED.test(type)) throw new LedgerError("Attach a PDF, image, Word, Excel, CSV, text or zip file.");
  if ((await db.attachment.count({ where: { companyId, entityType: kind, entityId } })) >= MAX_PER_DOC) throw new LedgerError(`A document can have up to ${MAX_PER_DOC} files.`);
  const fileName = file.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 150) || "file";
  const a = await db.attachment.create({ data: { companyId, entityType: kind, entityId, fileName, mimeType: type, size: file.bytes.byteLength, data: Buffer.from(file.bytes), uploadedById: actor.userId } });
  await audit(db, companyId, actor, { action: "attachment.add", entityType: "Attachment", entityId: a.id, summary: `Attached ${fileName} to ${what}` });
  return a;
}

export async function deleteAttachment(companyId: string, actor: Actor, id: string) {
  const a = await db.attachment.findFirst({ where: { id, companyId }, select: { id: true, fileName: true, entityType: true, entityId: true } });
  if (!a) throw new LedgerError("File not found.");
  await db.attachment.delete({ where: { id } });
  await audit(db, companyId, actor, { action: "attachment.delete", entityType: "Attachment", entityId: id, summary: `Removed ${a.fileName}` });
  return a;
}

export function listAttachments(companyId: string, kind: AttachmentKind, entityId: string) {
  return db.attachment.findMany({ where: { companyId, entityType: kind, entityId }, select: { id: true, fileName: true, mimeType: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } });
}
