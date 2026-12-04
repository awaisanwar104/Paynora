import Link from "next/link";
import { requireCompany } from "@/lib/auth";
import { db } from "@/lib/db";
import { assignableRoles, ROLE_LABELS } from "@/lib/permissions";
import { formatDate } from "@/lib/dates";
import { PageHeader } from "@/components/page-header";
import { InviteForm, MemberRow, RevokeButton } from "../forms";

export const metadata = { title: "Team and roles" };

export default async function TeamPage() {
  const ctx = await requireCompany();
  const manage = ctx.can("team.manage");
  const [members, invites] = await Promise.all([
    db.membership.findMany({ where: { companyId: ctx.company.id }, include: { user: true }, orderBy: { createdAt: "asc" } }),
    db.invite.findMany({ where: { companyId: ctx.company.id, acceptedAt: null }, orderBy: { createdAt: "desc" } }),
  ]);
  const roleOptions = assignableRoles(ctx.role).map((r) => ({ value: r, label: ROLE_LABELS[r].label }));
  const allRoles = Object.entries(ROLE_LABELS).map(([value, r]) => ({ value, label: r.label }));
  return (
    <>
      <Link href="/settings" className="pn-btn pn-btn-ghost pn-btn-sm mb-2 -ml-3">← Settings</Link>
      <PageHeader title="Team and roles" description="Who can see and change your books." />
      <div className="grid gap-6">
        {manage && (
          <section className="pn-card p-6">
            <h2 className="mb-4 text-[20px] leading-[30px]">Invite someone</h2>
            <InviteForm roles={roleOptions} />
          </section>
        )}
        <section className="pn-card overflow-hidden">
          <table className="pn-table">
            <thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Role</th></tr></thead>
            <tbody>
              {members.map((m) => {
                const canEdit = manage && (m.role !== "OWNER" || ctx.role === "OWNER");
                return (
                  <tr key={m.id}>
                    <td className="font-medium">{m.user.name}{m.userId === ctx.user.id && <span className="pn-badge pn-badge-info ml-2">You</span>}</td>
                    <td className="text-muted">{m.user.email}</td>
                    <td className="text-muted">{formatDate(m.createdAt)}</td>
                    <td className="py-2"><MemberRow id={m.id} role={m.role} roles={canEdit ? roleOptions : allRoles} canEdit={canEdit} isSelf={m.userId === ctx.user.id} /></td>
                  </tr>
                );
              })}
              {invites.map((i) => (
                <tr key={i.id}>
                  <td className="text-muted italic">Invited</td>
                  <td className="text-muted">{i.email}</td>
                  <td className="text-muted">{formatDate(i.createdAt)}</td>
                  <td className="flex items-center gap-3"><span className="pn-badge pn-badge-warning">{ROLE_LABELS[i.role].label} · pending</span>{manage && <RevokeButton id={i.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="pn-card p-6">
          <h2 className="mb-4 text-[20px] leading-[30px]">What each role can do</h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            {Object.entries(ROLE_LABELS).map(([k, r]) => (
              <div key={k}><dt className="font-semibold">{r.label}</dt><dd className="text-muted">{r.description}</dd></div>
            ))}
          </dl>
        </section>
      </div>
    </>
  );
}
