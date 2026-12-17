import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { ReverseForm } from "./reverse-form";
import { Attachments } from "@/components/attachments/attachments";

export default async function EntryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ posted?: string; reversed?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const cur = ctx.company.currency;
  const e = await db.journalEntry.findFirst({
    where: { id, companyId: ctx.company.id },
    include: {
      lines: { include: { account: true }, orderBy: { position: "asc" } },
      reversalOf: { select: { id: true, number: true } },
      reversedBy: { select: { id: true, number: true } },
    },
  });
  if (!e) notFound();
  const creator = await db.user.findUnique({ where: { id: e.createdById }, select: { name: true } });
  const total = e.lines.reduce((s, l) => s + l.debit, 0n);
  const history = await db.auditLog.findMany({
    where: { companyId: ctx.company.id, entityType: "JournalEntry", entityId: e.id },
    orderBy: { createdAt: "asc" },
  });
  const lockDate = ctx.company.lockDate;
  const defaultReverseDate = lockDate && e.date <= lockDate ? todayISO() : e.date.toISOString().slice(0, 10);

  return (
    <>
      <Link href="/journal" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Journal entries</Link>
      {sp.posted && <div role="status" className="pn-alert pn-alert-success mb-4">Entry #{e.number} posted. Your books are balanced.</div>}
      {sp.reversed && <div role="status" className="pn-alert pn-alert-success mb-4">Reversal posted as entry #{e.number}. The original stays in your history.</div>}
      <PageHeader
        title={`Journal entry #${e.number}`}
        description={`${formatDate(e.date)} · Posted by ${creator?.name ?? "Unknown"} on ${formatDate(e.createdAt)}`}
        actions={
          e.status === "REVERSED" ? <span className="pn-badge pn-badge-neutral">Reversed</span>
            : e.reversalOfId ? <span className="pn-badge pn-badge-warning">Reversal</span>
            : <span className="pn-badge pn-badge-success">Posted</span>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-6">
          {(e.memo || e.reference || e.reversalOf || e.reversedBy) && (
            <section className="pn-card grid gap-2 p-6">
              {e.memo && <p><span className="text-muted">Memo:</span> {e.memo}</p>}
              {e.reference && <p><span className="text-muted">Reference:</span> {e.reference}</p>}
              {e.reversalOf && <p>Reverses <Link className="text-brand-text font-medium hover:underline" href={`/journal/${e.reversalOf.id}`}>entry #{e.reversalOf.number}</Link></p>}
              {e.reversedBy && <p>Reversed by <Link className="text-brand-text font-medium hover:underline" href={`/journal/${e.reversedBy.id}`}>entry #{e.reversedBy.number}</Link></p>}
            </section>
          )}
          <section className="pn-card overflow-hidden">
            <table className="pn-table">
              <thead>
                <tr><th>Account</th><th>Description</th><th className="pn-num">Debit</th><th className="pn-num">Credit</th></tr>
              </thead>
              <tbody>
                {e.lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Link href={`/accounts/${l.accountId}`} className="font-medium hover:text-brand-text">
                        <span className="font-mono text-[13px] text-muted">{l.account.code}</span> {l.account.name}
                      </Link>
                    </td>
                    <td className="text-muted">{l.description || ""}</td>
                    <td className="pn-num">{l.debit ? formatAmount(l.debit, cur) : ""}</td>
                    <td className="pn-num">{l.credit ? formatAmount(l.credit, cur) : ""}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td>Total</td><td /><td className="pn-num">{formatAmount(total, cur)}</td><td className="pn-num">{formatAmount(total, cur)}</td></tr>
              </tfoot>
            </table>
          </section>
        </div>
        <aside className="grid content-start gap-6">
          {ctx.can("ledger.post") && e.status === "POSTED" && !e.reversalOfId && (
            <ReverseForm id={e.id} defaultDate={defaultReverseDate} />
          )}
          <section className="pn-card p-6">
            <h2 className="mb-3 text-[16px] leading-[24px]">History</h2>
            <ol className="grid gap-3">
              {history.map((h) => (
                <li key={h.id} className="text-[13px]">
                  <div className="font-medium">{h.summary}</div>
                  <div className="text-muted">{h.userName} · {h.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</div>
                </li>
              ))}
            </ol>
          </section>
          <Attachments companyId={ctx.company.id} kind="journal" id={id} canEdit={ctx.can("ledger.post")} />
        </aside>
      </div>
    </>
  );
}
