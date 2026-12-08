import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, isoDate, parseISODate, todayISO } from "@/lib/dates";
import { reconcileState } from "@/lib/banking/service";
import { LedgerError } from "@/lib/ledger/validate";
import { PageHeader } from "@/components/page-header";
import { ReconcileForm } from "./reconcile-form";

export const metadata = { title: "Reconcile" };

export default async function ReconcileAccountPage({ params, searchParams }: { params: Promise<{ accountId: string }>; searchParams: Promise<{ date?: string; balance?: string }> }) {
  const [{ accountId }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("ledger.post");
  const date = parseISODate(sp.date) ?? parseISODate(todayISO())!;
  let state;
  try {
    state = await reconcileState(ctx.company.id, accountId, date);
  } catch (e) {
    if (e instanceof LedgerError) notFound();
    throw e;
  }
  // Lines that came from (or were matched to) an imported statement line dated on or before the statement date are ticked for you.
  const onStatement = new Set((await db.bankTransaction.findMany({
    where: { companyId: ctx.company.id, accountId, status: { in: ["ADDED", "MATCHED"] }, date: { lte: date }, journalEntryId: { in: state.lines.map((l) => l.entryId) } },
    select: { journalEntryId: true },
  })).map((t) => t.journalEntryId));
  const tooEarly = state.last && date <= state.last.statementDate;
  return (
    <>
      <Link href="/banking/reconcile" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Reconcile</Link>
      <PageHeader title={`Reconcile ${state.account.name}`} description={`Statement ending ${formatDate(date)}${state.last ? ` · last reconciled to ${formatDate(state.last.statementDate)}` : ""}`} />
      {tooEarly ? (
        <p className="pn-alert pn-alert-error">This account is already reconciled to {formatDate(state.last!.statementDate)}. Choose a later statement date.</p>
      ) : (
        <ReconcileForm
          accountId={accountId}
          statementDate={isoDate(date)}
          balance={sp.balance ?? ""}
          beginning={String(state.beginningBalance)}
          currency={ctx.company.currency}
          isCard={state.account.detailType === "Credit card"}
          lines={state.lines.map((l) => ({
            id: l.id, date: formatDate(l.entry.date), amount: String(l.amount), ticked: onStatement.has(l.entryId),
            label: `#${l.entry.number} ${l.entry.memo ?? l.description ?? ""}`.trim(),
          }))}
        />
      )}
    </>
  );
}
