CREATE TYPE "public"."attendance_status" AS ENUM('PRESENT', 'ABSENT');--> statement-breakpoint
CREATE TABLE "attendance" (
	"team_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"day" integer NOT NULL,
	"member_name" text NOT NULL,
	"status" "attendance_status",
	"marked_by" text,
	"marked_at" timestamp with time zone,
	CONSTRAINT "attendance_team_id_member_id_day_pk" PRIMARY KEY("team_id","member_id","day"),
	CONSTRAINT "attendance_day_valid" CHECK ("attendance"."day" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"name" text NOT NULL,
	"max_score_hundredths" integer NOT NULL,
	"order" integer NOT NULL,
	CONSTRAINT "criterion_round_identity" UNIQUE("round_id","id"),
	CONSTRAINT "criteria_order_unique" UNIQUE("round_id","order"),
	CONSTRAINT "criterion_max_positive" CHECK ("criteria"."max_score_hundredths" > 0)
);
--> statement-breakpoint
CREATE TABLE "criterion_scores" (
	"evaluation_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"score_hundredths" integer NOT NULL,
	CONSTRAINT "criterion_scores_evaluation_id_criterion_id_pk" PRIMARY KEY("evaluation_id","criterion_id"),
	CONSTRAINT "score_nonnegative" CHECK ("criterion_scores"."score_hundredths" >= 0)
);
--> statement-breakpoint
CREATE TABLE "evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"judge_id" text NOT NULL,
	"team_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluation_judge_team_round_unique" UNIQUE("judge_id","team_id","round_id"),
	CONSTRAINT "evaluation_round_identity" UNIQUE("round_id","id")
);
--> statement-breakpoint
CREATE TABLE "event_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"leaderboard_public" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_settings_singleton" CHECK ("event_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "judge_assignments" (
	"team_id" uuid PRIMARY KEY NOT NULL,
	"judge_id" text NOT NULL,
	"assigned_by" text,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"order" integer NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"changed_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_marked_by_app_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_team_id_member_id_members_team_id_id_fk" FOREIGN KEY ("team_id","member_id") REFERENCES "public"."members"("team_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_scores" ADD CONSTRAINT "criterion_scores_round_id_evaluation_id_evaluations_round_id_id_fk" FOREIGN KEY ("round_id","evaluation_id") REFERENCES "public"."evaluations"("round_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterion_scores" ADD CONSTRAINT "criterion_scores_round_id_criterion_id_criteria_round_id_id_fk" FOREIGN KEY ("round_id","criterion_id") REFERENCES "public"."criteria"("round_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_judge_id_app_users_id_fk" FOREIGN KEY ("judge_id") REFERENCES "public"."app_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_judge_id_app_users_id_fk" FOREIGN KEY ("judge_id") REFERENCES "public"."app_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_assigned_by_app_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_changed_by_app_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_day_team" ON "attendance" USING btree ("day","team_id");--> statement-breakpoint
CREATE INDEX "evaluation_round_team" ON "evaluations" USING btree ("round_id","team_id");--> statement-breakpoint
CREATE INDEX "assignments_judge" ON "judge_assignments" USING btree ("judge_id");--> statement-breakpoint
CREATE UNIQUE INDEX "round_order_unique" ON "rounds" USING btree ("order");--> statement-breakpoint
CREATE UNIQUE INDEX "only_one_active_round" ON "rounds" USING btree ("is_active") WHERE "rounds"."is_active" = true;--> statement-breakpoint
INSERT INTO "event_settings" ("id", "leaderboard_public") VALUES (1, false) ON CONFLICT ("id") DO NOTHING;
