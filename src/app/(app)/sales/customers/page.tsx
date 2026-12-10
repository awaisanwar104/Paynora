import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { EmptyState, Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; inactive?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const q = sp.q?.trim();
  const customers = await db.customer.findMany({
    where: {
      companyId: ctx.company.id,
      ...(sp.inactive ? {} : { isActive: true }),
      ...(q ? { OR: [{ displayName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { companyName: { contains: q, mode: "insensitive" } }] } : {}),
    },
    include: { invoices: { where: { status: "POSTED" }, select: { homeTotal: true, homePaid: true } } },
    orderBy: { displayName: "asc" },
  });
  return (
    <>
      <PageHeader
        title="Customers"
        description="The people and businesses you sell to."
        actions={ctx.can("ledger.post") && <Link href="/sales/customers/new" className="pn-btn pn-btn-primary">New customer</Link>}
      />
      <form className="mb-4 flex flex-wrap items-center gap-3">
        <input name="q" defaultValue={q} placeholder="Search name, company or email" className="pn-input max-w-[320px]" aria-label="Search customers" />
        <label className="flex items-center gap-2 text-muted"><input type="checkbox" name="inactive" value="1" defaultChecked={!!sp.inactive} /> Show inactive</label>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>
      {customers.length === 0 ? (
        <EmptyState title={q ? "No customers match" : "No customers yet"}>
          {!q && <>Add a customer, then send them an invoice.{ctx.can("ledger.post") && <div className="mt-4"><Link href="/sales/customers/new" className="pn-btn pn-btn-primary">New customer</Link></div>}</>}
        </EmptyState>
      ) : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th className="pn-num">Open balance</th></tr></thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} className={c.isActive ? "" : "opacity-60"}>
                  <td>
                    <Link href={`/sales/customers/${c.id}`} className="font-medium hover:text-brand-text">{c.displayName}</Link>
                    {c.companyName && <span className="ml-2 text-muted">{c.companyName}</span>}
                  </td>
                  <td className="text-muted">{c.email}</td>
                  <td className="text-muted">{c.phone}</td>
                  <td className="pn-num"><Money minor={c.invoices.reduce((s, i) => s + i.homeTotal - i.homePaid, 0n)} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
