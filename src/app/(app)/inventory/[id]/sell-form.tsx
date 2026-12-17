"use client";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

interface Ch { id: string; name: string; feeBasisPoints: number; feeFixed: string; depositAccountId: string | null }

/** "Mark as sold": channel, when, how many, price, fees (blank = the channel's default), shipping, buyer. */
export function SellForm({
  action, itemId, channels, deposits, defaultPrice, maxQty, today, currency, minorDigits,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  itemId: string; channels: Ch[]; deposits: { id: string; label: string }[];
  defaultPrice: string; maxQty: string; today: string; currency: string; minorDigits: number;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [ch, setCh] = useState(channels[0]?.id ?? "");
  const [price, setPrice] = useState(defaultPrice);
  const [ship, setShip] = useState(state?.values?.shippingCharged ?? "");
  const c = channels.find((x) => x.id === ch);
  const scale = 10 ** minorDigits;
  const num = (x: string) => Number(x.replace(/[^\d.-]/g, "")) || 0;
  // The fee percentage applies to the sale price plus shipping charged, as most marketplaces do.
  const p = num(price) + num(ship);
  const fee = c && p > 0 ? (Math.round(p * scale * c.feeBasisPoints / 10000) + Number(c.feeFixed)) / scale : 0;
  const v = (k: string, d = "") => state?.values?.[k] ?? d;
  if (channels.length === 0) return <p className="text-[14px] text-muted">Add a sales channel first, under Sales channels.</p>;
  return (
    <form action={formAction} className="grid gap-4" data-testid="sell-form">
      <input type="hidden" name="itemId" value={itemId} />
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <label className="pn-label" htmlFor="s-channel">Sold on</label>
          <select className="pn-input" id="s-channel" name="channelId" value={ch} onChange={(e) => setCh(e.target.value)}>
            {channels.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div><label className="pn-label" htmlFor="s-date">Date</label><input className="pn-input" id="s-date" name="soldDate" type="date" required defaultValue={v("soldDate", today)} /></div>
        <div><label className="pn-label" htmlFor="s-time">Time</label><input className="pn-input" id="s-time" name="soldTime" type="time" defaultValue={v("soldTime", "12:00")} /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div><label className="pn-label" htmlFor="s-qty">Quantity</label><input className="pn-input" id="s-qty" name="quantity" inputMode="decimal" defaultValue={v("quantity", "1")} /><p className="mt-1 text-[12px] text-muted">{maxQty} in stock</p></div>
        <div><label className="pn-label" htmlFor="s-price">Sold for ({currency})</label><input className="pn-input" id="s-price" name="price" inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} /><p className="mt-1 text-[12px] text-muted">Total for all units</p></div>
        <div><label className="pn-label" htmlFor="s-fees">Fees</label><input className="pn-input" id="s-fees" name="fees" inputMode="decimal" defaultValue={v("fees")} placeholder={fee.toFixed(minorDigits)} /><p className="mt-1 text-[12px] text-muted">Blank = {c?.name}&apos;s usual fee on price + shipping</p></div>
        <div><label className="pn-label" htmlFor="s-dep">Money goes to</label>
          <select className="pn-input" id="s-dep" name="depositAccountId" key={ch} defaultValue={c?.depositAccountId ?? ""}>
            <option value="">{c?.depositAccountId ? "Channel's account" : "First bank account"}</option>
            {deposits.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div><label className="pn-label" htmlFor="s-shipc">Shipping charged</label><input className="pn-input" id="s-shipc" name="shippingCharged" inputMode="decimal" value={ship} onChange={(e) => setShip(e.target.value)} placeholder="0" /></div>
        <div><label className="pn-label" htmlFor="s-shipp">Shipping paid</label><input className="pn-input" id="s-shipp" name="shippingCost" inputMode="decimal" defaultValue={v("shippingCost")} placeholder="0" /></div>
        <div><label className="pn-label" htmlFor="s-buyer">Buyer</label><input className="pn-input" id="s-buyer" name="buyer" maxLength={100} defaultValue={v("buyer")} /></div>
        <div><label className="pn-label" htmlFor="s-order">Order number</label><input className="pn-input" id="s-order" name="orderNumber" maxLength={80} defaultValue={v("orderNumber")} /></div>
      </div>
      <div><label className="pn-label" htmlFor="s-note">Note</label><input className="pn-input" id="s-note" name="note" maxLength={300} defaultValue={v("note")} /></div>
      <div><SubmitButton pendingText="Recording…">Mark as sold</SubmitButton></div>
    </form>
  );
}
