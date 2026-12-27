import "server-only";
import { and, desc, eq } from "drizzle-orm";
import {
  auditResourceSchema,
  type AuditEvent,
  type AuditFilters,
} from "@/contracts/audit";
import type { Me } from "@/contracts/models";
import { getDb } from "@/db";
import { auditEvents } from "@/db/schema";
import { requireRole } from "@/server/auth/policy";
import type { ListPage } from "@/server/http/pagination";
import { lockActor } from "./access";

export async function listAudit(
  actor: Me,
  filters: AuditFilters,
  page: ListPage,
): Promise<AuditEvent[]> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockActor(tx, actor);
    const rows = await tx
      .select()
      .from(auditEvents)
      .where(
        and(
          filters.resource !== undefined
            ? eq(auditEvents.resource, filters.resource)
            : undefined,
          filters.resourceId !== undefined
            ? eq(auditEvents.resourceId, filters.resourceId)
            : undefined,
          filters.actorId !== undefined
            ? eq(auditEvents.actorId, filters.actorId)
            : undefined,
          filters.action !== undefined
            ? eq(auditEvents.action, filters.action)
            : undefined,
          filters.transactionId !== undefined
            ? eq(auditEvents.transactionId, filters.transactionId)
            : undefined,
        ),
      )
      .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
      .limit(page.take)
      .offset(page.offset);
    return rows.map((row) => ({
      id: row.id,
      actorId: row.actorId,
      actorRole: row.actorRole,
      action: row.action,
      resource: auditResourceSchema.parse(row.resource),
      resourceId: row.resourceId,
      before: row.before,
      after: row.after,
      transactionId: row.transactionId,
      createdAt: row.createdAt.toISOString(),
    }));
  });
}
