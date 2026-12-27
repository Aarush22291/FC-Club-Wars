import {
  auditEventsResponseSchema,
  type AuditFilters,
} from "@/contracts/audit";
import { query, withQuery, type Pagination } from "./operations";

export const auditApi = {
  list: (filters: AuditFilters & Pagination = {}) =>
    query(withQuery("/api/admin/audit", filters), auditEventsResponseSchema),
};
