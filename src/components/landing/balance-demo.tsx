"use client";
import { useMemo, useState } from "react";

const fmt = (cents: number) =>
  "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toCents = (v: string) => {
  const n = Number(v.replace(/[,\s$]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

/** A tiny, real double-entry check visitors can play with. */
export function BalanceDemo() {
  const [sales, setSales] = useState("4,800.00");
  const [tax, setTax] = useState("384.00");
  const bank = 518400;
  const { credit, diff, valid } = useMemo(() => {
    const s = toCents(sales), t = toCents(tax);
    const ok = Number.isFinite(s) && Number.isFinite(t);
    const c = ok ? s + t : 0;
    return { credit: c, diff: bank - c, valid: ok };
  }, [sales, tax]);
  const balanced = valid && diff === 0;

  return (
    <div className="w-[340px] rounded-2xl border border-white/10 bg-[#141A38]/90 p-5 text-[13px] text-[#E6E7FB] shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-semibold">Journal entry #128</span>
        <span
          aria-live="polite"
          className={`inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[12px] font-semibold transition-colors ${
            balanced ? "bg-[#0D3A33] text-[#3FE0BA]" : "bg-[#3D2C0A] text-[#FFC266]"
          }`}
        >
          <span className="size-1.5 rounded-full bg-current" />
          {balanced ? "Balanced" : valid ? `Off by ${fmt(Math.abs(diff))}` : "Check amounts"}
        </span>
      </div>
      <div className="grid grid-cols-[1fr_92px_92px] gap-x-2 gap-y-1.5 tabular-nums">
        <span className="text-[11px] uppercase tracking-wide text-[#9EA3CF]">Account</span>
        <span className="text-right text-[11px] uppercase tracking-wide text-[#9EA3CF]">Debit</span>
        <span className="text-right text-[11px] uppercase tracking-wide text-[#9EA3CF]">Credit</span>

        <span className="flex h-8 items-center">Business checking</span>
        <span className="flex h-8 items-center justify-end">{fmt(bank)}</span>
        <span />

        <label htmlFor="demo-sales" className="flex h-8 items-center">Food sales</label>
        <span />
        <input id="demo-sales" value={sales} onChange={(e) => setSales(e.target.value)} inputMode="decimal"
          className="h-8 rounded-md border border-white/10 bg-white/5 px-2 text-right outline-none focus:border-[#A3A6FF]" />

        <label htmlFor="demo-tax" className="flex h-8 items-center">Sales tax payable</label>
        <span />
        <input id="demo-tax" value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal"
          className="h-8 rounded-md border border-white/10 bg-white/5 px-2 text-right outline-none focus:border-[#A3A6FF]" />

        <span className="mt-1 flex h-8 items-center border-t border-white/10 font-semibold">Total</span>
        <span className="mt-1 flex h-8 items-center justify-end border-t border-white/10 font-semibold">{fmt(bank)}</span>
        <span className="mt-1 flex h-8 items-center justify-end border-t border-white/10 font-semibold">{valid ? fmt(credit) : "—"}</span>
      </div>
      <button
        type="button"
        disabled={!balanced}
        className="mt-4 h-9 w-full rounded-lg bg-[#3B3FD8] font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
      >
        {balanced ? "Post entry" : "Can't post until it balances"}
      </button>
      <p className="mt-2 text-center text-[11px] text-[#9EA3CF]">Try changing an amount.</p>
    </div>
  );
}
