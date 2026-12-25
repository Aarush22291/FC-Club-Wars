ALTER TABLE "criterion_scores" ADD COLUMN "max_score_hundredths" integer;--> statement-breakpoint
UPDATE "criterion_scores" s SET "max_score_hundredths" = c."max_score_hundredths"
FROM "criteria" c WHERE s."round_id" = c."round_id" AND s."criterion_id" = c."id";--> statement-breakpoint
ALTER TABLE "criterion_scores" ALTER COLUMN "max_score_hundredths" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criterion_round_identity_maximum" UNIQUE("round_id","id","max_score_hundredths");--> statement-breakpoint
ALTER TABLE "criterion_scores" ADD CONSTRAINT "score_criterion_maximum_fk" FOREIGN KEY ("round_id","criterion_id","max_score_hundredths") REFERENCES "public"."criteria"("round_id","id","max_score_hundredths") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "criterion_scores" DROP CONSTRAINT "criterion_scores_round_id_criterion_id_criteria_round_id_id_fk";--> statement-breakpoint
CREATE INDEX "app_users_role_active" ON "app_users" USING btree ("role","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "criteria_round_name_unique" ON "criteria" USING btree ("round_id",lower("name"));--> statement-breakpoint
CREATE INDEX "evaluations_team" ON "evaluations" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_one_current_per_team" ON "payments" USING btree ("team_id") WHERE "payments"."status" in ('PENDING', 'VERIFIED');--> statement-breakpoint
CREATE INDEX "teams_approval_status" ON "teams" USING btree ("approval_status");--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_order_positive" CHECK ("criteria"."order" > 0);--> statement-breakpoint
ALTER TABLE "criterion_scores" ADD CONSTRAINT "score_within_maximum" CHECK ("criterion_scores"."score_hundredths" <= "criterion_scores"."max_score_hundredths");--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_version_positive" CHECK ("evaluations"."version" >= 1);--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_version_positive" CHECK ("members"."version" >= 1);--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_version_positive" CHECK ("payments"."version" >= 1);--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_order_positive" CHECK ("rounds"."order" > 0);--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_version_positive" CHECK ("rounds"."version" >= 1);--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_version_positive" CHECK ("teams"."version" >= 1);
