// Pure validation for journal entries. No database access, so it is fast and fully unit-tested.

export interface LineInput {
  accountId: string;
  debit: bigint; // minor units, >= 0
  credit: bigint; // minor units, >= 0
  description?: string | null;
  classId?: string | null; // tracking tags (Part 5)
  locationId?: string | null;
}

export interface EntryInput {
  date: Date;
  memo?: string | null;
  reference?: string | null;
  lines: LineInput[];
}

export interface AccountInfo {
  id: string;
  isActive: boolean;
}

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerError";
  }
}

/** Strip a time component: ledger dates are calendar dates (UTC midnight). */
export function toLedgerDate(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function validateEntry(
  entry: EntryInput,
  ctx: { accounts: Map<string, AccountInfo>; lockDate?: Date | null },
): void {
  if (!(entry.date instanceof Date) || Number.isNaN(entry.date.getTime())) {
    throw new LedgerError("Enter a valid date.");
  }
  if (ctx.lockDate && toLedgerDate(entry.date) <= toLedgerDate(ctx.lockDate)) {
    throw new LedgerError(
      `This date is on or before your lock date (${toLedgerDate(ctx.lockDate).toISOString().slice(0, 10)}). Pick a later date or unlock the period.`,
    );
  }
  const lines = entry.lines.filter((l) => l.debit !== 0n || l.credit !== 0n);
  if (lines.length < 2) {
    throw new LedgerError("A journal entry needs at least two lines with amounts.");
  }
  let debits = 0n;
  let credits = 0n;
  lines.forEach((l, i) => {
    const n = i + 1;
    if (!l.accountId) throw new LedgerError(`Line ${n}: choose an account.`);
    const acct = ctx.accounts.get(l.accountId);
    if (!acct) throw new LedgerError(`Line ${n}: that account doesn't exist in this company.`);
    if (!acct.isActive) throw new LedgerError(`Line ${n}: that account is inactive.`);
    if (l.debit < 0n || l.credit < 0n) throw new LedgerError(`Line ${n}: amounts can't be negative.`);
    if (l.debit > 0n && l.credit > 0n) {
      throw new LedgerError(`Line ${n}: enter a debit or a credit, not both.`);
    }
    debits += l.debit;
    credits += l.credit;
  });
  if (debits !== credits) {
    throw new LedgerError(
      `Debits and credits must be equal. They're off by ${formatDiff(debits - credits)}.`,
    );
  }
}

function formatDiff(minor: bigint): string {
  const abs = minor < 0n ? -minor : minor;
  return `${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}

export type AccountTypeName = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";

/** Assets and expenses grow with debits; liabilities, equity and income grow with credits. */
export function isDebitNormal(type: AccountTypeName): boolean {
  return type === "ASSET" || type === "EXPENSE";
}

/** Balance in the account's natural direction (positive = normal). */
export function naturalBalance(type: AccountTypeName, debit: bigint, credit: bigint): bigint {
  return isDebitNormal(type) ? debit - credit : credit - debit;
}
