import { z } from "zod";

const id = z.string();
const version = z.number().int().positive();
const approval = z.enum(["PENDING", "APPROVED", "REJECTED"]);
const day = z.union([z.literal(1), z.literal(2)]);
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
});

const schemas: Record<string, z.ZodType> = {
  "/api/me": z.object({
    id,
    name: z.string(),
    role: z.enum(["ADMIN", "JUDGE", "REP"]),
    teamId: id.optional(),
    approvalStatus: approval.optional(),
    approvalReason: z.string().nullable().optional(),
  }),
  "/api/teams/me": teamDetail,
  "/api/teams/me/roster": roster,
  "/api/admin/teams": z.array(teamSummary),
  "/api/admin/payments": z.array(payment),
  "/api/admin/rounds": z.array(round),
  "/api/rounds/active": round.nullable(),
  "/api/admin/attendance": z.array(attendance),
  "/api/admin/judges": z.array(judge),
  "/api/admin/judge-assignments": z.array(
    z.object({ judgeId: id, teamId: id }),
  ),
  "/api/judge/teams": z.array(
    z.object({ id, name: z.string(), logoUrl: z.string().nullable() }),
  ),
  "/api/judge/evaluations": z.array(evaluation),
  "/api/judge/dashboard": z.object({
    round: round.nullable(),
    teams: z.array(
      z.object({ id, name: z.string(), logoUrl: z.string().nullable() }),
    ),
    evaluations: z.array(evaluation),
  }),
  "/api/leaderboard": board,
  "/api/admin/settings/leaderboard": z.object({ public: z.boolean() }),
};

export function validApiRead(path: string, data: unknown) {
  const pathname = path.split("?")[0];
  const schema =
    schemas[pathname] ??
    (/^\/api\/admin\/teams\/[^/]+$/.test(pathname) ? teamDetail : undefined);
  return !schema || schema.safeParse(data).success;
}
