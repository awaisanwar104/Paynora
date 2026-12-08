import Link from "next/link";
import { headers } from "next/headers";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { RATE_LIMIT } from "@/lib/integrations/api-keys";
import { PageHeader } from "@/components/page-header";
import { CreateKeyForm, RevokeKey } from "../integration-forms";

export const metadata = { title: "API keys" };

const ENDPOINTS: [string, string, string][] = [
  ["GET", "/company", "Your company: name, currency, fiscal year, lock date"],
  ["GET", "/accounts", "Chart of accounts"],
  ["GET POST", "/customers", "List (search with ?q=) or create customers"],
  ["GET", "/customers/{id}", "One customer"],
  ["GET POST", "/vendors", "List or create vendors"],
  ["GET POST", "/invoices", "List (filter ?customer_id=) or create invoices; they post to your books"],
  ["GET", "/invoices/{id}", "One invoice with its lines and balance"],
  ["GET", "/bills", "Bills"],
  ["GET POST", "/expenses", "List or record expenses"],
  ["GET POST", "/journal-entries", "List (?from=&to=) or post balanced journal entries"],
  ["GET POST", "/projects", "List or create projects"],
  ["GET POST", "/time-entries", "List (?project_id=) or log time"],
  ["GET", "/reports/{kind}", "Any report as JSON: profit-and-loss, balance-sheet, cash-flow, trial-balance, general-ledger, sales-by-customer, expenses-by-vendor, ar-aging, ap-aging. Dates: ?from=&to= or ?as_of="],
];

export default async function ApiKeysPage() {
  const ctx = await requirePermission("api.manage");
  const keys = await db.apiKey.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ revokedAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }] });
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}/api/v1`;
  return (
    <>
      <Link href="/settings" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Settings</Link>
      <PageHeader title="API keys" description="Let your own apps and scripts read and write your books. Each key belongs to this company and acts as you." />
      <div className="mb-6"><CreateKeyForm /></div>
      {keys.length > 0 && (
        <div className="pn-card mb-8 overflow-x-auto">
          <table className="pn-table min-w-[720px]">
            <thead><tr><th>Name</th><th>Key</th><th>Access</th><th>Created</th><th>Last used</th><th /></tr></thead>
            <tbody>{keys.map((k) => (
              <tr key={k.id} className={k.revokedAt ? "opacity-50" : ""}>
                <td className="font-medium">{k.name}</td>
                <td className="font-mono text-[13px]">{k.prefix}…</td>
                <td>{k.scope === "WRITE" ? "Read and write" : "Read only"}</td>
                <td className="text-muted">{formatDate(k.createdAt)} by {k.createdByName}</td>
                <td className="text-muted">{k.lastUsedAt ? formatDate(k.lastUsedAt) : "Never"}</td>
                <td className="text-right">{k.revokedAt ? <span className="text-muted">Revoked</span> : <RevokeKey id={k.id} name={k.name} />}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <section className="pn-card p-6">
        <h2 className="mb-2 text-[20px]">Using the API</h2>
        <p className="mb-4 text-muted">Send the key in the Authorization header. Requests and responses are JSON. Amounts are strings in your currency, like <code className="font-mono">&quot;1240.50&quot;</code>; dates are <code className="font-mono">YYYY-MM-DD</code>.</p>
        <pre className="mb-4 overflow-x-auto rounded-md bg-sunken p-4 font-mono text-[13px]">{`curl ${base}/invoices?limit=10 \\
  -H "Authorization: Bearer pnk_…"

curl ${base}/invoices -X POST \\
  -H "Authorization: Bearer pnk_…" -H "Content-Type: application/json" \\
  -d '{"customer_id":"…","date":"2026-12-01",
       "lines":[{"description":"Design","quantity":"2","unit_price":"120.00","account_id":"…"}]}'`}</pre>
        <table className="pn-table mb-4">
          <thead><tr><th>Method</th><th>Path</th><th>What it does</th></tr></thead>
          <tbody>{ENDPOINTS.map(([m, p, t]) => <tr key={p}><td className="font-mono text-[13px]">{m}</td><td className="font-mono text-[13px]">{p}</td><td className="text-muted">{t}</td></tr>)}</tbody>
        </table>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Lists return <code className="font-mono">{`{ data, next_cursor }`}</code>. Pass <code className="font-mono">?limit=</code> (up to 100) and <code className="font-mono">?cursor=</code> to page.</li>
          <li>Errors return <code className="font-mono">{`{ error: { code, message } }`}</code> with status 401 (bad key), 403 (read-only key), 404, 422 (the books refused it, with the reason) or 429.</li>
          <li>Each key can make {RATE_LIMIT} requests a minute. Changes made with a key show in the audit log with the key&apos;s name.</li>
          <li>A key stops working if it&apos;s revoked or its creator leaves the company. A read-only team member&apos;s keys can only read.</li>
        </ul>
      </section>
    </>
  );
}
