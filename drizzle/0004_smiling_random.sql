ALTER TABLE "app_users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "member_team_name_unique" ON "members" USING btree ("team_id",lower("name"));--> statement-breakpoint
CREATE INDEX "registration_limits_window_start" ON "registration_limits" USING btree ("window_start");--> statement-breakpoint
CREATE POLICY "app_users_read" ON "app_users" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
CREATE POLICY "app_users_register" ON "app_users" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("app_users"."role" in ('REP', 'JUDGE') and "app_users"."is_active" = true);--> statement-breakpoint
CREATE POLICY "app_users_activity" ON "app_users" AS PERMISSIVE FOR UPDATE TO public USING (true) WITH CHECK (true);