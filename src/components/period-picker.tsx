import Link from "next/link";

const PERIODS = [["today", "Today"], ["week", "This week"], ["month", "This month"], ["quarter", "This quarter"], ["year", "This year"], ["custom", "Custom"]] as const;

/** A GET form that sets ?period= (and from/to for a custom range). Links keep the page's path. */
export function PeriodPicker({ path, period, from, to, anchor }: { path: string; period: string; from?: string; to?: string; anchor?: string }) {
  return (
    <form action={`${path}${anchor ? `#${anchor}` : ""}`} className="flex flex-wrap items-end gap-2" aria-label="Date range" data-testid="period-picker">
      <div className="flex flex-wrap gap-1" role="group">
        {PERIODS.filter(([k]) => k !== "custom").map(([k, l]) => (
          <Link key={k} href={`${path}?period=${k}${anchor ? `#${anchor}` : ""}`} aria-current={period === k ? "true" : undefined}
            className={`rounded-full border px-3 py-1 text-[13px] ${period === k ? "border-brand bg-brand-soft font-medium text-brand-text" : "border-line hover:bg-sunken"}`}>{l}</Link>
        ))}
      </div>
      <input type="hidden" name="period" value="custom" />
      <label className="sr-only" htmlFor="pp-from">From</label>
      <input className="pn-input h-8 w-[150px] py-0 text-[13px]" type="date" id="pp-from" name="from" defaultValue={period === "custom" ? from : ""} />
      <label className="sr-only" htmlFor="pp-to">To</label>
      <input className="pn-input h-8 w-[150px] py-0 text-[13px]" type="date" id="pp-to" name="to" defaultValue={period === "custom" ? to : ""} />
      <button className="pn-btn pn-btn-secondary pn-btn-sm">Custom range</button>
    </form>
  );
}
