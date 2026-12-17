"use client";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

interface Ch { id: string; name: string; feeBasisPoints: number; feeFixed: string; depositAccountId: string | null }

/**
 * Text → smallest units (cents) as a BigInt, the same way the server reads it, or null when it isn't a
 * valid amount. Working in whole cents avoids floating-point surprises (27.1 × 3 ≠ 81.30000000000001).
 */
function toMinor(s: string, digits: number): bigint | null {
  const raw = s.replace(/[\s,]/g, "");
  if (raw === "") return 0n;
  const m = /^(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!m || (m[2] ?? "").length > digits) return null;
  return BigInt(m[1]) * 10n ** BigInt(digits) + BigInt(((m[2] ?? "") + "0".repeat(digits)).slice(0, digits) || "0");
}
/** Quantity text → thousandths, or null. */
function toMilli(s: string): bigint | null {
  const raw = s.replace(/[\s,]/g, "");
  if (raw === "") return 1000n;
  const m = /^(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!m || (m[2] ?? "").length > 3) return null;
  return BigInt(m[1]) * 1000n + BigInt(((m[2] ?? "") + "000").slice(0, 3));
}
function show(minor: bigint, digits: number) {
  const neg = minor < 0n, a = neg ? -minor : minor, f = 10n ** BigInt(digits);
  const whole = (a / f).toLocaleString("en-US");
  return `${neg ? "−" : ""}${whole}${digits ? "." + (a % f).toString().padStart(digits, "0") : ""}`;
}

/** "Mark as sold": channel, when, how many, price each, fees (blank = the channel's default), shipping, buyer. */
export function SellForm({
  action, itemId, channels, deposits, defaultPrice, stockMilli, stockValue, minPrice, today, currency, minorDigits,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  itemId: string; channels: Ch[]; deposits: { id: string; label: string }[];
  defaultPrice: string; stockMilli: string; stockValue: string; minPrice: string | null; today: string; currency: string; minorDigits: number;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = (k: string, d = "") => state?.values?.[k] ?? d;
  const [ch, setCh] = useState(v("channelId", channels[0]?.id ?? ""));
  const [qty, setQty] = useState(v("quantity", "1"));
  const [each, setEach] = useState(v("unitPrice", defaultPrice));
  const [mode, setMode] = useState<"each" | "total">(v("priceMode") === "total" ? "total" : "each");
  const [lot, setLot] = useState(v("totalPrice"));
  const [shipIn, setShipIn] = useState(v("shippingCharged"));
  const [shipOut, setShipOut] = useState(v("shippingCost"));
  const [feeTyped, setFeeTyped] = useState(v("fees"));
  const c = channels.find((x) => x.id === ch);
  if (channels.length === 0) return <p className="text-[14px] text-muted">Add a sales channel first, under Sales channels.</p>;

  const d = minorDigits;
  const q = toMilli(qty), typedEach = toMinor(each, d), typedLot = lot.trim() ? toMinor(lot, d) : null, si = toMinor(shipIn, d), so = toMinor(shipOut, d), ft = feeTyped.trim() ? toMinor(feeTyped, d) : undefined;
  const stock = BigInt(stockMilli);
  const problems: string[] = [];
  if (q == null || q <= 0n) problems.push("Enter how many sold (more than 0, up to 3 decimals).");
  else if (q > stock) problems.push(`Only ${show(stock, 3).replace(/\.?0+$/, "")} in stock.`);
  if (mode === "each" && typedEach == null) problems.push(`Enter the price each as a number with up to ${d} decimals.`);
  if (mode === "total" && typedLot == null) problems.push(`Enter the price for all of them as a number with up to ${d} decimals.`);
  if (si == null || so == null) problems.push("Shipping must be a number, or left blank.");
  if (ft === null) problems.push("Fees must be a number, or left blank for the usual fee.");
  // Same rounding as the server: half up, on whole units.
  const total = q == null || q <= 0n ? null : mode === "total" ? typedLot : typedEach != null ? (typedEach * q + 500n) / 1000n : null;
  // Price per unit, for the lowest-price check and the "each" hint on a bundle.
  const e = total != null && q != null && q > 0n ? (total * 1000n) / q : null;
  const base = total != null && si != null ? total + si : null;
  const autoFee = c && base != null && base > 0n ? (base * BigInt(c.feeBasisPoints) + 5000n) / 10000n + BigInt(c.feeFixed) : 0n;
  const fee = ft === undefined ? autoFee : ft;
  // Cost at average cost, exactly as the server takes it out of stock: all of it for the last units.
  const value = BigInt(stockValue);
  const cost = q != null && q > 0n && q <= stock ? (q === stock ? value : (2n * value * q + stock) / (2n * stock)) : null;
  const profit = total != null && si != null && so != null && fee != null && cost != null ? total + si - fee - so - cost : null;
  const below = minPrice != null && e != null && e < BigInt(minPrice);

  return (
    <form action={formAction} className="grid gap-4" data-testid="sell-form">
      <input type="hidden" name="itemId" value={itemId} />
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <label className="pn-label" htmlFor="s-channel">Sold on</label>
          <select className="pn-input" id="s-channel" name="channelId" value={ch} onChange={(x) => setCh(x.target.value)}>
            {channels.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div><label className="pn-label" htmlFor="s-date">Date</label><input className="pn-input" id="s-date" name="soldDate" type="date" required max={today} defaultValue={v("soldDate", today)} /></div>
        <div><label className="pn-label" htmlFor="s-time">Time</label><input className="pn-input" id="s-time" name="soldTime" type="time" defaultValue={v("soldTime", "12:00")} /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div><label className="pn-label" htmlFor="s-qty">Quantity</label><input className="pn-input" id="s-qty" name="quantity" inputMode="decimal" value={qty} onChange={(x) => setQty(x.target.value)} /><p className="mt-1 text-[12px] text-muted">{show(stock, 3).replace(/\.?0+$/, "")} in stock</p></div>
        <div>
          <input type="hidden" name="priceMode" value={mode} />
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="pn-label mb-0" htmlFor={mode === "each" ? "s-price" : "s-lot"}>{mode === "each" ? "Price each" : "Price for all"} ({currency})</label>
            <span className="inline-flex overflow-hidden rounded-md border border-line text-[11px]" role="group" aria-label="How the price is given">
              <button type="button" onClick={() => setMode("each")} aria-pressed={mode === "each"} className={`px-2 py-0.5 ${mode === "each" ? "bg-brand text-white" : "hover:bg-sunken"}`}>Each</button>
              <button type="button" onClick={() => setMode("total")} aria-pressed={mode === "total"} className={`px-2 py-0.5 ${mode === "total" ? "bg-brand text-white" : "hover:bg-sunken"}`} data-testid="bundle-toggle">Bundle</button>
            </span>
          </div>
          {mode === "each"
            ? <input className="pn-input" id="s-price" name="unitPrice" inputMode="decimal" required value={each} onChange={(x) => setEach(x.target.value)} />
            : <input className="pn-input" id="s-lot" name="totalPrice" inputMode="decimal" required value={lot} onChange={(x) => setLot(x.target.value)} placeholder={total == null && typedEach != null && q != null ? show((typedEach * q + 500n) / 1000n, d) : ""} />}
          {below ? <p className="mt-1 text-[12px] text-danger">Below your lowest price of {show(BigInt(minPrice!), d)} each</p>
            : <p className="mt-1 text-[12px] text-muted">{mode === "each" ? "For one unit" : e != null ? `One price for the lot · works out at ${show(e, d)} each` : "One price for the lot (a bundle deal)"}</p>}
        </div>
        <div><label className="pn-label" htmlFor="s-fees">Fees (total)</label><input className="pn-input" id="s-fees" name="fees" inputMode="decimal" value={feeTyped} onChange={(x) => setFeeTyped(x.target.value)} placeholder={show(autoFee, d)} /><p className="mt-1 text-[12px] text-muted">Blank = {c?.name}&apos;s usual fee on total + shipping</p></div>
        <div><label className="pn-label" htmlFor="s-dep">Money goes to</label>
          <select className="pn-input" id="s-dep" name="depositAccountId" key={ch} defaultValue={c?.depositAccountId ?? ""}>
            <option value="">{c?.depositAccountId ? "Channel's account" : "First bank account"}</option>
            {deposits.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div><label className="pn-label" htmlFor="s-shipc">Shipping charged to buyer</label><input className="pn-input" id="s-shipc" name="shippingCharged" inputMode="decimal" value={shipIn} onChange={(x) => setShipIn(x.target.value)} placeholder="0" /></div>
        <div><label className="pn-label" htmlFor="s-shipp">Shipping you paid</label><input className="pn-input" id="s-shipp" name="shippingCost" inputMode="decimal" value={shipOut} onChange={(x) => setShipOut(x.target.value)} placeholder="0" /></div>
        <div><label className="pn-label" htmlFor="s-buyer">Buyer</label><input className="pn-input" id="s-buyer" name="buyer" maxLength={100} defaultValue={v("buyer")} /></div>
        <div><label className="pn-label" htmlFor="s-order">Order number</label><input className="pn-input" id="s-order" name="orderNumber" maxLength={60} defaultValue={v("orderNumber")} /></div>
      </div>
      <div><label className="pn-label" htmlFor="s-note">Note</label><input className="pn-input" id="s-note" name="note" maxLength={300} defaultValue={v("note")} /></div>

      <dl className="grid gap-2 rounded-lg border border-line bg-sunken p-4 text-[14px] sm:grid-cols-5" data-testid="sale-preview" aria-live="polite">
        <div><dt className="text-[12px] text-muted">{mode === "total" ? `Bundle price (${q != null && q > 0n ? show(q, 3).replace(/\.?0+$/, "") : "?"} items)` : `Total (${q != null && q > 0n ? show(q, 3).replace(/\.?0+$/, "") : "?"} × price each)`}</dt><dd className="font-semibold" data-testid="sale-total">{total != null ? show(total, d) : "—"}</dd></div>
        <div><dt className="text-[12px] text-muted">+ Shipping charged</dt><dd>{si != null ? show(si, d) : "—"}</dd></div>
        <div><dt className="text-[12px] text-muted">− Fees − shipping paid</dt><dd>{fee != null && so != null ? show(fee + so, d) : "—"}</dd></div>
        <div><dt className="text-[12px] text-muted">− Cost of goods</dt><dd>{cost != null ? show(cost, d) : "—"}</dd></div>
        <div><dt className="text-[12px] text-muted">= Profit</dt><dd className={`font-semibold ${profit != null && profit < 0n ? "text-danger" : "text-success"}`} data-testid="sale-profit">{profit != null ? show(profit, d) : "—"}</dd></div>
      </dl>
      {profit != null && profit < 0n && <p className="text-[13px] text-danger">This sale loses money after fees, shipping and what the item cost.</p>}
      {problems.length > 0 && <ul className="text-[13px] text-danger" role="alert">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div><SubmitButton pendingText="Recording…">Mark as sold</SubmitButton></div>
    </form>
  );
}
