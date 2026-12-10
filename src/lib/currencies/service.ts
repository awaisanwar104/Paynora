// Exchange rates, typed in by hand. A document uses the latest rate on or before its date.
import { db } from "../db";
import { audit, type Actor } from "../audit";
import { LedgerError, toLedgerDate } from "../ledger/validate";
import { formatFxRate } from "../fx";

export async function saveExchangeRate(companyId: string, actor: Actor, input: { currency: string; date: Date; rate: bigint }) {
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new LedgerError("Choose a currency.");
  if (input.rate <= 0n) throw new LedgerError("The rate must be above zero.");
  return db.$transaction(async (tx) => {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    if (currency === company.currency) throw new LedgerError(`${currency} is your own currency; its rate is always 1.`);
    const date = toLedgerDate(input.date);
    const r = await tx.exchangeRate.upsert({
      where: { companyId_currency_date: { companyId, currency, date } },
      create: { companyId, currency, date, rate: input.rate },
      update: { rate: input.rate },
    });
    await audit(tx, companyId, actor, { action: "fxrate.save", entityType: "ExchangeRate", entityId: r.id, summary: `Set 1 ${currency} = ${formatFxRate(input.rate)} ${company.currency} from ${date.toISOString().slice(0, 10)}`, after: r });
    return r;
  });
}

export async function deleteExchangeRate(companyId: string, actor: Actor, id: string) {
  return db.$transaction(async (tx) => {
    const r = await tx.exchangeRate.findFirst({ where: { id, companyId } });
    if (!r) throw new LedgerError("Rate not found.");
    await tx.exchangeRate.delete({ where: { id } });
    await audit(tx, companyId, actor, { action: "fxrate.delete", entityType: "ExchangeRate", entityId: id, summary: `Removed the ${r.currency} rate of ${r.date.toISOString().slice(0, 10)}`, before: r });
  });
}

/** The latest rate for each currency, for forms to suggest. */
export async function latestRates(companyId: string, on = new Date()) {
  const rows = await db.exchangeRate.findMany({ where: { companyId, date: { lte: toLedgerDate(on) } }, orderBy: { date: "desc" } });
  const out: Record<string, { rate: string; date: string }> = {};
  for (const r of rows) out[r.currency] ??= { rate: formatFxRate(r.rate), date: r.date.toISOString().slice(0, 10) };
  return out;
}
