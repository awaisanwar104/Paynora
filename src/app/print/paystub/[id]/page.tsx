import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { formatQuantity, formatRate } from "@/lib/documents/calc";
import { employeeName, KIND_LABEL, type StubItem } from "@/lib/payroll/calc";
import { PrintButton } from "../../invoice/[id]/print-button";

export const metadata = { title: "Pay stub" };

export default async function PayStubPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("payroll.manage");
  const cur = ctx.company.currency;
  const stub = await db.payStub.findFirst({ where: { id, payRun: { companyId: ctx.company.id } }, include: { employee: true, payRun: true } });
  if (!stub) notFound();
  const yearStart = new Date(Date.UTC(stub.payRun.payDate.getUTCFullYear(), 0, 1));
  const ytd = await db.payStub.aggregate({
    where: { employeeId: stub.employeeId, payRun: { companyId: ctx.company.id, status: "POSTED", payDate: { gte: yearStart, lte: stub.payRun.payDate } } },
    _sum: { gross: true, employeeTaxes: true, deductions: true, net: true },
  });
  const m = (v: bigint | null | undefined) => formatAmount(v ?? 0n, cur, { symbol: true });
  const items = (stub.items as unknown as (Omit<StubItem, "amount" | "base"> & { amount: string })[]).filter((i) => i.kind !== "EMPLOYER_TAX");
  const e = stub.employee;
  return (
    <div className="min-h-screen bg-sunken py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[760px] justify-end print:hidden"><PrintButton /></div>
      <article className="mx-auto max-w-[760px] bg-white p-10 text-[#111827] shadow-sm print:shadow-none">
        <header className="mb-8 flex justify-between gap-6">
          <div>
            <h1 className="text-[24px] font-bold">{ctx.company.legalName || ctx.company.name}</h1>
            <p className="text-[#5B6271]">Pay stub · Pay run {stub.payRun.number}{stub.payRun.status === "VOID" && " · VOID"}</p>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 text-right text-[13px]">
            <dt className="text-[#5B6271]">Pay date</dt><dd>{formatDate(stub.payRun.payDate)}</dd>
            <dt className="text-[#5B6271]">Period</dt><dd>{formatDate(stub.payRun.periodStart)} – {formatDate(stub.payRun.periodEnd)}</dd>
          </dl>
        </header>
        <section className="mb-8">
          <p className="font-semibold">{employeeName(e)}</p>
          {e.jobTitle && <p className="text-[#5B6271]">{e.jobTitle}</p>}
          {e.address && <p className="whitespace-pre-line text-[#5B6271]">{e.address}</p>}
        </section>
        <table className="mb-8 w-full text-[14px]">
          <thead><tr className="border-b border-[#E5E7EB] text-left text-[12px] text-[#5B6271]"><th className="py-2">Earnings and deductions</th><th className="py-2 text-right">This pay</th><th className="py-2 text-right">Year to date</th></tr></thead>
          <tbody>
            <tr className="border-b border-[#E5E7EB]">
              <td className="py-2">{stub.payType === "HOURLY" ? `Hourly pay: ${formatQuantity(stub.hours ?? 0n)} h × ${m(stub.rate)}` : "Salary"}</td>
              <td className="py-2 text-right tabular-nums">{m(stub.gross)}</td><td className="py-2 text-right tabular-nums">{m(ytd._sum.gross)}</td>
            </tr>
            {items.map((i) => (
              <tr key={i.name} className="border-b border-[#E5E7EB]">
                <td className="py-2">{i.name} <span className="text-[#5B6271]">({formatRate(i.rateBps)}, {KIND_LABEL[i.kind].split(" (")[0].toLowerCase()})</span></td>
                <td className="py-2 text-right tabular-nums">−{m(BigInt(i.amount))}</td><td />
              </tr>
            ))}
            <tr className="border-b border-[#E5E7EB] text-[#5B6271]"><td className="py-2">Total taxes and deductions</td><td className="py-2 text-right tabular-nums">−{m(stub.employeeTaxes + stub.deductions)}</td><td className="py-2 text-right tabular-nums">−{m((ytd._sum.employeeTaxes ?? 0n) + (ytd._sum.deductions ?? 0n))}</td></tr>
            <tr className="text-[16px] font-bold"><td className="py-3">Net pay</td><td className="py-3 text-right tabular-nums">{m(stub.net)}</td><td className="py-3 text-right tabular-nums">{m(ytd._sum.net)}</td></tr>
          </tbody>
        </table>
        <p className="text-[12px] text-[#5B6271]">Employer contributions paid on your behalf this pay: {m(stub.employerTaxes)}.</p>
      </article>
    </div>
  );
}
