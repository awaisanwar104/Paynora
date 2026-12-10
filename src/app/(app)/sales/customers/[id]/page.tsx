import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { docState } from "@/lib/documents/calc";
import { Money, PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/docs/status";
import { ContactForm } from "@/components/docs/contact-form";
import { saveCustomerAction } from "../../actions";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("ledger.view");
  const c = await db.customer.findFirst({
    where: { id, companyId: ctx.company.id },
    include: {
      invoices: { orderBy: { date: "desc" }, take: 100 },
      payments: { orderBy: { date: "desc" }, take: 50 },
    },
  });
  if (!c) notFound();
  const cur = c.currency ?? ctx.company.currency;
  const today = new Date();
  const open = c.invoices.filter((i) => i.status === "POSTED").reduce((s, i) => s + i.total - i.amountPaid, 0n);
  const overdue = c.invoices.filter((i) => docState(i, today) === "OVERDUE").reduce((s, i) => s + i.total - i.amountPaid, 0n);
  return (
    <>
      <Link href="/sales/customers" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Customers</Link>
      <PageHeader
        title={c.displayName}
        description={[c.companyName, c.email, c.phone].filter(Boolean).join(" · ") || undefined}
        actions={ctx.can("ledger.post") && (
          <>
            {open > 0n && <Link href={`/sales/payments/new?customer=${c.id}`} className="pn-btn pn-btn-secondary">Receive payment</Link>}
            <Link href={`/sales/customers/${c.id}/statement`} className="pn-btn pn-btn-secondary">Statement</Link>
            <Link href={`/sales/estimates/new?customer=${c.id}`} className="pn-btn pn-btn-secondary">New estimate</Link>
            <Link href={`/sales/invoices/new?customer=${c.id}`} className="pn-btn pn-btn-primary">New invoice</Link>
          </>
        )}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="pn-card p-5"><p className="text-[13px] font-medium text-muted">Open balance</p><p className="mt-1 text-[26px] font-semibold"><Money minor={open} currency={cur} /></p></div>
        <div className="pn-card p-5"><p className="text-[13px] font-medium text-muted">Overdue</p><p className={`mt-1 text-[26px] font-semibold ${overdue > 0n ? "text-danger" : ""}`}><Money minor={overdue} currency={cur} /></p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="grid content-start gap-6">
          <section className="pn-card overflow-hidden">
            <h2 className="px-5 pt-4 text-[16px]">Invoices</h2>
            {c.invoices.length === 0 ? <p className="px-5 pb-5 pt-2 text-muted">No invoices yet.</p> : (
              <table className="pn-table mt-3">
                <thead><tr><th>Number</th><th>Date</th><th>Due</th><th>Status</th><th className="pn-num">Total</th><th className="pn-num">Balance</th></tr></thead>
                <tbody>
                  {c.invoices.map((i) => (
                    <tr key={i.id}>
                      <td><Link className="font-medium text-brand-text hover:underline" href={`/sales/invoices/${i.id}`}>{i.number}</Link></td>
                      <td className="text-muted">{formatDate(i.date)}</td>
                      <td className="text-muted">{formatDate(i.dueDate)}</td>
                      <td><StatusBadge state={docState(i, today)} /></td>
                      <td className="pn-num"><Money minor={i.total} currency={cur} /></td>
                      <td className="pn-num">{i.status === "VOID" ? "" : <Money minor={i.total - i.amountPaid} currency={cur} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          {c.payments.length > 0 && (
            <section className="pn-card overflow-hidden">
              <h2 className="px-5 pt-4 text-[16px]">Payments</h2>
              <table className="pn-table mt-3">
                <thead><tr><th>Date</th><th>Method</th><th>Status</th><th className="pn-num">Amount</th></tr></thead>
                <tbody>
                  {c.payments.map((p) => (
                    <tr key={p.id} className={p.status === "VOID" ? "opacity-60" : ""}>
                      <td><Link className="font-medium text-brand-text hover:underline" href={`/sales/payments/${p.id}`}>{formatDate(p.date)}</Link></td>
                      <td className="text-muted">{p.method}</td>
                      <td>{p.status === "VOID" ? <span className="pn-badge pn-badge-neutral">Void</span> : <span className="pn-badge pn-badge-success">Received</span>}</td>
                      <td className="pn-num"><Money minor={p.amount} currency={cur} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
        {ctx.can("ledger.post") && (
          <section className="pn-card content-start p-6">
            <h2 className="mb-4 text-[16px]">Details</h2>
            <ContactForm
              action={saveCustomerAction}
              kind="customer"
              defaultTerms={ctx.company.defaultTerms}
              submitLabel="Save changes"
              home={ctx.company.currency}
              currencyLocked={c.invoices.length > 0 || c.payments.length > 0}
              contact={{ id: c.id, displayName: c.displayName, companyName: c.companyName, email: c.email, phone: c.phone, address: c.billingAddress, terms: c.terms, notes: c.notes, currency: c.currency, isActive: c.isActive }}
            />
          </section>
        )}
      </div>
    </>
  );
}
