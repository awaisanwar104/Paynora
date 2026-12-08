import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { docState } from "@/lib/documents/calc";
import { Money, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/docs/status";
import { VoidForm } from "@/components/docs/void-form";
import { SpendLines } from "@/components/docs/spend-detail";
import { voidBillAction } from "../../actions";

export default async function BillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const b = await db.bill.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { vendor: true, lines: { orderBy: { position: "asc" }, include: { account: { select: { code: true, name: true } } } }, applications: { include: { billPayment: { select: { id: true, date: true, status: true } } } } },
  });
  if (!b) notFound();
  const state = docState(b, new Date());
  const canPost = ctx.can("ledger.post");
  const payments = b.applications.filter((a) => a.billPayment.status === "POSTED");
  return (
    <>
      <Link href="/expenses" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Bills</Link>
      <PageHeader
        title={`Bill from ${b.vendor.displayName}`}
        description={<span className="flex items-center gap-2"><StatusBadge state={state} />{b.billNumber ? ` No. ${b.billNumber}` : ""}</span>}
        actions={canPost && ["OPEN", "PARTIAL", "OVERDUE"].includes(state) && <Link href={`/expenses/pay/new?vendor=${b.vendorId}&bill=${b.id}`} className="pn-btn pn-btn-primary">Pay bill</Link>}
      />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Bill saved and posted to your books.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Bill voided. A reversing entry was posted.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-6">
          <section className="pn-card grid gap-4 p-6 sm:grid-cols-4">
            <Fact label="Bill date">{formatDate(b.date)}</Fact>
            <Fact label="Due">{formatDate(b.dueDate)}</Fact>
            <Fact label="Total"><Money minor={b.total} currency={cur} /></Fact>
            <Fact label="Still owed">{b.status === "VOID" ? "—" : <Money minor={b.total - b.amountPaid} currency={cur} />}</Fact>
          </section>
          <SpendLines lines={b.lines} total={b.total} currency={cur} />
          {b.memo && <p className="pn-card whitespace-pre-line p-5 text-muted">{b.memo}</p>}
        </div>
        <aside className="grid content-start gap-6">
          <section className="pn-card p-5">
            <h2 className="text-[16px]">Payments</h2>
            {payments.length === 0 ? <p className="mt-2 text-[14px] text-muted">None yet.</p> : (
              <ul className="mt-3 grid gap-2 text-[14px]">
                {payments.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <Link className="text-brand-text hover:underline" href={`/expenses/payments/${a.billPayment.id}`}>{formatDate(a.billPayment.date)}</Link>
                    <Money minor={a.amount} currency={cur} />
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/journal/${b.journalEntryId}`} className="mt-4 inline-block text-[13px] text-brand-text underline">View journal entry</Link>
          </section>
          {canPost && b.status === "POSTED" && (
            b.amountPaid > 0n
              ? <p className="pn-card p-5 text-[13px] text-muted">To void this bill, first void the payments applied to it.</p>
              : <VoidForm id={b.id} action={voidBillAction} what="bill" />
          )}
        </aside>
      </div>
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><p className="text-[13px] text-muted">{label}</p><p className="mt-0.5 font-semibold">{children}</p></div>;
}
