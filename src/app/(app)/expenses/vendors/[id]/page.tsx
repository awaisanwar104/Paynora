import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { docState } from "@/lib/documents/calc";
import { Money, PageHeader } from "@/components/page-header";
import { PostedBadge, StatusBadge } from "@/components/docs/status";
import { ContactForm } from "@/components/docs/contact-form";
import { saveVendorAction } from "../../actions";

export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const v = await db.vendor.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { bills: { orderBy: { date: "desc" }, take: 100 }, expenses: { orderBy: { date: "desc" }, take: 50 } },
  });
  if (!v) notFound();
  const cur = v.currency ?? ctx.company.currency;
  const today = new Date();
  const owed = v.bills.filter((b) => b.status === "POSTED").reduce((s, b) => s + b.total - b.amountPaid, 0n);
  const canPost = ctx.can("ledger.post");
  return (
    <>
      <Link href="/expenses/vendors" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Vendors</Link>
      <PageHeader
        title={v.displayName}
        description={[v.companyName, v.email, v.phone].filter(Boolean).join(" · ") || undefined}
        actions={canPost && (
          <>
            {owed > 0n && <Link href={`/expenses/pay/new?vendor=${v.id}`} className="pn-btn pn-btn-secondary">Pay bills</Link>}
            <Link href={`/expenses/spend/new?vendor=${v.id}`} className="pn-btn pn-btn-secondary">New expense</Link>
            <Link href={`/expenses/bills/new?vendor=${v.id}`} className="pn-btn pn-btn-primary">New bill</Link>
          </>
        )}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="pn-card p-5"><p className="text-[13px] font-medium text-muted">You owe</p><p className="mt-1 text-[26px] font-semibold"><Money minor={owed} currency={cur} /></p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="grid content-start gap-6">
          <section className="pn-card overflow-hidden">
            <h2 className="px-5 pt-4 text-[16px]">Bills</h2>
            {v.bills.length === 0 ? <p className="px-5 pb-5 pt-2 text-muted">No bills yet.</p> : (
              <table className="pn-table mt-3">
                <thead><tr><th>Bill no.</th><th>Date</th><th>Due</th><th>Status</th><th className="pn-num">Total</th><th className="pn-num">Open</th></tr></thead>
                <tbody>
                  {v.bills.map((b) => (
                    <tr key={b.id}>
                      <td><Link className="font-medium text-brand-text hover:underline" href={`/expenses/bills/${b.id}`}>{b.billNumber || "View"}</Link></td>
                      <td className="text-muted">{formatDate(b.date)}</td>
                      <td className="text-muted">{formatDate(b.dueDate)}</td>
                      <td><StatusBadge state={docState(b, today)} /></td>
                      <td className="pn-num"><Money minor={b.total} currency={cur} /></td>
                      <td className="pn-num">{b.status === "VOID" ? "" : <Money minor={b.total - b.amountPaid} currency={cur} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          {v.expenses.length > 0 && (
            <section className="pn-card overflow-hidden">
              <h2 className="px-5 pt-4 text-[16px]">Expenses</h2>
              <table className="pn-table mt-3">
                <thead><tr><th>Date</th><th>Status</th><th className="pn-num">Amount</th></tr></thead>
                <tbody>
                  {v.expenses.map((x) => (
                    <tr key={x.id}>
                      <td><Link className="font-medium text-brand-text hover:underline" href={`/expenses/spend/${x.id}`}>{formatDate(x.date)}</Link></td>
                      <td><PostedBadge status={x.status} /></td>
                      <td className="pn-num"><Money minor={x.total} currency={cur} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
        {canPost && (
          <section className="pn-card content-start p-6">
            <h2 className="mb-4 text-[16px]">Details</h2>
            <ContactForm action={saveVendorAction} kind="vendor" defaultTerms={ctx.company.defaultTerms} submitLabel="Save changes" home={ctx.company.currency} currencyLocked={v.bills.length > 0}
              contact={{ id: v.id, displayName: v.displayName, companyName: v.companyName, email: v.email, phone: v.phone, address: v.address, terms: v.terms, notes: v.notes, currency: v.currency, isActive: v.isActive }} />
          </section>
        )}
      </div>
    </>
  );
}
