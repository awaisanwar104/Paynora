import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { TagAddForm, TagRow } from "../books-forms";

export const metadata = { title: "Classes and locations" };

export default async function TrackingPage() {
  const ctx = await requirePermission("ledger.view");
  const [classes, locations] = await Promise.all([
    db.trackingClass.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
    db.location.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
  ]);
  const edit = ctx.can("accounts.manage");
  const lists = [
    { kind: "class" as const, title: "Classes", blurb: "Departments, product lines or anything you want a profit and loss for.", rows: classes },
    { kind: "location" as const, title: "Locations", blurb: "Branches, shops, regions or sites.", rows: locations },
  ];
  return (
    <>
      <PageHeader title="Classes and locations" description="Tag lines on invoices, bills, expenses and journal entries, then run Profit and loss by class or by location." />
      <div className="grid gap-6 lg:grid-cols-2">
        {lists.map((l) => (
          <section key={l.kind} className="pn-card p-6">
            <h2 className="text-[20px] leading-[30px]">{l.title}</h2>
            <p className="mb-4 text-muted">{l.blurb}</p>
            {edit && <div className="mb-4"><TagAddForm kind={l.kind} /></div>}
            {l.rows.length === 0 ? <p className="text-muted">None yet.</p> : (
              <div className="divide-y divide-line">
                {l.rows.map((r) => edit
                  ? <TagRow key={r.id} kind={l.kind} id={r.id} name={r.name} isActive={r.isActive} />
                  : <p key={r.id} className="py-2">{r.name}{!r.isActive && <span className="text-muted"> (inactive)</span>}</p>)}
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
