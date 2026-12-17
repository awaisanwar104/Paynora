// Automatic reference exchange rates. Two free sources, neither needing an account:
//   - Frankfurter (European Central Bank reference rates) for the ~30 currencies the ECB publishes;
//   - ExchangeRate-API's open endpoint for everything else (PKR, AED, SAR…), with attribution.
// Rates are saved like typed-in ones (source "ecb" or "er-api"), so documents use them the same
// way. A rate someone typed for the same day is never overwritten.
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { invertQuote, formatFxRate } from "../fx";
import { LedgerError, toLedgerDate } from "../ledger/validate";

/** Currencies with ECB reference rates (Frankfurter). */
export const ECB = new Set(["AUD", "BGN", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "EUR", "GBP", "HKD", "HUF", "IDR", "ILS", "INR", "ISK", "JPY", "KRW", "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "USD", "ZAR"]);

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export interface Quote { rate: bigint; date: string; source: "ecb" | "er-api" }

async function getJson(f: Fetch, url: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await f(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/** Today's reference rate for each currency, as home per 1 unit. Missing currencies are left out. */
export async function fetchRates(home: string, currencies: string[], f: Fetch = fetch): Promise<Record<string, Quote>> {
  const want = [...new Set(currencies.map((c) => c.toUpperCase()))].filter((c) => c !== home && /^[A-Z]{3}$/.test(c));
  const out: Record<string, Quote> = {};
  if (want.length === 0) return out;
  const ecb = ECB.has(home) ? want.filter((c) => ECB.has(c)) : [];
  if (ecb.length) {
    const j = await getJson(f, `https://api.frankfurter.dev/v1/latest?base=${home}&symbols=${ecb.join(",")}`);
    for (const c of ecb) if (j?.rates?.[c] > 0) out[c] = { rate: invertQuote(j.rates[c]), date: String(j.date), source: "ecb" };
  }
  const rest = want.filter((c) => !out[c]);
  if (rest.length) {
    const j = await getJson(f, `https://open.er-api.com/v6/latest/${home}`);
    if (j?.result !== "success") throw new Error("The rate service didn't return rates.");
    const date = new Date(Number(j.time_last_update_unix) * 1000).toISOString().slice(0, 10);
    for (const c of rest) if (j.rates?.[c] > 0) out[c] = { rate: invertQuote(j.rates[c]), date, source: "er-api" };
  }
  return out;
}

/** The foreign currencies a company uses: on customers, vendors or saved rates. */
export async function companyCurrencies(companyId: string, home: string) {
  const [a, b, c] = await Promise.all([
    db.customer.findMany({ where: { companyId, currency: { not: null } }, select: { currency: true }, distinct: ["currency"] }),
    db.vendor.findMany({ where: { companyId, currency: { not: null } }, select: { currency: true }, distinct: ["currency"] }),
    db.exchangeRate.findMany({ where: { companyId }, select: { currency: true }, distinct: ["currency"] }),
  ]);
  return [...new Set([...a, ...b, ...c].map((x) => x.currency!.toUpperCase()))].filter((x) => x !== home).sort();
}

/** Fetch and save today's rates for one company. Returns what was saved and what was kept. */
export async function refreshRates(companyId: string, actor: Actor | null, f: Fetch = fetch) {
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const currencies = await companyCurrencies(companyId, company.currency);
  if (currencies.length === 0) return { saved: [] as string[], kept: [] as string[], missing: [] as string[] };
  let quotes: Record<string, Quote>;
  try {
    quotes = await fetchRates(company.currency, currencies, f);
  } catch (e) {
    throw new LedgerError(`Couldn't get rates right now (${e instanceof Error ? e.message : String(e)}). Try again later or type the rate.`);
  }
  const saved: string[] = [], kept: string[] = [];
  for (const [currency, q] of Object.entries(quotes)) {
    const date = toLedgerDate(new Date(q.date));
    const existing = await db.exchangeRate.findUnique({ where: { companyId_currency_date: { companyId, currency, date } } });
    if (existing && existing.source === "manual") { kept.push(currency); continue; }
    await db.exchangeRate.upsert({
      where: { companyId_currency_date: { companyId, currency, date } },
      create: { companyId, currency, date, rate: q.rate, source: q.source },
      update: { rate: q.rate, source: q.source },
    });
    saved.push(`${currency} ${formatFxRate(q.rate)}`);
  }
  if (saved.length) {
    await audit(db, companyId, actor, { action: "fxrate.fetch", entityType: "ExchangeRate", entityId: companyId, summary: `Fetched reference rates: ${saved.join(", ")} ${company.currency}` });
  }
  return { saved, kept, missing: currencies.filter((c) => !quotes[c]) };
}

/** For the hourly job: companies with automatic rates that don't have today's yet. */
export async function refreshAllRates(today = new Date(), f: Fetch = fetch) {
  const day = toLedgerDate(today);
  let refreshed = 0;
  const failed: { name: string; error: string }[] = [];
  for (const c of await db.company.findMany({ where: { autoRates: true }, select: { id: true, name: true } })) {
    // Once a day is enough: skip when an automatic rate was saved since yesterday.
    const recent = await db.exchangeRate.findFirst({ where: { companyId: c.id, source: { not: "manual" }, createdAt: { gte: new Date(day.getTime() - 86_400_000) } } });
    if (recent) continue;
    try {
      if ((await refreshRates(c.id, null, f)).saved.length) refreshed++;
    } catch (e) {
      failed.push({ name: `Exchange rates for ${c.name}`, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { refreshed, failed };
}
