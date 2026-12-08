// Date ranges for reports, including named presets that roll forward ("this month").
import { fiscalYearStart, isoDate, parseISODate } from "../dates";

export const PRESETS = [
  ["this-month", "This month"],
  ["last-month", "Last month"],
  ["this-quarter", "This quarter"],
  ["last-quarter", "Last quarter"],
  ["this-year", "This fiscal year"],
  ["last-year", "Last fiscal year"],
  ["year-to-date", "Fiscal year to date"],
  ["last-12-months", "Last 12 months"],
] as const;
export type Preset = (typeof PRESETS)[number][0];

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const lastDay = (y: number, m: number) => utc(y, m + 1, 0);

export function presetRange(preset: string, today: Date, fyStartMonth: number): { from: Date; to: Date } | null {
  const y = today.getUTCFullYear(), m = today.getUTCMonth();
  const fy = fiscalYearStart(today, fyStartMonth);
  const q = Math.floor(m / 3) * 3;
  switch (preset) {
    case "this-month": return { from: utc(y, m, 1), to: lastDay(y, m) };
    case "last-month": return { from: utc(y, m - 1, 1), to: lastDay(y, m - 1) };
    case "this-quarter": return { from: utc(y, q, 1), to: lastDay(y, q + 2) };
    case "last-quarter": return { from: utc(y, q - 3, 1), to: lastDay(y, q - 1) };
    case "this-year": return { from: fy, to: utc(fy.getUTCFullYear() + 1, fy.getUTCMonth(), 0) };
    case "last-year": return { from: utc(fy.getUTCFullYear() - 1, fy.getUTCMonth(), 1), to: utc(fy.getUTCFullYear(), fy.getUTCMonth(), 0) };
    case "year-to-date": return { from: fy, to: today };
    case "last-12-months": return { from: utc(y, m - 11, 1), to: lastDay(y, m) };
    default: return null;
  }
}

export interface RangeParams { preset?: string; from?: string; to?: string; asOf?: string }

/** A preset wins over explicit dates; missing dates fall back to the fiscal year to date. */
export function resolveRange(p: RangeParams, today: Date, fyStartMonth: number) {
  const fromPreset = p.preset ? presetRange(p.preset, today, fyStartMonth) : null;
  if (fromPreset) return { ...fromPreset, preset: p.preset! };
  const to = parseISODate(p.to) ?? today;
  const from = parseISODate(p.from) ?? fiscalYearStart(to, fyStartMonth);
  return from <= to ? { from, to, preset: "" } : { from: to, to: from, preset: "" };
}

export function resolveAsOf(p: RangeParams, today: Date, fyStartMonth: number) {
  if (p.preset) { const r = presetRange(p.preset, today, fyStartMonth); if (r) return r.to; }
  return parseISODate(p.asOf) ?? today;
}

/** Split a range into calendar months or quarters (clipped to the range). */
export function periods(from: Date, to: Date, by: "month" | "quarter"): { from: Date; to: Date; label: string }[] {
  const out: { from: Date; to: Date; label: string }[] = [];
  const step = by === "month" ? 1 : 3;
  let y = from.getUTCFullYear(), m = from.getUTCMonth();
  if (by === "quarter") m = Math.floor(m / 3) * 3;
  while (utc(y, m, 1) <= to && out.length < 60) {
    const start = utc(y, m, 1), end = lastDay(y, m + step - 1);
    const label = by === "month"
      ? start.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })
      : `Q${Math.floor(start.getUTCMonth() / 3) + 1} ${start.getUTCFullYear()}`;
    out.push({ from: start < from ? from : start, to: end > to ? to : end, label });
    m += step;
    if (m > 11) { y += Math.floor(m / 12); m %= 12; }
  }
  return out;
}

export { isoDate };
