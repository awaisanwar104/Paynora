import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { moneyAccounts } from "@/lib/documents/queries";
import { PAY_FROM_DETAIL_TYPES, payrollOwed } from "@/lib/payroll/service";
import { Money, PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";
import { ConfirmForm } from "@/components/confirm-form";
import { LiabilityForm } from "../forms";
import { voidLiabilityAction } from "../actions";

export const metadata = { title: "Payroll liabilities" };

export default async function LiabilitiesPage({ searchParams }: { searchParams: Promise<{ paid?: string; voided?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("payroll.manage");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  if (!(await db.payrollSettings.findUnique({ where: { companyId } }))) redirect("/payroll");
  const [owed, payFrom, payments] = await Promise.all([
    payrollOwed(companyId),
    moneyAccounts(companyId, PAY_FROM_DETAIL_TYPES),
    db.payrollLiabilityPayment.findMany({ where: { companyId }, include: { payFromAccount: true }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 100 }),
  ]);
  return (
    <>
      <PageHeader title="Payroll liabilities" description="Taxes and deductions you've withheld, plus employer taxes, until you pay them to the tax office or provider." />
      {sp.paid && <p className="pn-alert pn-alert-success mb-6" role="status">Payment recorded and posted to your books.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Payment voided.</p>}
      <div className="pn-card mb-6 p-5"><p className="text-muted">You owe now</p><p className="mt-1 text-[28px] font-semibold"><Money minor={owed} currency={cur} /></p></div>
      <h2 className="mb-3 text-[18px]">Record a payment</h2>
      <div className="mb-8"><LiabilityForm payFrom={payFrom} owed={owed > 0n ? formatAmount(owed, cur) : ""} today={todayISO()} /></div>
      {payments.length > 0 && (
        <>
          <h2 className="mb-3 text-[18px]">Payments</h2>
          <div className="pn-card mb-6 overflow-x-auto">
            <table className="pn-table min-w-[640px]">
              <thead><tr><th>Date</th><th>Paid to</th><th>From</th><th className="pn-num">Amount</th><th>Status</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className={p.status === "VOID" ? "opacity-60" : ""}>
                    <td>{formatDate(p.date)}</td><td>{p.payee ?? "–"}{p.memo && <span className="ml-2 text-muted">{p.memo}</span>}</td><td className="text-muted">{p.payFromAccount.name}</td>
                    <td className="pn-num"><Money minor={p.amount} currency={cur} /></td><td><PostedBadge status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {payments[0].status === "POSTED" && (
            <div className="max-w-[560px]">
              <ConfirmForm id={payments[0].id} action={voidLiabilityAction} title="Void the latest payment" text={`Reverses the ${formatAmount(payments[0].amount, cur, { symbol: true })} payment from ${formatDate(payments[0].date)}.`} button="Void payment" confirmText="Void this payment? A reversing entry is posted." />
            </div>
          )}
        </>
      )}
    </>
  );
}
