// Exchange-rate maths. Pure: no database access, unit-tested in tests/fx.test.ts.
//
// The books are kept in the company's own ("home") currency. A document in another currency keeps
// its own amounts plus a rate, and posts the home-currency value. Rates are "home currency per one
// unit of the foreign currency", stored as integers × 10^8 so they never touch floating point.
import { LedgerError } from "./ledger/validate";
import { minorDigits } from "./money";

export const FX_SCALE = 100_000_000n;

/** Round half away from zero for a non-negative numerator and positive denominator. */
function divRound(n: bigint, d: bigint): bigint {
  const neg = n < 0n;
  const a = neg ? -n : n;
  const q = (a * 2n + d) / (2n * d);
  return neg ? -q : q;
}

/** "280.5" → 28050000000n. Up to 8 decimals, above zero. */
export function parseFxRate(input: string): bigint {
  const raw = input.replace(/[\s,]/g, "");
  const m = /^(\d{1,9})(?:\.(\d{0,8}))?$/.exec(raw);
  if (!m) throw new LedgerError("Enter the exchange rate as a number, like 1.0825.");
  const rate = BigInt(m[1]) * FX_SCALE + BigInt(((m[2] ?? "") + "00000000").slice(0, 8));
  if (rate <= 0n) throw new LedgerError("The exchange rate must be above zero.");
  return rate;
}

/**
 * Rate services quote "foreign units per 1 home unit" (base = home). Turn that into our
 * "home per 1 foreign" × 10^8, without floating point: "0.9234" → 1 / 0.9234 = 1.08295430…
 */
export function invertQuote(foreignPerHome: number | string): bigint {
  const str = typeof foreignPerHome === "number" ? foreignPerHome.toFixed(12) : foreignPerHome.trim();
  const m = /^(\d+)(?:\.(\d+))?$/.exec(str);
  if (!m) throw new LedgerError(`Unexpected rate "${foreignPerHome}".`);
  const frac = (m[2] ?? "").slice(0, 12).padEnd(12, "0");
  const scaled = BigInt(m[1]) * 10n ** 12n + BigInt(frac); // × 10^12
  if (scaled <= 0n) throw new LedgerError("A rate must be above zero.");
  return divRound(FX_SCALE * 10n ** 12n, scaled);
}

/** 108250000n → "1.0825". */
export function formatFxRate(rate: bigint): string {
  const whole = rate / FX_SCALE;
  const frac = (rate % FX_SCALE).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac.length < 2 ? frac.padEnd(2, "0") : frac}` : `${whole}`;
}

/**
 * Convert an amount in `from` minor units to `home` minor units at `rate`.
 * Handles currencies with different numbers of decimals (yen has none, dinar three).
 */
export function toHome(amount: bigint, rate: bigint, from: string, home: string): bigint {
  if (from.toUpperCase() === home.toUpperCase()) return amount;
  const shift = minorDigits(home) - minorDigits(from);
  const num = amount * rate * (shift > 0 ? 10n ** BigInt(shift) : 1n);
  const den = FX_SCALE * (shift < 0 ? 10n ** BigInt(-shift) : 1n);
  return divRound(num, den);
}

/**
 * How much of a document's home-currency balance a part-payment clears.
 * The last payment clears exactly what is left, so rounding never leaves a cent behind.
 */
export function homeRelief(
  doc: { total: bigint; paid: bigint; homeTotal: bigint; homePaid: bigint; fxRate: bigint; currency: string },
  applied: bigint,
  home: string,
): bigint {
  const leftHome = doc.homeTotal - doc.homePaid;
  if (doc.paid + applied >= doc.total) return leftHome;
  const h = toHome(applied, doc.fxRate, doc.currency, home);
  return h > leftHome ? leftHome : h;
}

export interface FxLine {
  accountId: string;
  debit: bigint;
  credit: bigint;
  description: string;
}

/**
 * The balancing line for a realised exchange difference. `diff` is what was received (or paid)
 * in home currency minus what the receivable (or payable) carried. On money in, a positive diff is
 * a gain (credit); on money out, a positive diff is a loss (debit). Returns null when there is none.
 */
export function exchangeLine(fxAccountId: string, diff: bigint, direction: "in" | "out", description: string): FxLine | null {
  if (diff === 0n) return null;
  const gain = direction === "in" ? diff > 0n : diff < 0n;
  const amt = diff < 0n ? -diff : diff;
  return gain
    ? { accountId: fxAccountId, debit: 0n, credit: amt, description }
    : { accountId: fxAccountId, debit: amt, credit: 0n, description };
}
