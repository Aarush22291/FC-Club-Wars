import "server-only";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import type { AttendanceTeam, Day, Me } from "@/contracts/models";
import type { attendanceInputSchema } from "@/contracts/validation";
import type { z } from "zod";
import { getDb } from "@/db";
import { attendance, members, roster, teams } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { requireRole } from "@/server/auth/policy";
import { lockTeam, type Reader } from "./access";

type TeamRow = typeof teams.$inferSelect;
type Input = z.infer<typeof attendanceInputSchema>;

function locked(team: TeamRow, day: Day) {
  return day === 1 ? team.attendanceDay1Locked : team.attendanceDay2Locked;
}

async function attendanceForTeams(
  db: Reader,
  rows: TeamRow[],
  day: Day,
): Promise<AttendanceTeam[]> {
  if (!rows.length) return [];
  const ids = rows.map((team) => team.id);
  const current = await db
    .select({
      teamId: roster.teamId,
      memberId: roster.memberId,
      name: members.name,
    })
    .from(roster)
    .innerJoin(members, eq(roster.memberId, members.id))
    .where(and(inArray(roster.teamId, ids), inArray(roster.day, [0, day])))
    .orderBy(asc(members.name), asc(members.id));
  const snapshots = await db
    .select()
    .from(attendance)
    .where(and(inArray(attendance.teamId, ids), eq(attendance.day, day)))
    .orderBy(asc(attendance.memberName), asc(attendance.memberId));
  return rows.map((team) => ({
    teamId: team.id,
    teamName: team.name,
    day,
    version: team.version,
    members: locked(team, day)
      ? snapshots
          .filter((row) => row.teamId === team.id)
          .map((row) => ({
            id: row.memberId,
            memberId: row.memberId,
            name: row.memberName,
            status: row.status ?? "UNMARKED",
          }))
      : current
          .filter((row) => row.teamId === team.id)
          .map((row) => ({
            id: row.memberId,
            memberId: row.memberId,
            name: row.name,
            status: "UNMARKED",
          })),
  }));
}

export async function listAttendance(actor: Me, day: Day, teamId?: string) {
  requireRole(actor, "ADMIN");
  return getDb().transaction(
    async (tx) => {
      const hasSnapshot =
        day === 1 ? teams.attendanceDay1Locked : teams.attendanceDay2Locked;
      const rows = await tx
        .select()
        .from(teams)
        .where(
          and(
            or(isNull(teams.archivedAt), eq(hasSnapshot, true)),
            teamId ? eq(teams.id, teamId) : undefined,
          ),
        )
        .orderBy(asc(teams.name));
      if (teamId && !rows.length)
        throw new ApiError(404, "NOT_FOUND", "Team not found.");
      return attendanceForTeams(tx, rows, day);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function markAttendance(actor: Me, input: Input) {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    const team = await lockTeam(tx, actor, input.teamId, input.version);
    const [snapshot] = await attendanceForTeams(tx, [team], input.day);
    const ids = new Set(snapshot.members.map((member) => member.id));
    if (
      new Set(input.marks.map((mark) => mark.memberId)).size !==
        input.marks.length ||
      input.marks.some((mark) => !ids.has(mark.memberId))
    ) {
      throw new ApiError(
        422,
        "VALIDATION_ERROR",
        "Every attendance mark must refer to a distinct member on the day roster.",
      );
    }
    const now = new Date();
    if (!locked(team, input.day)) {
      await tx
        .insert(attendance)
        .values(
          snapshot.members.map((member) => ({
            teamId: team.id,
            memberId: member.id,
            day: input.day,
            memberName: member.name,
          })),
        );
    }
    for (const mark of input.marks) {
      await tx
        .update(attendance)
        .set({ status: mark.status, markedAt: now, markedBy: actor.id })
        .where(
          and(
            eq(attendance.teamId, team.id),
            eq(attendance.day, input.day),
            eq(attendance.memberId, mark.memberId),
          ),
        );
    }
    const [updated] = await tx
      .update(teams)
      .set({
        ...(input.day === 1
          ? { attendanceDay1Locked: true }
          : { attendanceDay2Locked: true }),
        version: team.version + 1,
        updatedAt: now,
      })
      .where(eq(teams.id, team.id))
      .returning();
    return (await attendanceForTeams(tx, [updated], input.day))[0];
  });
}
