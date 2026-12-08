// Company settings and team management, with the safety rules in one place.
import type { Role } from "@prisma/client";
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { LedgerError } from "./ledger/validate";
import { assignableRoles, ROLE_LABELS } from "./permissions";

export class TeamError extends LedgerError {}

export async function updateCompanySettings(
  companyId: string,
  actor: Actor,
  data: { name: string; legalName: string | null; taxId: string | null; fiscalYearStartMonth: number; currency: string },
) {
  return db.$transaction(async (tx) => {
    const before = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    if (data.currency !== before.currency && (await tx.journalEntry.count({ where: { companyId } })) > 0) {
      throw new TeamError("The home currency can't change once you have transactions.");
    }
    const after = await tx.company.update({ where: { id: companyId }, data });
    await audit(tx, companyId, actor, {
      action: "company.update", entityType: "Company", entityId: companyId,
      summary: "Updated company settings", before, after,
    });
    return after;
  });
}

export async function setLockDate(companyId: string, actor: Actor, lockDate: Date | null) {
  return db.$transaction(async (tx) => {
    const before = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const after = await tx.company.update({ where: { id: companyId }, data: { lockDate } });
    await audit(tx, companyId, actor, {
      action: lockDate ? "books.lock" : "books.unlock", entityType: "Company", entityId: companyId,
      summary: lockDate ? `Closed the books through ${lockDate.toISOString().slice(0, 10)}` : "Removed the lock date",
      before: { lockDate: before.lockDate }, after: { lockDate: after.lockDate },
    });
  });
}

export async function inviteMember(companyId: string, actor: Actor, actorRole: Role, email: string, role: Role) {
  if (!assignableRoles(actorRole).includes(role)) throw new TeamError("You can't give that role.");
  email = email.trim().toLowerCase();
  return db.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({ where: { email } });
    if (existingUser) {
      const m = await tx.membership.findUnique({ where: { userId_companyId: { userId: existingUser.id, companyId } } });
      if (m) throw new TeamError(`${email} is already on this team.`);
      // Existing Paynora users are added straight away.
      await tx.membership.create({ data: { userId: existingUser.id, companyId, role } });
      await audit(tx, companyId, actor, {
        action: "team.add", entityType: "Membership", entityId: existingUser.id,
        summary: `Added ${email} as ${ROLE_LABELS[role].label}`,
      });
      return { added: true };
    }
    await tx.invite.upsert({
      where: { companyId_email: { companyId, email } },
      create: { companyId, email, role, invitedBy: actor.userId },
      update: { role, invitedBy: actor.userId, acceptedAt: null },
    });
    await audit(tx, companyId, actor, {
      action: "team.invite", entityType: "Membership", entityId: email,
      summary: `Invited ${email} as ${ROLE_LABELS[role].label}`,
    });
    return { added: false };
  });
}

export async function revokeInvite(companyId: string, actor: Actor, inviteId: string) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invite.findFirst({ where: { id: inviteId, companyId, acceptedAt: null } });
    if (!inv) throw new TeamError("Invite not found.");
    await tx.invite.delete({ where: { id: inv.id } });
    await audit(tx, companyId, actor, {
      action: "team.revoke", entityType: "Membership", entityId: inv.email, summary: `Cancelled the invite for ${inv.email}`,
    });
  });
}

export async function changeRole(companyId: string, actor: Actor, actorRole: Role, membershipId: string, role: Role) {
  return db.$transaction(async (tx) => {
    const m = await tx.membership.findFirst({ where: { id: membershipId, companyId }, include: { user: true } });
    if (!m) throw new TeamError("Member not found.");
    if (!assignableRoles(actorRole).includes(role)) throw new TeamError("You can't give that role.");
    if (m.role === "OWNER" && actorRole !== "OWNER") throw new TeamError("Only an owner can change another owner's role.");
    if (m.role === "OWNER" && role !== "OWNER") await assertAnotherOwner(tx, companyId, m.id);
    await tx.membership.update({ where: { id: m.id }, data: { role } });
    await audit(tx, companyId, actor, {
      action: "team.role", entityType: "Membership", entityId: m.userId,
      summary: `Changed ${m.user.name}'s role to ${ROLE_LABELS[role].label}`,
      before: { role: m.role }, after: { role },
    });
  });
}

export async function removeMember(companyId: string, actor: Actor, actorRole: Role, membershipId: string) {
  return db.$transaction(async (tx) => {
    const m = await tx.membership.findFirst({ where: { id: membershipId, companyId }, include: { user: true } });
    if (!m) throw new TeamError("Member not found.");
    if (m.role === "OWNER") {
      if (actorRole !== "OWNER") throw new TeamError("Only an owner can remove another owner.");
      await assertAnotherOwner(tx, companyId, m.id);
    }
    await tx.membership.delete({ where: { id: m.id } });
    await tx.session.updateMany({ where: { userId: m.userId, companyId }, data: { companyId: null } });
    await audit(tx, companyId, actor, {
      action: "team.remove", entityType: "Membership", entityId: m.userId, summary: `Removed ${m.user.name} from the team`,
    });
  });
}

type TxLike = Parameters<Parameters<typeof db.$transaction>[0]>[0];
async function assertAnotherOwner(tx: TxLike, companyId: string, exceptId: string) {
  const owners = await tx.membership.count({ where: { companyId, role: "OWNER", NOT: { id: exceptId } } });
  if (owners === 0) throw new TeamError("Every company needs at least one owner. Make someone else an owner first.");
}
