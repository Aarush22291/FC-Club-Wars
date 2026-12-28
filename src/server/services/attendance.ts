import "server-only";
import type { ListPage } from "@/server/http/pagination";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { AttendanceTeam, Day, Me } from "@/contracts/models";
import type { attendanceInputSchema } from "@/contracts/validation";
import type { z } from "zod";
import { getDb } from "@/db";
import { attendance, members, roster, teams } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { requirePermission } from "@/server/auth/policy";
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
  const currentByTeam = Map.groupBy(current, (row) => row.teamId);
  const snapshotsByTeam = Map.groupBy(snapshots, (row) => row.teamId);
  return rows.map((team) => ({
    teamId: team.id,
    teamName: team.name,
    day,
    version: team.version,
    members: locked(team, day)
      ? (snapshotsByTeam.get(team.id) ?? []).map((row) => ({
          id: row.memberId,
          memberId: row.memberId,
          name: row.memberName,
          status: row.status ?? "UNMARKED",
        }))
      : (currentByTeam.get(team.id) ?? []).map((row) => ({
          id: row.memberId,
          memberId: row.memberId,
          name: row.name,
          status: "UNMARKED",
        })),
  }));
}

export async function listAttendance(
  actor: Me,
  day: Day,
  teamId?: string,
  page?: ListPage,
) {
  requirePermission(actor, "ATTENDANCE");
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
        .orderBy(asc(teams.name), asc(teams.id))
        .limit(page?.take ?? 2147483647)
        .offset(page?.offset ?? 0);
      if (teamId && !rows.length && !page?.offset)
        throw new ApiError(404, "NOT_FOUND", "Team not found.");
      return attendanceForTeams(tx, rows, day);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function markAttendance(actor: Me, input: Input) {
  requirePermission(actor, "ATTENDANCE");
  return getDb().transaction(async (tx) => {
    const team = await lockTeam(
      tx,
      actor,
      input.teamId,
      input.version,
      "ATTENDANCE",
    );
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
    const marks = new Map(
      input.marks.map((mark) => [mark.memberId, mark.status]),
    );
    if (!locked(team, input.day)) {
      await tx.insert(attendance).values(
        snapshot.members.map((member) => ({
          teamId: team.id,
          memberId: member.id,
          day: input.day,
          memberName: member.name,
          status: marks.get(member.id) ?? null,
          markedAt: marks.has(member.id) ? now : null,
          markedBy: marks.has(member.id) ? actor.id : null,
        })),
      );
    } else {
      const values = sql.join(
        input.marks.map(
          (mark) =>
            sql`(${mark.memberId}::uuid, ${mark.status}::attendance_status)`,
        ),
        sql`, `,
      );
      await tx.execute(sql`
        update attendance as a set status = v.status, marked_at = ${now.toISOString()}::timestamptz, marked_by = ${actor.id}
        from (values ${values}) as v(member_id, status)
        where a.team_id = ${team.id}::uuid and a.day = ${input.day} and a.member_id = v.member_id
      `);
    }
    await tx
      .update(teams)
      .set({
        ...(input.day === 1
          ? { attendanceDay1Locked: true }
          : { attendanceDay2Locked: true }),
        version: team.version + 1,
        updatedAt: now,
      })
      .where(eq(teams.id, team.id));
    return {
      ...snapshot,
      version: team.version + 1,
      members: snapshot.members.map((member) => ({
        ...member,
        status: marks.get(member.id) ?? member.status,
      })),
    };
  });
}
