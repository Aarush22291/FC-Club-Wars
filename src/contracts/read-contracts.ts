import { z } from "zod";
import type * as Models from "./models";
import { approvalStatuses, roles, staffPermissions } from "./models";
import { daySchema as day, versionSchema as version } from "./validation";

const id = z.string();
const approval = z.enum(approvalStatuses);
const paymentStatus = z.enum([
  "NOT_SUBMITTED",
  "PENDING",
  "VERIFIED",
  "REJECTED",
]);
const member = z.object({ id, name: z.string(), version });
const roster = z.object({
  day,
  constant: z.array(member),
  variable: z.array(member),
  count: z.number().int(),
  version,
  attendanceLocked: z.boolean(),
});
const teamSummary = z.object({
  id,
  name: z.string(),
  logoUrl: z.string().nullable(),
  approvalStatus: approval,
  paymentStatus,
  version,
});
const teamDetail = teamSummary.extend({
  rosters: z.array(roster),
  constantsLocked: z.boolean(),
  paymentReason: z.string().nullable(),
});
const round = z.object({
  id,
  name: z.string(),
  order: z.number().int(),
  isActive: z.boolean(),
  incompleteCloseReason: z.string().nullable().optional(),
  incompleteCloseMissingCount: z.number().int().nullable().optional(),
  criteria: z.array(z.object({ id, name: z.string(), maxScore: z.number() })),
  version,
});
const evaluation = z.object({
  id,
  teamId: id,
  roundId: id,
  scores: z.array(z.object({ criterionId: id, score: z.number() })),
  version,
  updatedAt: z.string(),
});
const board = z.object({
  public: z.boolean(),
  updatedAt: z.string().nullable(),
  entries: z.array(
    z.object({
      name: z.string(),
      logoUrl: z.string().nullable(),
      rank: z.number().int(),
      score: z.number(),
    }),
  ),
});
const payment = z.object({
  id,
  teamId: id,
  teamName: z.string(),
  status: paymentStatus.exclude(["NOT_SUBMITTED"]),
  reason: z.string().nullable(),
  version,
  createdAt: z.string(),
  reviewedAt: z.string().nullable(),
});
const attendance = z.object({
  teamId: id,
  teamName: z.string(),
  day,
  version,
  members: z.array(
    z.object({
      id,
      name: z.string(),
      memberId: id,
      status: z.enum(["PRESENT", "ABSENT", "UNMARKED"]),
    }),
  ),
});
const judge = z.object({
  id,
  name: z.string(),
  email: z.string(),
  isActive: z.boolean(),
  isStaff: z.boolean().optional(),
});

const me = z.object({
  id,
  name: z.string(),
  role: z.enum(roles),
  permissions: z.array(z.enum(staffPermissions)).optional(),
  teamId: id.optional(),
  approvalStatus: approval.optional(),
  approvalReason: z.string().nullable().optional(),
});
const assignment = z.object({ judgeId: id, teamId: id });
const judgeTeam = teamSummary.pick({ id: true, name: true, logoUrl: true });
const judgeDashboard = z.object({
  round: round.nullable(),
  teams: z.array(judgeTeam),
  evaluations: z.array(evaluation),
});
const visibility = board.pick({ public: true });
const registration = z.object({ teamId: id, approvalStatus: approval });
const logoUpload = z.object({ logoUrl: z.string() });
const paymentUpload = z.object({ paymentId: id, status: z.literal("PENDING") });

// Each endpoint binds its expected response schema explicitly, including mutations.
export const apiResponses = {
  me,
  member,
  roster,
  teamSummary,
  teamDetail,
  round,
  evaluation,
  board,
  payment,
  attendance,
  judge,
  assignment,
  judgeTeam,
  judgeDashboard,
  visibility,
  registration,
  logoUpload,
  paymentUpload,
  teams: z.array(teamSummary),
  rounds: z.array(round),
  activeRound: round.nullable(),
  payments: z.array(payment),
  attendanceList: z.array(attendance),
  judges: z.array(judge),
  assignments: z.array(assignment),
  judgeTeams: z.array(judgeTeam),
  evaluations: z.array(evaluation),
  empty: z.undefined(),
} satisfies { [K in keyof ResponseModels]: z.ZodType<ResponseModels[K]> };

type ResponseModels = {
  me: Models.Me;
  member: Models.Member;
  roster: Models.DayRoster;
  teamSummary: Models.TeamSummary;
  teamDetail: Models.TeamDetail;
  round: Models.Round;
  evaluation: Models.Evaluation;
  board: Models.Leaderboard;
  payment: Models.Payment;
  attendance: Models.AttendanceTeam;
  judge: Models.Judge;
  assignment: Models.JudgeAssignment;
  judgeTeam: Models.JudgeTeam;
  judgeDashboard: Models.JudgeDashboard;
  visibility: Models.LeaderboardVisibility;
  registration: Models.RegistrationResult;
  logoUpload: Models.LogoUploadResult;
  paymentUpload: Models.PaymentUploadResult;
  teams: Models.TeamSummary[];
  rounds: Models.Round[];
  activeRound: Models.Round | null;
  payments: Models.Payment[];
  attendanceList: Models.AttendanceTeam[];
  judges: Models.Judge[];
  assignments: Models.JudgeAssignment[];
  judgeTeams: Models.JudgeTeam[];
  evaluations: Models.Evaluation[];
  empty: undefined;
};

// Kept for existing low-level callers. Domain operations bind these same schemas
// directly and validate both reads and writes without a path lookup.
const schemas: Record<string, z.ZodType> = {
  "/api/me": apiResponses.me,
  "/api/teams/me": apiResponses.teamDetail,
  "/api/teams/me/roster": apiResponses.roster,
  "/api/admin/teams": apiResponses.teams,
  "/api/admin/payments": apiResponses.payments,
  "/api/admin/rounds": apiResponses.rounds,
  "/api/rounds/active": apiResponses.activeRound,
  "/api/admin/attendance": apiResponses.attendanceList,
  "/api/admin/judges": apiResponses.judges,
  "/api/admin/judge-assignments": apiResponses.assignments,
  "/api/judge/teams": apiResponses.judgeTeams,
  "/api/judge/evaluations": apiResponses.evaluations,
  "/api/judge/dashboard": apiResponses.judgeDashboard,
  "/api/leaderboard": apiResponses.board,
  "/api/admin/settings/leaderboard": apiResponses.visibility,
};

export function validApiRead(path: string, data: unknown) {
  const pathname = path.split("?")[0];
  const schema =
    schemas[pathname] ??
    (/^\/api\/admin\/teams\/[^/]+$/.test(pathname) ? teamDetail : undefined);
  return !schema || schema.safeParse(data).success;
}
