import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { PostedBadge } from "@/components/docs/status";
import { VoidForm } from "@/components/docs/void-form";
import { SpendLines } from "@/components/docs/spend-detail";
import { voidExpenseAction } from "../../actions";
import { Attachments } from "@/components/attachments/attachments";

export default async function ExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; voided?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const x = await db.expense.findFirst({
    where: { id, companyId: ctx.company.id },
    include: { vendor: true, paymentAccount: true, lines: { orderBy: { position: "asc" }, include: { account: { select: { code: true, name: true } }, item: { select: { name: true } } } }, receipts: { select: { id: true, fileName: true } } },
  });
  if (!x) notFound();
  return (
    <>
      <Link href="/expenses/spend" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Expenses</Link>
      <PageHeader title={x.vendor ? `Expense · ${x.vendor.displayName}` : "Expense"} description={<span className="flex items-center gap-2"><PostedBadge status={x.status} /> {formatDate(x.date)} · paid from {x.paymentAccount.name}{x.reference ? ` · Ref ${x.reference}` : ""}</span>} />
      {sp.created && <p className="pn-alert pn-alert-success mb-6" role="status">Expense saved and posted to your books.</p>}
      {sp.voided && <p className="pn-alert pn-alert-success mb-6" role="status">Expense voided. A reversing entry was posted.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-6">
          <SpendLines lines={x.lines} total={x.total} currency={cur} />
          {x.memo && <p className="pn-card whitespace-pre-line p-5 text-muted">{x.memo}</p>}
          {x.receipts.length > 0 && (
            <p className="text-[14px]">Receipt{x.receipts.length > 1 ? "s" : ""}: {x.receipts.map((r, i) => <span key={r.id}>{i > 0 && ", "}<a className="text-brand-text underline" href={`/api/receipts/${r.id}`} target="_blank" rel="noreferrer">{r.fileName}</a></span>)}</p>
          )}
          <Link href={`/journal/${x.journalEntryId}`} className="text-[13px] text-brand-text underline">View journal entry</Link>
        </div>
        <aside className="grid content-start gap-6">
          {ctx.can("ledger.post") && x.status === "POSTED" && <VoidForm id={x.id} action={voidExpenseAction} what="expense" />}
          <Attachments companyId={ctx.company.id} kind="expense" id={id} canEdit={ctx.can("ledger.post")} />
        </aside>
      </div>
    </>
  );
}
