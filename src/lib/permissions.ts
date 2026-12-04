import type { Role } from "@prisma/client";

export type Permission =
  | "ledger.view" // see accounts, entries, reports
  | "ledger.post" // post and reverse journal entries
  | "accounts.manage" // create/edit chart of accounts
  | "books.close" // set the lock date
  | "audit.view"
  | "team.manage"
  | "company.manage";

const ALL: Permission[] = [
  "ledger.view",
  "ledger.post",
  "accounts.manage",
  "books.close",
  "audit.view",
  "team.manage",
  "company.manage",
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: ALL,
  ADMIN: ALL,
  ACCOUNTANT: ["ledger.view", "ledger.post", "accounts.manage", "books.close", "audit.view"],
  STANDARD: ["ledger.view", "ledger.post"],
  READ_ONLY: ["ledger.view"],
};

export const ROLE_LABELS: Record<Role, { label: string; description: string }> = {
  OWNER: { label: "Owner", description: "Full access, including billing and deleting the company." },
  ADMIN: { label: "Admin", description: "Full access to the books, settings and team." },
  ACCOUNTANT: { label: "Accountant", description: "Books, chart of accounts, closing and audit log. No team or company settings." },
  STANDARD: { label: "Standard", description: "Can view the books and post transactions." },
  READ_ONLY: { label: "Read-only", description: "Can view the books and reports. Can't change anything." },
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Roles a member with `role` may grant to others (nobody but an owner can create owners). */
export function assignableRoles(role: Role): Role[] {
  if (role === "OWNER") return ["OWNER", "ADMIN", "ACCOUNTANT", "STANDARD", "READ_ONLY"];
  if (role === "ADMIN") return ["ADMIN", "ACCOUNTANT", "STANDARD", "READ_ONLY"];
  return [];
}
