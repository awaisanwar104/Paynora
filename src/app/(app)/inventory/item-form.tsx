"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

export interface ItemFormValues {
  id?: string;
  name?: string; nicknames?: string; sku?: string; barcode?: string; category?: string; brand?: string; condition?: string;
  description?: string; salesPrice?: string; retailPrice?: string; minPrice?: string; purchaseCost?: string; location?: string;
  supplierName?: string; purchaseDate?: string; notes?: string; reorderPoint?: string; reservedFor?: string; reservedUntil?: string;
}

const CONDITIONS = [["", "—"], ["NEW", "New"], ["LIKE_NEW", "Like new"], ["USED", "Used"], ["PARTS", "For parts"]] as const;

export function SellerItemForm({
  action, item = {}, isNew, channels = [], sources = [], currency, categories = [], locations = [],
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  item?: ItemFormValues; isNew?: boolean;
  channels?: { id: string; name: string; color: string }[];
  sources?: { id: string; label: string }[];
  currency: string; categories?: string[]; locations?: string[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = (k: keyof ItemFormValues) => state?.values?.[k] ?? item[k] ?? "";
  const field = (k: keyof ItemFormValues, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <div>
      <label className="pn-label" htmlFor={`f-${k}`}>{label}</label>
      <input className="pn-input" id={`f-${k}`} name={k} defaultValue={v(k)} {...extra} />
      {hint && <p className="mt-1 text-[12px] text-muted">{hint}</p>}
    </div>
  );
  const ticked = new Set(state?.values ? Object.entries(state.values).filter(([k]) => k === "channel").map(([, x]) => x) : []);
  return (
    <form action={formAction} className="grid gap-6">
      {item.id && <input type="hidden" name="id" value={item.id} />}
      <FormMessage state={state} />

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-[16px] font-semibold">What it is</legend>
        {field("name", "Name", { required: true, maxLength: 100, autoFocus: isNew })}
        {field("nicknames", "Nicknames / search words", { maxLength: 300, placeholder: "e.g. red nike 10, am90" }, "Short names you'd type to find it fast. Separate with commas.")}
        <div className="grid gap-4 sm:grid-cols-3">
          {field("sku", "SKU", { maxLength: 60 })}
          {field("barcode", "Barcode", { maxLength: 60, inputMode: "numeric" })}
          <div>
            <label className="pn-label" htmlFor="f-condition">Condition</label>
            <select className="pn-input" id="f-condition" name="condition" defaultValue={v("condition")}>{CONDITIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("category", "Category", { maxLength: 60, list: "categories" })}
          {field("brand", "Brand", { maxLength: 60 })}
        </div>
        <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <div>
          <label className="pn-label" htmlFor="f-description">Description</label>
          <textarea className="pn-input min-h-[70px]" id="f-description" name="description" defaultValue={v("description")} maxLength={2000} />
        </div>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-[16px] font-semibold">Prices <span className="font-normal text-muted">({currency})</span></legend>
        <div className="grid gap-4 sm:grid-cols-4">
          {field("purchaseCost", isNew ? "Cost (each)" : "Usual cost (each)", { inputMode: "decimal" }, "What you paid")}
          {field("retailPrice", "Retail price", { inputMode: "decimal" }, "Usual full price")}
          {field("salesPrice", "Sale price", { inputMode: "decimal" }, "Your asking price")}
          {field("minPrice", "Lowest price", { inputMode: "decimal" }, "You'll be warned below this")}
        </div>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-[16px] font-semibold">Where and when</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          {field("location", "Location", { maxLength: 80, list: "locations", placeholder: "e.g. Garage – Shelf B3" }, "Shelf, bin or room")}
          {field("supplierName", "Bought from", { maxLength: 100 })}
          {field("purchaseDate", "Purchase date", { type: "date" })}
        </div>
        <datalist id="locations">{locations.map((c) => <option key={c} value={c} />)}</datalist>
        {isNew && (
          <div className="grid gap-4 sm:grid-cols-3">
            {field("quantity" as keyof ItemFormValues, "Quantity", { inputMode: "decimal", defaultValue: state?.values?.quantity ?? "1" })}
            <div className="sm:col-span-2">
              <label className="pn-label" htmlFor="f-source">Paid for from</label>
              <select className="pn-input" id="f-source" name="source" defaultValue={state?.values?.source ?? "opening"}>
                <option value="opening">Already owned (opening stock)</option>
                {sources.map((s) => <option key={s.id} value={s.id}>Paid from {s.label}</option>)}
              </select>
              <p className="mt-1 text-[12px] text-muted">Opening stock goes against Opening balance equity; a payment comes out of that account.</p>
            </div>
          </div>
        )}
        {!isNew && (
          <div className="grid gap-4 sm:grid-cols-3">
            {field("reorderPoint", "Reorder point", { inputMode: "decimal" }, "Warn when stock falls to this")}
            {field("reservedFor", "Reserved for", { maxLength: 100, placeholder: "Buyer's name" })}
            {field("reservedUntil", "Reserved until", { type: "date" })}
          </div>
        )}
        <div>
          <label className="pn-label" htmlFor="f-notes">Notes</label>
          <textarea className="pn-input min-h-[60px]" id="f-notes" name="notes" defaultValue={v("notes")} maxLength={2000} placeholder="Size, colour, model number, flaws…" />
        </div>
      </fieldset>

      {isNew && channels.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-[16px] font-semibold">Listed on</legend>
          <div className="flex flex-wrap gap-3">
            {channels.map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded-md border border-line px-3 py-2">
                <input type="checkbox" name="channel" value={c.id} defaultChecked={ticked.has(c.id)} />
                <span className="size-2.5 rounded-full" style={{ background: c.color }} aria-hidden />{c.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div><SubmitButton>{isNew ? "Add item" : "Save changes"}</SubmitButton></div>
    </form>
  );
}
