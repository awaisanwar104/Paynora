import type { Prisma } from "@prisma/client";
import type { Tx } from "./db";

export interface Actor {
  userId: string;
  userName: string;
}

/** Make a value JSON-safe (bigint → string, Date → ISO). */
export function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)),
  ) as Prisma.InputJsonValue;
}

export async function audit(
  tx: Tx,
  companyId: string,
  actor: Actor | null,
  e: {
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    before?: unknown;
    after?: unknown;
  },
) {
  await tx.auditLog.create({
    data: {
      companyId,
      userId: actor?.userId ?? null,
      userName: actor?.userName ?? "System",
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      summary: e.summary,
      before: e.before === undefined ? undefined : toJson(e.before),
      after: e.after === undefined ? undefined : toJson(e.after),
    },
  });
}
