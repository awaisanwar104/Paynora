import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata = { title: "Audit log" };
const PAGE = 50;

const ENTITY_LINK: Record<string, (id: string) => string | null> = {
  JournalEntry: (id) => `/journal/${id}`,
  Account: (id) => `/accounts/${id}`,
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ type?: string; user?: string; page?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission("audit.view");
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.AuditLogWhereInput = { companyId: ctx.company.id };
  if (sp.type) where.entityType = sp.type;
  if (sp.user) where.userName = sp.user;
  const [logs, count, users] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    db.auditLog.count({ where }),
    db.auditLog.findMany({ where: { companyId: ctx.company.id }, distinct: ["userName"], select: { userName: true } }),
  ]);
  const pages = Math.max(1, Math.ceil(count / PAGE));
  return (
    <>
      <PageHeader title="Audit log" description="Every change to your books: who did it, when, and what changed. This log can't be edited." />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="pn-label" htmlFor="type">Record type</label>
          <select id="type" name="type" defaultValue={sp.type ?? ""} className="pn-input w-[200px]">
            <option value="">All</option>
            <option value="JournalEntry">Journal entries</option>
            <option value="Account">Accounts</option>
            <option value="Company">Company</option>
            <option value="Membership">Team</option>
          </select>
        </div>
        <div>
          <label className="pn-label" htmlFor="user">User</label>
          <select id="user" name="user" defaultValue={sp.user ?? ""} className="pn-input w-[200px]">
            <option value="">Everyone</option>
            {users.map((u) => u.userName && <option key={u.userName}>{u.userName}</option>)}
          </select>
        </div>
        <button className="pn-btn pn-btn-secondary">Apply</button>
      </form>
      {logs.length === 0 ? <EmptyState title="Nothing logged yet" /> : (
        <div className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th className="w-44">When</th><th className="w-44">Who</th><th>What happened</th><th className="w-32">Action</th></tr></thead>
            <tbody>
              {logs.map((l) => {
                const href = ENTITY_LINK[l.entityType]?.(l.entityId);
                return (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap text-muted">{l.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td>{l.userName}</td>
                    <td>
                      {href ? <Link className="hover:text-brand-text" href={href}>{l.summary}</Link> : l.summary}
                      {l.before && l.after && <ChangeList before={l.before} after={l.after} />}
                    </td>
                    <td><span className="font-mono text-[12px] text-muted">{l.action}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-end gap-2">
          {page > 1 && <Link className="pn-btn pn-btn-secondary pn-btn-sm" href={`?${new URLSearchParams({ ...sp, page: String(page - 1) })}`}>Previous</Link>}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages && <Link className="pn-btn pn-btn-secondary pn-btn-sm" href={`?${new URLSearchParams({ ...sp, page: String(page + 1) })}`}>Next</Link>}
        </nav>
      )}
    </>
  );
}

const SKIP = new Set(["id", "companyId", "createdAt", "updatedAt", "nextEntryNumber"]);

function ChangeList({ before, after }: { before: Prisma.JsonValue; after: Prisma.JsonValue }) {
  if (!before || !after || typeof before !== "object" || typeof after !== "object" || Array.isArray(before) || Array.isArray(after)) return null;
  const changes = Object.keys(after).filter((k) => !SKIP.has(k) && k in before && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (changes.length === 0) return null;
  return (
    <ul className="mt-1 text-[12px] text-muted">
      {changes.map((k) => (
        <li key={k}><span className="font-medium">{k}</span>: {show(before[k])} → {show(after[k])}</li>
      ))}
    </ul>
  );
}
const show = (v: Prisma.JsonValue | undefined) => (v === null || v === undefined || v === "" ? "empty" : String(v));
