import "server-only";
import { and, desc, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Me } from "@/contracts/models";
import type {
  AdminNotification,
  Notification,
  NotificationCreateInput,
  NotificationReadReceipt,
} from "@/contracts/notifications";
import { getDb } from "@/db";
import { notificationReads, notifications, teams } from "@/db/schema";
import { requireRole } from "@/server/auth/policy";
import { ApiError } from "@/server/http/errors";
import type { ListPage } from "@/server/http/pagination";
import { lockActor, type Transaction } from "./access";

type NoticeRow = typeof notifications.$inferSelect;

function inboxDto(row: NoticeRow, readAt: Date | null): Notification {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    message: row.message,
    publishAt: row.publishAt.toISOString(),
    deadlineAt: row.deadlineAt?.toISOString() ?? null,
    readAt: readAt?.toISOString() ?? null,
  };
}

function adminDto(row: NoticeRow): AdminNotification {
  return {
    id: row.id,
    kind: row.kind,
    audience: row.audience,
    teamId: row.teamId,
    title: row.title,
    message: row.message,
    publishAt: row.publishAt.toISOString(),
    deadlineAt: row.deadlineAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

// Re-check access and resolve current ownership inside the transaction rather
// than trusting teamId from a prior session snapshot. The shared account and
// team locks follow the existing account-before-team order and prevent a
// representative reassignment or archive from overtaking an inbox operation.
async function inboxTeam(tx: Transaction, actor: Me): Promise<string | null> {
  await lockActor(tx, actor);
  if (actor.role !== "REP") return null;
  const [team] = await tx
    .select({ id: teams.id })
    .from(teams)
    .where(and(eq(teams.representativeId, actor.id), isNull(teams.archivedAt)))
    .for("share");
  if (!team)
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Your Club Wars access is not available.",
    );
  return team.id;
}

function visibleNotice(actor: Me, teamId: string | null) {
  return and(
    lte(notifications.publishAt, sql`now()`),
    or(
      eq(notifications.audience, "ALL"),
      eq(notifications.audience, actor.role),
      actor.role === "STAFF" && actor.permissions?.includes("JUDGING")
        ? eq(notifications.audience, "JUDGE")
        : undefined,
    ),
    teamId
      ? or(isNull(notifications.teamId), eq(notifications.teamId, teamId))
      : isNull(notifications.teamId),
  );
}

export async function listNotifications(
  actor: Me,
  page: ListPage,
): Promise<Notification[]> {
  return getDb().transaction(async (tx) => {
    const teamId = await inboxTeam(tx, actor);
    const rows = await tx
      .select({ notice: notifications, readAt: notificationReads.readAt })
      .from(notifications)
      .leftJoin(
        notificationReads,
        and(
          eq(notificationReads.notificationId, notifications.id),
          eq(notificationReads.userId, actor.id),
        ),
      )
      .where(visibleNotice(actor, teamId))
      .orderBy(desc(notifications.publishAt), desc(notifications.id))
      .limit(page.take)
      .offset(page.offset);
    return rows.map(({ notice, readAt }) => inboxDto(notice, readAt));
  });
}

export async function markNotificationRead(
  actor: Me,
  notificationId: string,
): Promise<NotificationReadReceipt> {
  return getDb().transaction(async (tx) => {
    const teamId = await inboxTeam(tx, actor);
    const [notice] = await tx
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(eq(notifications.id, notificationId), visibleNotice(actor, teamId)),
      );
    if (!notice)
      throw new ApiError(404, "NOT_FOUND", "Notification not found.");
    await tx
      .insert(notificationReads)
      .values({ notificationId, userId: actor.id })
      .onConflictDoNothing();
    const [receipt] = await tx
      .select({ readAt: notificationReads.readAt })
      .from(notificationReads)
      .where(
        and(
          eq(notificationReads.notificationId, notificationId),
          eq(notificationReads.userId, actor.id),
        ),
      );
    return { id: notice.id, readAt: receipt.readAt.toISOString() };
  });
}

export async function listAdminNotifications(
  actor: Me,
  page: ListPage,
): Promise<AdminNotification[]> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockActor(tx, actor);
    const rows = await tx
      .select()
      .from(notifications)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(page.take)
      .offset(page.offset);
    return rows.map(adminDto);
  });
}

export async function createNotification(
  actor: Me,
  input: NotificationCreateInput,
): Promise<AdminNotification> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockActor(tx, actor);
    const publishAt = input.publishAt ? new Date(input.publishAt) : new Date();
    const deadlineAt =
      input.kind === "DEADLINE" ? new Date(input.deadlineAt) : null;
    if (deadlineAt && deadlineAt <= publishAt) {
      throw new ApiError(422, "VALIDATION_ERROR", "Invalid request fields.", {
        deadlineAt: "The deadline must be after publication.",
      });
    }
    const [notice] = await tx
      .insert(notifications)
      .values({
        kind: input.kind,
        audience: input.audience,
        title: input.title,
        message: input.message,
        publishAt,
        deadlineAt,
        createdBy: actor.id,
      })
      .returning();
    return adminDto(notice);
  });
}
