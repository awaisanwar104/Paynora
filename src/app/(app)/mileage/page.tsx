import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { formatQuantity } from "@/lib/documents/calc";
import { formatAmount } from "@/lib/money";
import { EmptyState, Money, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { deleteTripAction, logTripAction, mileageSettingsAction } from "./actions";

export const metadata = { title: "Mileage" };

export default async function MileagePage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const c = ctx.company;
  const year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : new Date().getUTCFullYear();
  const [trips, customers] = await Promise.all([
    db.mileageTrip.findMany({ where: { companyId: c.id, date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } }, include: { customer: { select: { displayName: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }),
    db.customer.findMany({ where: { companyId: c.id, isActive: true }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } }),
  ]);
  const unit = c.mileageUnit;
  const biz = trips.filter((t) => t.business);
  const dist = (xs: typeof trips) => xs.reduce((s, t) => s + t.distance, 0n);
  const post = ctx.can("ledger.post");
  return (
    <>
      <PageHeader title="Mileage" description="Log business trips for tax deductions and reimbursements. This is a log only; nothing posts to your books."
        actions={<Link href={`/reports/mileage-log?from=${year}-01-01&to=${year}-12-31`} className="pn-btn pn-btn-secondary">Mileage report</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="pn-card p-5"><p className="text-muted">Business {unit} in {year}</p><p className="text-[22px]">{formatQuantity(dist(biz))}</p></div>
        <div className="pn-card p-5"><p className="text-muted">Personal {unit}</p><p className="text-[22px]">{formatQuantity(dist(trips.filter((t) => !t.business)))}</p></div>
        <div className="pn-card p-5"><p className="text-muted">Deduction at your rates</p><p className="text-[22px]"><Money minor={biz.reduce((s, t) => s + t.amount, 0n)} currency={c.currency} /></p></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div>
          <div className="mb-3 flex gap-2">{[year - 1, year, year + 1].filter((y) => y <= new Date().getUTCFullYear()).map((y) => <Link key={y} href={`/mileage?year=${y}`} className={`pn-btn pn-btn-sm ${y === year ? "pn-btn-primary" : "pn-btn-secondary"}`}>{y}</Link>)}</div>
          {trips.length === 0 ? <EmptyState title={`No trips in ${year}`}>Log each business drive with where and why.</EmptyState> : (
            <div className="pn-card overflow-x-auto">
              <table className="pn-table">
                <thead><tr><th>Date</th><th>Purpose</th><th>Route</th><th className="pn-num">{unit}</th><th className="pn-num">Amount</th>{post && <th />}</tr></thead>
                <tbody>
                  {trips.map((t) => (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap">{formatDate(t.date)}</td>
                      <td>{t.purpose}<div className="text-[12px] text-muted">{[t.driver, t.vehicle, t.customer?.displayName, !t.business && "Personal"].filter(Boolean).join(" · ")}</div></td>
                      <td className="text-muted">{[t.origin, t.destination].filter(Boolean).join(" → ") || "—"}</td>
                      <td className="pn-num">{formatQuantity(t.distance)}</td>
                      <td className="pn-num">{t.business ? <Money minor={t.amount} currency={c.currency} /> : "—"}</td>
                      {post && <td className="text-right"><ActionForm action={deleteTripAction} hidden={{ id: t.id }} button="Delete" confirmText="Delete this trip?" className="pn-btn pn-btn-sm pn-btn-secondary" inline /></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="grid h-fit gap-6">
          {post && (
            <section className="pn-card p-6">
              <h2 className="mb-3 text-[18px]">Log a trip</h2>
              <ActionForm action={logTripAction} button="Log trip" className="pn-btn pn-btn-primary">
                <div><label className="pn-label" htmlFor="t-date">Date</label><input className="pn-input" type="date" id="t-date" name="date" defaultValue={todayISO()} required /></div>
                <div><label className="pn-label" htmlFor="t-purpose">Purpose</label><input className="pn-input" id="t-purpose" name="purpose" required placeholder="Client meeting" /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="pn-label" htmlFor="t-from">From</label><input className="pn-input" id="t-from" name="origin" /></div>
                  <div><label className="pn-label" htmlFor="t-to">To</label><input className="pn-input" id="t-to" name="destination" /></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="pn-label" htmlFor="t-dist">Distance ({unit})</label><input className="pn-input" id="t-dist" name="distance" inputMode="decimal" required /></div>
                  <div><label className="pn-label" htmlFor="t-bus">Type</label><select className="pn-input" id="t-bus" name="business"><option value="1">Business</option><option value="0">Personal</option></select></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="pn-label" htmlFor="t-driver">Driver</label><input className="pn-input" id="t-driver" name="driver" defaultValue={ctx.user.name} /></div>
                  <div><label className="pn-label" htmlFor="t-veh">Vehicle</label><input className="pn-input" id="t-veh" name="vehicle" /></div>
                </div>
                {customers.length > 0 && <div><label className="pn-label" htmlFor="t-cust">Customer</label><select className="pn-input" id="t-cust" name="customerId"><option value="">—</option>{customers.map((x) => <option key={x.id} value={x.id}>{x.displayName}</option>)}</select></div>}
                <div><label className="pn-label" htmlFor="t-rate">Rate per {unit}</label><input className="pn-input" id="t-rate" name="rate" inputMode="decimal" placeholder={c.mileageRate != null ? formatAmount(c.mileageRate, c.currency, { symbol: false }) : "0.70"} /></div>
              </ActionForm>
            </section>
          )}
          <section className="pn-card p-6">
            <h2 className="mb-1 text-[18px]">Rate</h2>
            <p className="mb-3 text-[13px] text-muted">{c.mileageRate != null ? <>Trips use {formatAmount(c.mileageRate, c.currency)} per {unit} unless you type another rate.</> : "Set the standard rate your tax authority allows."}</p>
            {ctx.can("company.manage") && (
              <ActionForm action={mileageSettingsAction} button="Save rate">
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="pn-label" htmlFor="m-rate">Per unit</label><input className="pn-input" id="m-rate" name="rate" inputMode="decimal" defaultValue={c.mileageRate != null ? formatAmount(c.mileageRate, c.currency, { symbol: false }) : ""} /></div>
                  <div><label className="pn-label" htmlFor="m-unit">Unit</label><select className="pn-input" id="m-unit" name="unit" defaultValue={unit}><option value="mi">Miles</option><option value="km">Kilometres</option></select></div>
                </div>
              </ActionForm>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
