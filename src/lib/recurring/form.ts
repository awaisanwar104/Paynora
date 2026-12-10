// Parsing the schedule part of recurring template forms.
import { parseISODate } from "../dates";
import { LedgerError } from "../ledger/validate";
import { requireDate } from "../documents/forms";

/** Schedule fields shared by recurring invoices, bills and journal entries. */
export function scheduleOf(p: { name: string; every: string; unit: string; date: string; endDate: string; remaining: string }) {
  const every = Number(p.every);
  if (!Number.isInteger(every)) throw new LedgerError("Repeat every 1 to 52 periods.");
  if (!["WEEK", "MONTH", "YEAR"].includes(p.unit)) throw new LedgerError("Choose weeks, months or years.");
  const remaining = p.remaining.trim() ? Number(p.remaining) : null;
  if (remaining != null && !Number.isInteger(remaining)) throw new LedgerError("Enter how many times as a whole number.");
  if (!p.name.trim()) throw new LedgerError("Give the template a name.");
  return {
    name: p.name.trim(), every, unit: p.unit as "WEEK" | "MONTH" | "YEAR", nextDate: requireDate(p.date, "start date"),
    endDate: p.endDate ? parseISODate(p.endDate) : null, remaining,
  };
}

