import Link from "next/link";
import { requireCompany } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { CompanyForm, LockDateForm } from "./forms";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await requireCompany();
  const c = ctx.company;
  return (
    <>
      <PageHeader title="Settings" description="Company details, closing the books, and your team." actions={<><Link href="/settings/team" className="pn-btn pn-btn-secondary">Team and roles</Link>{ctx.can("api.manage") && <><Link href="/settings/api" className="pn-btn pn-btn-secondary">API keys</Link><Link href="/settings/webhooks" className="pn-btn pn-btn-secondary">Webhooks</Link></>}</>} />
      <nav aria-label="More settings" className="mb-6 flex max-w-[760px] flex-wrap gap-2">
        {[["/settings/security", "Two-step login"], ["/settings/email", "Email"], ["/settings/tracking", "Classes and locations"], ["/settings/currencies", "Currencies"], ["/settings/budgets", "Budgets"], ["/settings/import", "Import lists"], ["/recurring", "Recurring"], ["/sales/late-fees", "Late fees"]].map(([h, l]) => <Link key={h} href={h} className="pn-btn pn-btn-sm pn-btn-secondary">{l}</Link>)}
      </nav>
      <div className="grid max-w-[760px] gap-6">
        <section className="pn-card p-6">
          <h2 className="mb-1 text-[20px] leading-[30px]">Company</h2>
          {!ctx.can("company.manage") && <p className="mb-4 text-muted">Only owners and admins can change these.</p>}
          <div className="mt-4"><CompanyForm company={c} disabled={!ctx.can("company.manage")} /></div>
        </section>
        <section className="pn-card p-6">
          <h2 className="mb-1 text-[20px] leading-[30px]">Close the books</h2>
          <p className="mb-4 text-muted">
            Set a lock date to stop anyone posting or reversing entries on or before it, for example after you file taxes.
            {c.lockDate ? <> The books are closed through <strong>{c.lockDate.toISOString().slice(0, 10)}</strong>.</> : " The books are open."}
          </p>
          {ctx.can("books.close") ? <LockDateForm lockDate={c.lockDate ? c.lockDate.toISOString().slice(0, 10) : null} /> : <p className="text-muted">Ask an owner, admin or accountant to change the lock date.</p>}
        </section>
      </div>
    </>
  );
}
