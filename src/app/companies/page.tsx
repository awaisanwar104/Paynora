import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/permissions";
import { Logo } from "@/components/logo";
import { switchCompanyAction } from "./actions";

export const metadata = { title: "Your companies" };

export default async function CompaniesPage() {
  const s = await requireUser();
  const memberships = await db.membership.findMany({
    where: { userId: s.userId },
    include: { company: true },
    orderBy: { company: { name: "asc" } },
  });
  return (
    <main className="min-h-screen px-6 py-12">
      <div className="mx-auto max-w-[560px]">
        <Logo className="mb-10" />
        <h1 className="text-[28px] leading-[38px]">Your companies</h1>
        <p className="mt-2 text-muted">Pick the books you want to work in.</p>
        <ul className="pn-card mt-8 divide-y divide-line">
          {memberships.map((m) => (
            <li key={m.id}>
              <form action={switchCompanyAction} className="flex items-center gap-4 p-4">
                <input type="hidden" name="companyId" value={m.companyId} />
                <span className="grid size-10 place-items-center rounded-md bg-brand-soft font-serif font-bold text-brand-text">
                  {m.company.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{m.company.name}</div>
                  <div className="text-muted text-[13px]">{ROLE_LABELS[m.role].label} · {m.company.currency}</div>
                </div>
                {s.companyId === m.companyId && <span className="pn-badge pn-badge-success">Current</span>}
                <button className="pn-btn pn-btn-secondary pn-btn-sm">Open</button>
              </form>
            </li>
          ))}
        </ul>
        <Link href="/onboarding" className="pn-btn pn-btn-ghost mt-4">+ Add another company</Link>
      </div>
    </main>
  );
}
