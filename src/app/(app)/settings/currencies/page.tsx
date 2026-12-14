import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { formatFxRate } from "@/lib/fx";
import { CURRENCIES } from "@/lib/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { RateForm } from "../books-forms";
import { deleteRateAction } from "../books-actions";

export const metadata = { title: "Currencies" };

export default async function CurrenciesPage() {
  const ctx = await requirePermission("ledger.view");
  const home = ctx.company.currency;
  const [rates, used] = await Promise.all([
    db.exchangeRate.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ currency: "asc" }, { date: "desc" }], take: 500 }),
    Promise.all([
      db.customer.findMany({ where: { companyId: ctx.company.id, currency: { not: null } }, select: { currency: true }, distinct: ["currency"] }),
      db.vendor.findMany({ where: { companyId: ctx.company.id, currency: { not: null } }, select: { currency: true }, distinct: ["currency"] }),
    ]).then(([a, b]) => [...new Set([...a, ...b].map((x) => x.currency!))].sort()),
  ]);
  const edit = ctx.can("accounts.manage");
  const missing = used.filter((c) => !rates.some((r) => r.currency === c));
  return (
    <>
      <PageHeader title="Currencies" description={`Your books are kept in ${home}. Set a customer or vendor's currency on their page, then keep rates here. Each document uses the latest rate on or before its date, and you can change it on the document.`} />
      {missing.length > 0 && <p className="mb-4 rounded-lg bg-warning-soft p-3 text-[14px]">No rate yet for {missing.join(", ")}. Documents in {missing.length === 1 ? "it" : "them"} will ask you to type one.</p>}
      {edit && <section className="pn-card mb-6 p-6"><h2 className="mb-3 text-[18px]">Add a rate</h2><RateForm home={home} currencies={[...new Set([...used, ...CURRENCIES])]} today={todayISO()} /></section>}
      {rates.length === 0 ? <EmptyState title="No exchange rates yet">Add one rate per currency; add a new one whenever it moves enough to matter.</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Currency</th><th>From</th><th className="pn-num">1 unit in {home}</th>{edit && <th />}</tr></thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.currency}</td>
                  <td>{formatDate(r.date)}</td>
                  <td className="pn-num">{formatFxRate(r.rate)}</td>
                  {edit && <td className="text-right"><ActionForm action={deleteRateAction} hidden={{ id: r.id }} button="Remove" confirmText="Remove this rate? Documents already saved keep their rate." className="pn-btn pn-btn-sm pn-btn-secondary" inline /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
