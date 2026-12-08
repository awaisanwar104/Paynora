import type { Prisma } from "@prisma/client";
import type { Tx } from "./db";
import { dispatchAfterResponse, enqueueWebhooks } from "./integrations/webhooks";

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
  // Webhooks: queued in this transaction, sent once the request has answered.
  const queued = await enqueueWebhooks(tx, companyId, e.action, {
    entityType: e.entityType,
    entityId: e.entityId,
    summary: e.summary,
    object: e.after === undefined ? null : e.after,
  });
  if (queued) dispatchAfterResponse(companyId);
}
