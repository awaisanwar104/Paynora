import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { describeSchedule } from "@/lib/recurring/service";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/docs/action-form";
import { deleteRecurringAction, runDueAction, setRecurringActiveAction } from "./actions";

export const metadata = { title: "Recurring" };

const KIND = { INVOICE: "Invoice", BILL: "Bill", JOURNAL: "Journal entry" } as const;

export default async function RecurringPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const rows = await db.recurringTemplate.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ isActive: "desc" }, { nextDate: "asc" }] });
  const post = ctx.can("ledger.post");
  return (
    <>
      <PageHeader title="Recurring" description="Invoices, bills and journal entries that PAYNORA creates for you on a schedule. Due templates run every hour."
        actions={post && (
          <div className="flex flex-wrap gap-2">
            <Link href="/recurring/new/invoice" className="pn-btn pn-btn-primary">Recurring invoice</Link>
            <Link href="/recurring/new/bill" className="pn-btn pn-btn-secondary">Recurring bill</Link>
            <Link href="/recurring/new/journal" className="pn-btn pn-btn-secondary">Recurring journal</Link>
          </div>
        )} />
      {sp.created && <p role="status" className="mb-4 text-[13px] text-success">Template saved. It will run on its next date.</p>}
      {post && rows.length > 0 && (
        <div className="mb-4"><ActionForm action={runDueAction} button="Run due templates now" inline /></div>
      )}
      {rows.length === 0 ? <EmptyState title="No recurring templates">Set up rent, retainers or monthly accruals once and let them post themselves.</EmptyState> : (
        <div className="pn-card overflow-x-auto">
          <table className="pn-table">
            <thead><tr><th>Name</th><th>Type</th><th>Schedule</th><th>Next</th><th>Ends</th><th className="pn-num">Created</th><th>Status</th>{post && <th />}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.name}{r.lastError && <div className="text-[12px] text-danger">{r.lastError}</div>}</td>
                  <td>{KIND[r.kind]}</td>
                  <td className="text-muted">{describeSchedule(r)}</td>
                  <td>{r.isActive ? formatDate(r.nextDate) : "—"}</td>
                  <td className="text-muted">{r.endDate ? formatDate(r.endDate) : r.remaining != null ? `${r.remaining} left` : "Never"}</td>
                  <td className="pn-num">{r.runCount}</td>
                  <td>{r.isActive ? <span className="text-success">Active</span> : <span className="text-warning">Paused</span>}</td>
                  {post && (
                    <td className="whitespace-nowrap">
                      <div className="flex gap-2">
                        <ActionForm action={setRecurringActiveAction} hidden={{ id: r.id, active: r.isActive ? "0" : "1" }} button={r.isActive ? "Pause" : "Resume"} className="pn-btn pn-btn-sm pn-btn-secondary" inline />
                        <ActionForm action={deleteRecurringAction} hidden={{ id: r.id }} button="Delete" confirmText={`Delete "${r.name}"? Documents it already created stay.`} className="pn-btn pn-btn-sm pn-btn-secondary" inline />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
