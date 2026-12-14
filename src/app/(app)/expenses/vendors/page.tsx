import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { EmptyState, Money, PageHeader } from "@/components/page-header";

export const metadata = { title: "Vendors" };

export default async function VendorsPage({ searchParams }: { searchParams: Promise<{ q?: string; inactive?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const q = sp.q?.trim();
  const vendors = await db.vendor.findMany({
    where: {
      companyId: ctx.company.id,
      ...(sp.inactive ? {} : { isActive: true }),
      ...(q ? { OR: [{ displayName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { companyName: { contains: q, mode: "insensitive" } }] } : {}),
    },
    include: { bills: { where: { status: "POSTED" }, select: { homeTotal: true, homePaid: true } } },
    orderBy: { displayName: "asc" },
  });
  return (
    <>
      <PageHeader title="Vendors" description="The people and businesses you buy from."
        actions={ctx.can("ledger.post") && <Link href="/expenses/vendors/new" className="pn-btn pn-btn-primary">New vendor</Link>} />
      <form className="mb-4 flex flex-wrap items-center gap-3">
        <input name="q" defaultValue={q} placeholder="Search name, company or email" className="pn-input max-w-[320px]" aria-label="Search vendors" />
        <label className="flex items-center gap-2 text-muted"><input type="checkbox" name="inactive" value="1" defaultChecked={!!sp.inactive} /> Show inactive</label>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>
      {vendors.length === 0 ? <EmptyState title={q ? "No vendors match" : "No vendors yet"}>{!q && "Add the suppliers, landlords and services you pay."}</EmptyState> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th className="pn-num">You owe</th></tr></thead>
            <tbody>
              {vendors.map((v) => (
                <tr key={v.id} className={v.isActive ? "" : "opacity-60"}>
                  <td><Link href={`/expenses/vendors/${v.id}`} className="font-medium hover:text-brand-text">{v.displayName}</Link>{v.companyName && <span className="ml-2 text-muted">{v.companyName}</span>}</td>
                  <td className="text-muted">{v.email}</td>
                  <td className="text-muted">{v.phone}</td>
                  <td className="pn-num"><Money minor={v.bills.reduce((s, b) => s + b.homeTotal - b.homePaid, 0n)} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
