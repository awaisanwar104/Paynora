import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, isoDate, todayISO } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { BANK_DETAIL_TYPES } from "@/lib/banking/service";
import { categoryOptions } from "@/lib/banking/options";
import { spendAccounts } from "@/lib/documents/queries";
import { EmptyState, PageHeader } from "@/components/page-header";
import { AttachForm, DeleteReceipt, ToExpenseForm, UploadForm } from "./receipt-forms";

export const metadata = { title: "Receipts" };

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("ledger.view");
  const companyId = ctx.company.id;
  const cur = ctx.company.currency;
  const canPost = ctx.can("ledger.post");
  const inbox = sp.show !== "done";
  const receipts = await db.receipt.findMany({
    where: { companyId, ...(inbox ? { expenseId: null, bankTransactionId: null } : { OR: [{ expenseId: { not: null } }, { bankTransactionId: { not: null } }] }) },
    select: { id: true, fileName: true, mimeType: true, size: true, vendorName: true, date: true, amount: true, note: true, createdAt: true, expenseId: true, bankTransactionId: true, expense: { select: { id: true, total: true } }, bankTransaction: { select: { description: true, date: true, amount: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const [vendors, spend, payFrom, lines, counts] = await Promise.all([
    db.vendor.findMany({ where: { companyId, isActive: true }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } }),
    spendAccounts(companyId),
    db.account.findMany({ where: { companyId, isActive: true, detailType: { in: BANK_DETAIL_TYPES } }, orderBy: { code: "asc" }, select: { id: true, name: true } }),
    db.bankTransaction.findMany({ where: { companyId, amount: { lt: 0 }, status: { not: "EXCLUDED" } }, orderBy: { date: "desc" }, take: 200, select: { id: true, date: true, description: true, amount: true } }),
    db.receipt.count({ where: { companyId, expenseId: null, bankTransactionId: null } }),
  ]);
  const categories = (await categoryOptions(companyId)).filter((o) => spend.some((s) => s.id === o.id));
  const lineLabel = (l: { date: Date; description: string; amount: bigint }) => `${formatDate(l.date)} · ${l.description.slice(0, 40)} · ${formatAmount(l.amount, cur)}`;
  return (
    <>
      <PageHeader title="Receipts" description="Snap or upload receipts, then turn each into an expense or attach it to a bank line." />
      {canPost && <div className="mb-6"><UploadForm today={todayISO()} /></div>}
      <div className="mb-4 flex gap-2">
        <Link href="/banking/receipts" className={`pn-btn pn-btn-sm ${inbox ? "pn-btn-primary" : "pn-btn-secondary"}`}>To do <span className="ml-1 opacity-70">{counts}</span></Link>
        <Link href="/banking/receipts?show=done" className={`pn-btn pn-btn-sm ${!inbox ? "pn-btn-primary" : "pn-btn-secondary"}`}>Done</Link>
      </div>
      {receipts.length === 0 ? (
        <EmptyState title={inbox ? "No receipts waiting" : "None yet"}>{inbox && "Upload a receipt above. On a phone, the file picker can open the camera."}</EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {receipts.map((r) => {
            // Bank lines with the same amount come first.
            const sorted = r.amount ? [...lines].sort((a, b) => Number(-a.amount === r.amount ? 0 : 1) - Number(-b.amount === r.amount ? 0 : 1)) : lines;
            return (
              <article key={r.id} className="pn-card grid gap-4 p-5 sm:grid-cols-[140px_1fr]">
                <a href={`/api/receipts/${r.id}`} target="_blank" rel="noreferrer" className="block h-[160px] overflow-hidden rounded-md border border-line bg-sunken">
                  {r.mimeType.startsWith("image/") && r.mimeType !== "image/heic"
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={`/api/receipts/${r.id}`} alt={`Receipt ${r.fileName}`} className="h-full w-full object-cover" />
                    : <span className="grid h-full place-items-center text-[13px] font-semibold text-muted">{r.mimeType === "application/pdf" ? "PDF" : "Open file"}</span>}
                </a>
                <div className="grid content-start gap-3">
                  <div>
                    <p className="font-medium">{r.vendorName || r.fileName}</p>
                    <p className="text-[13px] text-muted">{[r.date && formatDate(r.date), r.amount != null && formatAmount(r.amount, cur, { symbol: true }), `uploaded ${formatDate(r.createdAt)}`].filter(Boolean).join(" · ")}</p>
                  </div>
                  {r.expense && <p className="text-[13px]">Expense: <Link className="text-brand-text underline" href={`/expenses/spend/${r.expense.id}`}>{formatAmount(r.expense.total, cur, { symbol: true })}</Link></p>}
                  {r.bankTransaction && <p className="text-[13px]">Bank line: {lineLabel(r.bankTransaction)}</p>}
                  {canPost && !r.expenseId && (
                    <details className="rounded-md border border-line p-3" open={inbox && !r.bankTransactionId}>
                      <summary className="cursor-pointer text-[13px] font-medium">Create an expense from it</summary>
                      <div className="mt-3"><ToExpenseForm id={r.id} date={r.date ? isoDate(r.date) : todayISO()} amount={r.amount != null ? formatAmount(r.amount, cur) : ""} vendors={vendors} categories={categories} payFrom={payFrom.map((a) => ({ id: a.id, label: a.name }))} /></div>
                    </details>
                  )}
                  {canPost && !r.expenseId && (
                    <details className="rounded-md border border-line p-3">
                      <summary className="cursor-pointer text-[13px] font-medium">Or attach it to a bank line</summary>
                      <div className="mt-3"><AttachForm id={r.id} current={r.bankTransactionId ?? ""} lines={sorted.map((l) => ({ id: l.id, label: lineLabel(l) }))} /></div>
                    </details>
                  )}
                  {canPost && !r.expenseId && <div><DeleteReceipt id={r.id} /></div>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
