import { requireDashboardPage } from "@/server/auth/pages";
import { listAudit } from "@/server/services/audit";
import { AuditLog } from "@/components/admin/audit";
import { auditPageSize } from "@/contracts/audit";

export const metadata = { title: "Audit log" };
export default async function Page() {
  const actor = await requireDashboardPage("/admin");
  const events = await listAudit(
    actor,
    {},
    {
      limit: auditPageSize,
      offset: 0,
      take: auditPageSize + 1,
    },
  );
  return (
    <AuditLog
      initial={{
        data: events.slice(0, auditPageSize),
        nextOffset: events.length > auditPageSize ? auditPageSize : null,
      }}
    />
  );
}
