import { z } from "zod";
import { roles } from "./models";

export const auditResources = [
  "app_users",
  "teams",
  "members",
  "roster",
  "payments",
  "attendance",
  "event_settings",
  "rounds",
  "criteria",
  "judge_assignments",
  "evaluations",
  "criterion_scores",
  "notifications",
] as const;
export const auditActions = ["INSERT", "UPDATE", "DELETE"] as const;
export const auditPageSize = 50;

export const auditResourceSchema = z.enum(auditResources);
export const auditActionSchema = z.enum(auditActions);
export const auditFiltersSchema = z.strictObject({
  resource: auditResourceSchema.optional(),
  resourceId: z.string().trim().min(1).max(200).optional(),
  actorId: z.string().trim().min(1).max(200).optional(),
  action: auditActionSchema.optional(),
  // PostgreSQL's extended transaction ID is kept as an exact decimal string.
  transactionId: z
    .string()
    .regex(/^\d{1,20}$/)
    .optional(),
});

export const auditEventSchema = z.object({
  id: z.uuid(),
  actorId: z.string().nullable(),
  actorRole: z.enum(roles).nullable(),
  action: auditActionSchema,
  resource: auditResourceSchema,
  resourceId: z.string(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  transactionId: z.string().regex(/^\d+$/),
  createdAt: z.iso.datetime(),
});
export const auditEventsResponseSchema = z.array(auditEventSchema);

export type AuditFilters = z.input<typeof auditFiltersSchema>;
export type AuditEvent = z.output<typeof auditEventSchema>;
