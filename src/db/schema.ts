import { sql } from "drizzle-orm";
import {
  integer,
  pgEnum,
  pgTable,
  pgPolicy,
  text,
  timestamp,
  boolean,
  uuid,
  check,
  foreignKey,
  primaryKey,
  unique,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { approvalStatuses, roles } from "@/contracts/models";

export const roleEnum = pgEnum("app_role", roles);
export const approvalEnum = pgEnum("approval_status", approvalStatuses);
export const paymentEnum = pgEnum("payment_status", [
  "PENDING",
  "VERIFIED",
  "REJECTED",
]);

// Neon owns credentials and sessions in neon_auth. These rows control Club Wars access only.
export const appUsers = pgTable(
  "app_users",
  {
    id: text("id").primaryKey(),
    role: roleEnum("role").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    pgPolicy("app_users_read", {
      for: "select",
      to: "public",
      using: sql`true`,
    }),
    pgPolicy("app_users_register", {
      for: "insert",
      to: "public",
      withCheck: sql`${table.role} in ('REP', 'JUDGE') and ${table.isActive} = true`,
    }),
    pgPolicy("app_users_activity", {
      for: "update",
      to: "public",
      using: sql`true`,
      withCheck: sql`true`,
    }),
  ],
).enableRLS();

export const teams = pgTable(
  "teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    representativeId: text("representative_id")
      .notNull()
      .unique()
      .references(() => appUsers.id, { onDelete: "restrict" }),
    approvalStatus: approvalEnum("approval_status")
      .notNull()
      .default("PENDING"),
    approvalReason: text("approval_reason"),
    approvalReviewedBy: text("approval_reviewed_by").references(
      () => appUsers.id,
    ),
    approvalReviewedAt: timestamp("approval_reviewed_at", {
      withTimezone: true,
    }),
    logoKey: text("logo_key"),
    constantsLocked: boolean("constants_locked").notNull().default(false),
    attendanceDay1Locked: boolean("attendance_day_1_locked")
      .notNull()
      .default(false),
    attendanceDay2Locked: boolean("attendance_day_2_locked")
      .notNull()
      .default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("teams_name_unique").on(sql`lower(${table.name})`),
    index("teams_updated_at").on(table.updatedAt),
  ],
);

export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("member_team_identity").on(table.teamId, table.id),
    uniqueIndex("member_team_name_unique").on(
      table.teamId,
      sql`lower(${table.name})`,
    ),
  ],
);

// Day zero represents the shared constants. Slots are derived from active membership rows.
export const roster = pgTable(
  "roster",
  {
    teamId: uuid("team_id").notNull(),
    memberId: uuid("member_id").notNull(),
    day: integer("day").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.memberId, table.day] }),
    foreignKey({
      columns: [table.teamId, table.memberId],
      foreignColumns: [members.teamId, members.id],
    }).onDelete("restrict"),
    check("roster_day_valid", sql`${table.day} in (0, 1, 2)`),
    index("roster_team_day").on(table.teamId, table.day),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    evidenceKey: text("evidence_key").notNull().unique(),
    status: paymentEnum("status").notNull().default("PENDING"),
    reviewedBy: text("reviewed_by").references(() => appUsers.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reason: text("reason"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payments_team_created").on(table.teamId, table.createdAt),
    index("payments_status").on(table.status),
  ],
);

export const registrationLimits = pgTable(
  "registration_limits",
  {
    key: text("key").primaryKey(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (table) => [index("registration_limits_window_start").on(table.windowStart)],
);

export const attendanceStatusEnum = pgEnum("attendance_status", [
  "PRESENT",
  "ABSENT",
]);

export const attendance = pgTable(
  "attendance",
  {
    teamId: uuid("team_id").notNull(),
    memberId: uuid("member_id").notNull(),
    day: integer("day").notNull(),
    memberName: text("member_name").notNull(),
    status: attendanceStatusEnum("status"),
    markedBy: text("marked_by").references(() => appUsers.id),
    markedAt: timestamp("marked_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.memberId, table.day] }),
    foreignKey({
      columns: [table.teamId, table.memberId],
      foreignColumns: [members.teamId, members.id],
    }).onDelete("restrict"),
    check("attendance_day_valid", sql`${table.day} in (1, 2)`),
    index("attendance_day_team").on(table.day, table.teamId),
  ],
);

export const eventSettings = pgTable(
  "event_settings",
  {
    id: integer("id").primaryKey().default(1),
    leaderboardPublic: boolean("leaderboard_public").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [check("event_settings_singleton", sql`${table.id} = 1`)],
);

export const rounds = pgTable(
  "rounds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    order: integer("order").notNull(),
    isActive: boolean("is_active").notNull().default(false),
    version: integer("version").notNull().default(1),
    changedBy: text("changed_by").references(() => appUsers.id),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("round_order_unique").on(table.order),
    index("rounds_updated_at").on(table.updatedAt),
    uniqueIndex("only_one_active_round")
      .on(table.isActive)
      .where(sql`${table.isActive} = true`),
  ],
);

export const criteria = pgTable(
  "criteria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    maxScoreHundredths: integer("max_score_hundredths").notNull(),
    order: integer("order").notNull(),
  },
  (table) => [
    unique("criterion_round_identity").on(table.roundId, table.id),
    unique("criteria_order_unique").on(table.roundId, table.order),
    check("criterion_max_positive", sql`${table.maxScoreHundredths} > 0`),
  ],
);

export const judgeAssignments = pgTable(
  "judge_assignments",
  {
    teamId: uuid("team_id")
      .primaryKey()
      .references(() => teams.id, { onDelete: "restrict" }),
    judgeId: text("judge_id")
      .notNull()
      .references(() => appUsers.id, { onDelete: "restrict" }),
    assignedBy: text("assigned_by").references(() => appUsers.id),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("assignments_judge").on(table.judgeId)],
);

export const evaluations = pgTable(
  "evaluations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    judgeId: text("judge_id")
      .notNull()
      .references(() => appUsers.id, { onDelete: "restrict" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "restrict" }),
    version: integer("version").notNull().default(1),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("evaluation_judge_team_round_unique").on(
      table.judgeId,
      table.teamId,
      table.roundId,
    ),
    unique("evaluation_round_identity").on(table.roundId, table.id),
    index("evaluation_round_team").on(table.roundId, table.teamId),
    index("evaluations_updated_at").on(table.updatedAt),
  ],
);

export const criterionScores = pgTable(
  "criterion_scores",
  {
    evaluationId: uuid("evaluation_id").notNull(),
    criterionId: uuid("criterion_id").notNull(),
    roundId: uuid("round_id").notNull(),
    scoreHundredths: integer("score_hundredths").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.evaluationId, table.criterionId] }),
    foreignKey({
      columns: [table.roundId, table.evaluationId],
      foreignColumns: [evaluations.roundId, evaluations.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.roundId, table.criterionId],
      foreignColumns: [criteria.roundId, criteria.id],
    }).onDelete("restrict"),
    check("score_nonnegative", sql`${table.scoreHundredths} >= 0`),
  ],
);
