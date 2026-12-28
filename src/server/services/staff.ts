import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Me } from "@/contracts/models";
import type {
  Staff,
  StaffCreateInput,
  StaffUpdateInput,
} from "@/contracts/staff";
import { getDb } from "@/db";
import { appUsers } from "@/db/schema";
import { requireRole } from "@/server/auth/policy";
import { providerIdentity } from "@/server/auth/provider-identity";
import { ApiError } from "@/server/http/errors";
import type { ListPage } from "@/server/http/pagination";
import { checkVersion, lockEvent } from "./access";

export async function listStaff(actor: Me, page: ListPage): Promise<Staff[]> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor, "share");
    const result =
      await tx.execute<Staff>(sql`select a.id, coalesce(u.name, 'Staff') as name,
      coalesce(u.email, '') as email, a.permissions, a.is_active as "isActive", a.staff_version as version
      from app_users a left join neon_auth."user" u on u.id::text = a.id
      where a.role = 'STAFF' order by name, a.id limit ${page.take} offset ${page.offset}`);
    return result.rows;
  });
}

export async function provisionStaff(
  actor: Me,
  input: StaffCreateInput,
): Promise<Staff> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const identity = await providerIdentity(tx, input.userId);
    const permissions = [...input.permissions].sort();
    // Column-scoped runtime grants deliberately deny explicit insertion of
    // activity, version and timestamp fields, including DEFAULT expressions.
    const {
      rows: [created],
    } = await tx.execute<{ isActive: boolean; staffVersion: number }>(sql`
      insert into app_users (id, role, permissions)
      values (${identity.id}, 'STAFF', ARRAY[${sql.join(
        permissions.map((permission) => sql`${permission}`),
        sql`, `,
      )}]::text[])
      on conflict do nothing returning is_active as "isActive", staff_version as "staffVersion"
    `);
    if (!created)
      throw new ApiError(
        409,
        "DUPLICATE_RESOURCE",
        "Application access already exists for this account.",
      );
    return {
      ...identity,
      permissions,
      isActive: created.isActive,
      version: created.staffVersion,
    };
  });
}

export async function updateStaff(
  actor: Me,
  id: string,
  input: StaffUpdateInput,
): Promise<Staff> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const [current] = await tx
      .select()
      .from(appUsers)
      .where(and(eq(appUsers.id, id), eq(appUsers.role, "STAFF")))
      .for("update");
    if (!current)
      throw new ApiError(404, "NOT_FOUND", "Staff account not found.");
    checkVersion(current.staffVersion, input.version);
    const identity = await providerIdentity(tx, id);
    const permissions = [...input.permissions].sort();
    const [updated] = await tx
      .update(appUsers)
      .set({
        permissions,
        isActive: input.isActive,
        staffVersion: current.staffVersion + 1,
        updatedAt: new Date(),
      })
      .where(eq(appUsers.id, id))
      .returning();
    return {
      ...identity,
      permissions,
      isActive: updated.isActive,
      version: updated.staffVersion,
    };
  });
}
