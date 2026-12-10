// Loads a sales or purchase document in the shape the printable document component expects.
import { db } from "../db";
import { formatDate } from "../dates";
import type { DocLook, InvoiceDoc } from "@/components/docs/invoice-document";

const customer = { select: { displayName: true, companyName: true, email: true, billingAddress: true } };
const lineInclude = { orderBy: { position: "asc" as const }, include: { item: { select: { name: true } }, taxRate: { select: { rateBps: true, name: true } }, account: { select: { name: true, code: true } } } };

export type PrintKind = "invoice" | "estimate" | "receipt" | "credit" | "po";
export const isPrintKind = (k: string): k is PrintKind => ["invoice", "estimate", "receipt", "credit", "po"].includes(k);

export async function loadDocView(companyId: string, kind: PrintKind, id: string): Promise<{ doc: InvoiceDoc; look: DocLook; currency: string } | null> {
  const home = (await db.company.findUniqueOrThrow({ where: { id: companyId } })).currency;
  if (kind === "invoice") {
    const d = await db.invoice.findFirst({ where: { id, companyId }, include: { customer, lines: lineInclude } });
    return d && { doc: d, currency: d.currency, look: { title: "Invoice" } };
  }
  if (kind === "estimate") {
    const d = await db.estimate.findFirst({ where: { id, companyId }, include: { customer, lines: lineInclude } });
    return d && {
      doc: { ...d, status: d.status === "DECLINED" ? "VOID" : "POSTED" }, currency: d.currency,
      look: { title: "Estimate", party: "Prepared for", balance: false, facts: [["Estimate date", formatDate(d.date)], ...(d.expiryDate ? [["Valid until", formatDate(d.expiryDate)] as [string, string]] : [])] },
    };
  }
  if (kind === "receipt") {
    const d = await db.salesReceipt.findFirst({ where: { id, companyId }, include: { customer, lines: lineInclude } });
    return d && { doc: d, currency: home, look: { title: "Sales receipt", party: "Sold to", balance: false, total: "Total paid", facts: [["Date", formatDate(d.date)], ...(d.method ? [["Paid by", d.method] as [string, string]] : [])] } };
  }
  if (kind === "credit") {
    const d = await db.creditNote.findFirst({ where: { id, companyId }, include: { customer, lines: lineInclude } });
    return d && { doc: d, currency: d.currency, look: { title: "Credit note", party: "Credit to", balance: false, total: "Total credit", facts: [["Date", formatDate(d.date)]] } };
  }
  const d = await db.purchaseOrder.findFirst({ where: { id, companyId }, include: { vendor: { select: { displayName: true, companyName: true, email: true, address: true } }, lines: { orderBy: { position: "asc" }, include: { item: { select: { name: true } } } } } });
  return d && {
    currency: d.currency,
    doc: {
      number: d.number, date: d.date, memo: [d.memo, d.shipTo ? `Ship to:\n${d.shipTo}` : null].filter(Boolean).join("\n\n") || null, status: d.status === "CLOSED" ? "VOID" : "POSTED",
      subtotal: d.total, taxTotal: 0n, total: d.total,
      customer: { displayName: d.vendor.displayName, companyName: d.vendor.companyName, email: d.vendor.email, billingAddress: d.vendor.address },
      lines: d.lines.map((l) => ({ id: l.id, description: l.description ?? "", quantity: l.quantity, unitPrice: l.unitCost, amount: l.amount, taxRate: null, item: l.item })),
    },
    look: { title: "Purchase order", party: "Vendor", balance: false, facts: [["Order date", formatDate(d.date)], ...(d.expectedDate ? [["Expected", formatDate(d.expectedDate)] as [string, string]] : [])] },
  };
}
