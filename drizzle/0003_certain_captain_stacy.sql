CREATE INDEX "evaluations_updated_at" ON "evaluations" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "rounds_updated_at" ON "rounds" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "teams_updated_at" ON "teams" USING btree ("updated_at");