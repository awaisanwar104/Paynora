// Pure payroll maths: gross pay, taxes and deductions, pay periods and the journal lines a pay run posts.
// No database access: every rule here is unit-tested in tests/payroll-calc.test.ts.
import type { PayFrequency, PayrollItemKind, PayType } from "@prisma/client";
import { LedgerError, toLedgerDate, type LineInput } from "../ledger/validate";
import { addDays, lineAmount, taxAmount } from "../documents/calc";

export const FREQUENCIES: { value: PayFrequency; label: string; perYear: number }[] = [
  { value: "WEEKLY", label: "Every week", perYear: 52 },
  { value: "BIWEEKLY", label: "Every two weeks", perYear: 26 },
  { value: "SEMIMONTHLY", label: "Twice a month (1st–15th, 16th–end)", perYear: 24 },
  { value: "MONTHLY", label: "Every month", perYear: 12 },
];

export const KIND_LABEL: Record<PayrollItemKind, string> = {
  EMPLOYEE_TAX: "Employee tax (withheld)",
  EMPLOYER_TAX: "Employer tax (company pays)",
  DEDUCTION: "Deduction (withheld)",
};

export function periodsPerYear(f: PayFrequency): number {
  return FREQUENCIES.find((x) => x.value === f)!.perYear;
}

/** Round half away from zero when dividing a non-negative bigint. */
function divRound(n: bigint, d: bigint): bigint {
  return (n * 2n + d) / (2n * d);
}

/**
 * Gross pay for one period. Salaried staff get their yearly salary spread evenly over the year's periods;
 * hourly staff get hours (thousandths) × rate.
 */
export function grossPay(payType: PayType, payRate: bigint, frequency: PayFrequency, hoursMilli: bigint | null): bigint {
  if (payRate <= 0n) throw new LedgerError("Pay rate must be more than zero.");
  if (payType === "SALARY") return divRound(payRate, BigInt(periodsPerYear(frequency)));
  if (hoursMilli === null || hoursMilli < 0n) throw new LedgerError("Enter the hours worked.");
  return lineAmount(hoursMilli, payRate);
}

export interface PayrollItemRule {
  id?: string;
  name: string;
  kind: PayrollItemKind;
  rateBps: number;
  annualWageCap: bigint | null;
}

export interface StubItem {
  name: string;
  kind: PayrollItemKind;
  rateBps: number;
  base: bigint; // the part of gross pay the rate applied to
  amount: bigint;
}

export interface StubTotals {
  gross: bigint;
  employeeTaxes: bigint;
  deductions: bigint;
  employerTaxes: bigint;
  net: bigint;
  items: StubItem[];
}

/**
 * Work out one employee's taxes and deductions. `ytdGross` is what they've already been paid this year;
 * an item with a yearly wage cap only applies to the part of this pay that is still under the cap.
 * Withholding never takes net pay below zero: if it would, the run is refused.
 */
export function computeStub(gross: bigint, items: PayrollItemRule[], ytdGross: bigint): StubTotals {
  if (gross < 0n) throw new LedgerError("Gross pay can't be negative.");
  const out: StubItem[] = [];
  let employeeTaxes = 0n, deductions = 0n, employerTaxes = 0n;
  for (const it of items) {
    let base = gross;
    if (it.annualWageCap !== null) {
      const room = it.annualWageCap - ytdGross;
      base = room <= 0n ? 0n : room < gross ? room : gross;
    }
    const amount = taxAmount(base, it.rateBps);
    out.push({ name: it.name, kind: it.kind, rateBps: it.rateBps, base, amount });
    if (it.kind === "EMPLOYEE_TAX") employeeTaxes += amount;
    else if (it.kind === "DEDUCTION") deductions += amount;
    else employerTaxes += amount;
  }
  const net = gross - employeeTaxes - deductions;
  if (net < 0n) throw new LedgerError("Taxes and deductions add up to more than gross pay. Check the payroll rates.");
  return { gross, employeeTaxes, deductions, employerTaxes, net, items: out };
}

export function sumStubs(stubs: Omit<StubTotals, "items">[]) {
  const t = { gross: 0n, employeeTaxes: 0n, deductions: 0n, employerTaxes: 0n, net: 0n };
  for (const s of stubs) {
    t.gross += s.gross;
    t.employeeTaxes += s.employeeTaxes;
    t.deductions += s.deductions;
    t.employerTaxes += s.employerTaxes;
    t.net += s.net;
  }
  return t;
}

/**
 * The entry a pay run posts:
 *   Dr wages (gross)  Dr payroll taxes (employer share)
 *   Cr payroll liabilities (withheld + employer share)  Cr bank (net pay)
 */
export function payRunEntryLines(
  accounts: { wages: string; employerTax: string; liability: string; payFrom: string },
  t: ReturnType<typeof sumStubs>,
  label: string,
): LineInput[] {
  const owed = t.employeeTaxes + t.deductions + t.employerTaxes;
  const lines: LineInput[] = [
    { accountId: accounts.wages, debit: t.gross, credit: 0n, description: `Gross pay · ${label}` },
    { accountId: accounts.employerTax, debit: t.employerTaxes, credit: 0n, description: `Employer taxes · ${label}` },
    { accountId: accounts.liability, debit: 0n, credit: owed, description: `Withheld and owed · ${label}` },
    { accountId: accounts.payFrom, debit: 0n, credit: t.net, description: `Net pay · ${label}` },
  ];
  return lines.filter((l) => l.debit !== 0n || l.credit !== 0n);
}

/** The pay period that follows one ending on `lastEnd` (or the one containing `today` if none). */
export function nextPeriod(frequency: PayFrequency, lastEnd: Date | null, today: Date): { start: Date; end: Date } {
  const start = lastEnd ? addDays(lastEnd, 1) : periodContaining(frequency, today).start;
  return { start, end: periodEnd(frequency, start) };
}

function periodContaining(frequency: PayFrequency, d: Date) {
  const day = toLedgerDate(d);
  if (frequency === "MONTHLY") {
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
    return { start, end: periodEnd(frequency, start) };
  }
  if (frequency === "SEMIMONTHLY") {
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() <= 15 ? 1 : 16));
    return { start, end: periodEnd(frequency, start) };
  }
  // Weekly and every two weeks start on a Monday.
  const back = (day.getUTCDay() + 6) % 7;
  const start = addDays(day, -back - (frequency === "BIWEEKLY" ? 7 : 0));
  return { start, end: periodEnd(frequency, start) };
}

function periodEnd(frequency: PayFrequency, start: Date): Date {
  const s = toLedgerDate(start);
  switch (frequency) {
    case "WEEKLY":
      return addDays(s, 6);
    case "BIWEEKLY":
      return addDays(s, 13);
    case "SEMIMONTHLY":
      return s.getUTCDate() <= 15
        ? new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 15))
        : new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 0));
    case "MONTHLY":
      return new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate() - 1));
  }
}

export function employeeName(e: { firstName: string; lastName: string }) {
  return `${e.firstName} ${e.lastName}`.trim();
}
