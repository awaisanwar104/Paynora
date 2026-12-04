// Money helpers. All amounts are bigint minor units (e.g. cents). Never floats.

const MINOR_DIGITS: Record<string, number> = { JPY: 0, KRW: 0, VND: 0, KWD: 3, BHD: 3, OMR: 3 };

export function minorDigits(currency: string): number {
  return MINOR_DIGITS[currency.toUpperCase()] ?? 2;
}

/**
 * Parse a user-typed amount ("1,240.50", "1240.5", " 12 ") into minor units.
 * Returns null for empty input; throws on invalid input or too many decimals.
 */
export function parseAmount(input: string, currency = "USD"): bigint | null {
  const raw = input.replace(/[\s,]/g, "");
  if (raw === "") return null;
  const digits = minorDigits(currency);
  const m = /^(-)?(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!m) throw new Error(`"${input}" is not a valid amount`);
  const [, neg, whole, frac = ""] = m;
  if (frac.length > digits) {
    throw new Error(`"${input}" has more than ${digits} decimal places`);
  }
  const value = BigInt(whole) * 10n ** BigInt(digits) + BigInt((frac + "0".repeat(digits)).slice(0, digits) || "0");
  return neg ? -value : value;
}

/** Format minor units for display: 124050n → "1,240.50" (or "$1,240.50" with symbol). */
export function formatAmount(minor: bigint, currency = "USD", opts: { symbol?: boolean } = {}): string {
  const digits = minorDigits(currency);
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const base = 10n ** BigInt(digits);
  const whole = (abs / base).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = digits > 0 ? "." + (abs % base).toString().padStart(digits, "0") : "";
  let out = whole + frac;
  if (opts.symbol) {
    const sym = currencySymbol(currency);
    out = sym.length === 1 ? sym + out : `${sym} ${out}`;
  }
  return neg ? `-${out}` : out;
}

export function currencySymbol(currency: string): string {
  const map: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", INR: "₹", AUD: "A$", CAD: "C$" };
  return map[currency.toUpperCase()] ?? currency.toUpperCase();
}

export const CURRENCIES = ["USD", "EUR", "GBP", "PKR", "INR", "AED", "SAR", "CAD", "AUD", "JPY"] as const;
