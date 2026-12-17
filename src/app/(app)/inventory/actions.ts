"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { toFormError } from "@/lib/action-error";
import type { FormState } from "@/components/form";
import { LedgerError } from "@/lib/ledger/validate";
import { parseISODate } from "@/lib/dates";
import { amountOf, quantityOf } from "@/lib/documents/forms";
import { keepValues } from "@/lib/keep-values";
import {
  addStock, bulkUpdate, createSellerItem, deleteChannel, deleteItem, markSold, moveChannel, parsePercent, saveChannel, setArchived,
  saleTotal, setListings, undoSale, updateSellerItem, writeOff, type BulkAction, type SellerDetails,
} from "@/lib/inventory/selling";
import { previewInventoryImport, runInventoryImport, type InvRow } from "@/lib/inventory/import";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (id?: string) => {
  revalidatePath("/inventory", "layout");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/inventory/${id}`);
};

function dateOf(s: string, what: string): Date | null {
  if (!s) return null;
  const d = parseISODate(s);
  if (!d) throw new LedgerError(`Enter a valid ${what}.`);
  return d;
}

function readDetails(f: FormData, cur: string): SellerDetails {
  const money = (k: string, label: string) => (str(f, k) ? amountOf(str(f, k), cur, label) : null);
  return {
    name: str(f, "name"), nicknames: str(f, "nicknames"), sku: str(f, "sku"), barcode: str(f, "barcode"), category: str(f, "category"),
    brand: str(f, "brand"), condition: str(f, "condition") || null, description: str(f, "description"),
    salesPrice: money("salesPrice", "Sale price"), retailPrice: money("retailPrice", "Retail price"), minPrice: money("minPrice", "Lowest price"),
    purchaseCost: money("purchaseCost", "Cost"), location: str(f, "location"), supplierName: str(f, "supplierName"),
    purchaseDate: dateOf(str(f, "purchaseDate"), "purchase date"), notes: str(f, "notes"),
    reorderPoint: str(f, "reorderPoint") ? quantityOf(str(f, "reorderPoint"), "Reorder point") : null,
    reservedFor: str(f, "reservedFor"), reservedUntil: dateOf(str(f, "reservedUntil"), "reserved-until date"),
  };
}

// ---------------------------------------------------------------- items

export const createItemAction = keepValues(async function createItemAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const cur = ctx.company.currency;
  let id: string;
  try {
    const details = readDetails(f, cur);
    const qty = str(f, "quantity") ? quantityOf(str(f, "quantity"), "Quantity") : 0n;
    if (qty < 0n) throw new LedgerError("Quantity can't be negative.");
    const unitCost = str(f, "purchaseCost") ? amountOf(str(f, "purchaseCost"), cur, "Cost") : 0n;
    const stock = qty > 0n ? { quantity: qty, unitCost, source: str(f, "source") || "opening", date: details.purchaseDate ?? new Date() } : null;
    id = (await createSellerItem(ctx.company.id, ctx.actor, details, stock, f.getAll("channel").map(String))).id;
  } catch (e) {
    return toFormError(e);
  }
  done();
  redirect(`/inventory/${id}?created=1`);
});

export const updateItemAction = keepValues(async function updateItemAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(f, "id");
  try {
    await updateSellerItem(ctx.company.id, ctx.actor, id, readDetails(f, ctx.company.currency));
  } catch (e) {
    return toFormError(e);
  }
  done(id);
  return { ok: "Saved." };
});

export async function listingsAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(f, "id");
  const channels = f.getAll("channel").map(String);
  const urls: Record<string, string> = {};
  for (const c of channels) urls[c] = str(f, `url_${c}`);
  try {
    await setListings(ctx.company.id, ctx.actor, id, channels, urls);
  } catch (e) {
    return toFormError(e);
  }
  done(id);
  return { ok: channels.length ? `Listed on ${channels.length} channel${channels.length === 1 ? "" : "s"}.` : "Not listed anywhere." };
}

export async function addStockAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(f, "id");
  try {
    const quantity = quantityOf(str(f, "quantity"), "Quantity");
    await addStock(ctx.company.id, ctx.actor, id, {
      quantity, unitCost: amountOf(str(f, "unitCost") || "0", ctx.company.currency, "Cost"),
      source: str(f, "source") || "opening", date: dateOf(str(f, "date"), "date") ?? new Date(),
    });
  } catch (e) {
    return toFormError(e);
  }
  done(id);
  return { ok: "Stock added." };
}

export async function sellAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const cur = ctx.company.currency;
  const id = str(f, "itemId");
  try {
    const date = str(f, "soldDate"), time = str(f, "soldTime") || "12:00";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new LedgerError("Enter when it sold.");
    const soldAt = new Date(`${date}T${time}:00Z`);
    if (Number.isNaN(soldAt.getTime())) throw new LedgerError("Enter when it sold.");
    const quantity = quantityOf(str(f, "quantity") || "1", "Quantity");
    if (quantity <= 0n) throw new LedgerError("Enter how many sold.");
    // Either a price for each unit (total = each × quantity), or one price for the whole lot (a bundle deal).
    const bundle = str(f, "priceMode") === "total";
    const field = bundle ? "totalPrice" : "unitPrice", label = bundle ? "Price for all" : "Price each";
    if (!str(f, field)) throw new LedgerError(`Enter the ${label.toLowerCase()}.`);
    const entered = amountOf(str(f, field), cur, label);
    if (entered < 0n) throw new LedgerError("The price can't be negative.");
    const r = await markSold(ctx.company.id, ctx.actor, {
      itemId: id, channelId: str(f, "channelId"), soldAt, quantity,
      // The total is worked out here from price each × quantity, or is the bundle price as typed.
      price: bundle ? entered : saleTotal(entered, quantity),
      shippingCharged: str(f, "shippingCharged") ? amountOf(str(f, "shippingCharged"), cur, "Shipping charged") : 0n,
      fees: str(f, "fees") ? amountOf(str(f, "fees"), cur, "Fees") : null,
      shippingCost: str(f, "shippingCost") ? amountOf(str(f, "shippingCost"), cur, "Shipping paid") : 0n,
      depositAccountId: str(f, "depositAccountId") || null,
      buyer: str(f, "buyer"), orderNumber: str(f, "orderNumber"), note: str(f, "note"),
    });
    done(id);
    redirect(`/inventory/${id}?sold=${r.sale.id}${r.belowMin ? "&below=1" : ""}`);
  } catch (e) {
    return toFormError(e);
  }
}

export async function undoSaleAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    const s = await undoSale(ctx.company.id, ctx.actor, str(f, "saleId"));
    done(s.itemId);
    return { ok: `Sale undone. ${s.item.name} is back in stock.` };
  } catch (e) {
    return toFormError(e);
  }
}

export async function writeOffAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(f, "id");
  try {
    const qty = str(f, "quantity") ? quantityOf(str(f, "quantity"), "Quantity") : null;
    await writeOff(ctx.company.id, ctx.actor, id, str(f, "reason") || "Other", qty);
  } catch (e) {
    return toFormError(e);
  }
  done(id);
  return { ok: "Written off. Its cost was posted as a loss." };
}

export async function archiveAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(f, "id"), archive = str(f, "archive") === "1";
  await setArchived(ctx.company.id, ctx.actor, [id], archive);
  done(id);
  return { ok: archive ? "Archived. Its history is kept." : "Restored." };
}

export async function deleteItemAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  try {
    await deleteItem(ctx.company.id, ctx.actor, str(f, "id"));
  } catch (e) {
    return toFormError(e);
  }
  done();
  redirect("/inventory?deleted=1");
}

export async function bulkAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const ids = f.getAll("ids").map(String);
  const op = str(f, "op");
  try {
    let action: BulkAction;
    if (op === "archive" || op === "restore") action = { kind: op };
    else if (op === "price") action = { kind: "price", price: amountOf(str(f, "price"), ctx.company.currency, "Price") };
    else if (op === "location") action = { kind: "location", location: str(f, "location") };
    else if (op === "list" || op === "unlist") action = { kind: op, channelId: str(f, "channelId") };
    else return { error: "Choose what to do with the ticked items." };
    const n = await bulkUpdate(ctx.company.id, ctx.actor, ids, action);
    done();
    return { ok: `Updated ${n} item${n === 1 ? "" : "s"}.` };
  } catch (e) {
    return toFormError(e);
  }
}

// ---------------------------------------------------------------- channels

export const saveChannelAction = keepValues(async function saveChannelAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(f, "id") || undefined;
  try {
    const deposit = str(f, "deposit");
    await saveChannel(ctx.company.id, ctx.actor, {
      name: str(f, "name"), color: str(f, "color") || undefined, feeBasisPoints: parsePercent(str(f, "feePercent")),
      feeFixed: str(f, "feeFixed") ? amountOf(str(f, "feeFixed"), ctx.company.currency, "Fixed fee") : 0n,
      deposit: deposit === "owed" ? "owed" : deposit || null,
    }, id);
  } catch (e) {
    return toFormError(e);
  }
  done();
  return { ok: id ? "Saved." : `Added ${str(f, "name")}. It now shows as a tick box on every item and as a card on the dashboard.` };
});

export async function channelStateAction(_: FormState, f: FormData): Promise<FormState> {
  const ctx = await requirePermission("ledger.post");
  const id = str(f, "id"), op = str(f, "op");
  try {
    if (op === "up" || op === "down") await moveChannel(ctx.company.id, id, op);
    else if (op === "hide" || op === "show") await saveChannel(ctx.company.id, ctx.actor, { name: str(f, "name"), isActive: op === "show" }, id);
    else if (op === "delete") await deleteChannel(ctx.company.id, ctx.actor, id);
  } catch (e) {
    return toFormError(e);
  }
  done();
  return { ok: op === "delete" ? "Channel deleted." : "Saved." };
}

// ---------------------------------------------------------------- import

export type InvImportState = (FormState & {
  preview?: { header: string[]; columns: Record<string, number>; rows: InvRow[] };
  text?: string;
  done?: { created: number; updated: number; skipped: number };
}) | undefined;

export async function inventoryImportAction(_: InvImportState, f: FormData): Promise<InvImportState> {
  const ctx = await requirePermission("ledger.post");
  let text = str(f, "text");
  const file = f.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > 4_000_000) return { error: "Keep the file under 4 MB." };
    text = await file.text();
  }
  if (!text) return { error: "Choose a CSV file." };
  let columns: Record<string, number> | undefined;
  if (f.has("mapped")) {
    columns = {};
    for (const [k, v] of f.entries()) if (k.startsWith("col_") && String(v) !== "") columns[k.slice(4)] = Number(v);
  }
  try {
    if (str(f, "step") === "import") {
      const r = await runInventoryImport(ctx.company.id, ctx.actor, text, columns, {
        existing: str(f, "existing") === "update" ? "update" : "skip",
        source: str(f, "source") || "opening",
        createChannels: str(f, "createChannels") === "1",
      });
      done();
      return {
        ok: `Added ${r.created} item${r.created === 1 ? "" : "s"}${r.updated ? `, updated ${r.updated}` : ""}${r.skipped ? `, skipped ${r.skipped}` : ""}${r.newChannels.length ? `. New channels: ${r.newChannels.join(", ")}` : ""}.`,
        done: r,
      };
    }
    // The preview's dates are Date objects and bigints; send them as plain strings to the browser.
    const p = await previewInventoryImport(ctx.company.id, text, columns);
    return { preview: { ...p, rows: p.rows.map((r) => ({ line: r.line, values: r.values, error: r.error, existingId: r.existingId })) }, text };
  } catch (e) {
    if (e instanceof LedgerError) return { error: e.message, text };
    return toFormError(e);
  }
}
