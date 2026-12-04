// Calendar-date helpers. Ledger dates are stored as UTC midnight.

export function todayISO(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
}

export function parseISODate(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Start of the fiscal year containing `on`, given the company's start month (1–12). */
export function fiscalYearStart(on: Date, startMonth: number): Date {
  const y = on.getUTCFullYear();
  const m = on.getUTCMonth() + 1;
  return new Date(Date.UTC(m >= startMonth ? y : y - 1, startMonth - 1, 1));
}

export function monthStart(on: Date): Date {
  return new Date(Date.UTC(on.getUTCFullYear(), on.getUTCMonth(), 1));
}

export function formatDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
