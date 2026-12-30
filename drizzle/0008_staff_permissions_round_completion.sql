ALTER TYPE "public"."app_role" ADD VALUE 'STAFF';--> statement-breakpoint
ALTER TABLE "audit_events" DROP CONSTRAINT "audit_actor_valid";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notification_audience_valid";--> statement-breakpoint
ALTER TABLE "app_users" ADD COLUMN "permissions" text[] DEFAULT ARRAY[]::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "app_users" ADD COLUMN "staff_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "incomplete_close_reason" text;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "incomplete_close_missing_count" integer;--> statement-breakpoint
ALTER TABLE "app_users" ADD CONSTRAINT "staff_permissions_valid" CHECK ("app_users"."permissions" <@ ARRAY['PAYMENTS','ATTENDANCE','JUDGING']::text[] and ( "app_users"."role"::text = 'STAFF' or cardinality("app_users"."permissions") = 0) and "app_users"."staff_version" >= 1);--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_actor_valid" CHECK ((("audit_events"."actor_id" is null and "audit_events"."actor_role" is null) or ("audit_events"."actor_id" is not null and "audit_events"."actor_role" is not null and "audit_events"."actor_role" in ('ADMIN', 'JUDGE', 'REP', 'STAFF'))));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notification_audience_valid" CHECK ("notifications"."audience" in ('ALL', 'ADMIN', 'JUDGE', 'REP', 'STAFF'));--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "round_incomplete_close_valid" CHECK (("rounds"."incomplete_close_reason" is null and "rounds"."incomplete_close_missing_count" is null) or ("rounds"."incomplete_close_reason" is not null and length(trim("rounds"."incomplete_close_reason")) between 1 and 500 and "rounds"."incomplete_close_missing_count" is not null and "rounds"."incomplete_close_missing_count" > 0 and not "rounds"."is_active"));--> statement-breakpoint
ALTER POLICY "app_users_register" ON "app_users" TO public WITH CHECK ("app_users"."role"::text in ('REP', 'JUDGE', 'STAFF') and "app_users"."is_active" = true);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.record_club_wars_audit() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  previous_row jsonb;
  current_row jsonb;
  identity_row jsonb;
  previous_values jsonb;
  current_values jsonb;
  allowed_fields text[];
  resource_key text;
  actor_id_value text := nullif(current_setting('club_wars.actor_id', true), '');
  actor_role_value text := nullif(current_setting('club_wars.actor_role', true), '');
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' THEN
    RAISE EXCEPTION 'Unexpected audit trigger schema';
  END IF;

  IF TG_OP <> 'INSERT' THEN
    previous_row := to_jsonb(OLD);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    current_row := to_jsonb(NEW);
  END IF;
  IF TG_OP = 'UPDATE' AND previous_row IS NOT DISTINCT FROM current_row THEN
    RETURN NEW;
  END IF;

  identity_row := coalesce(current_row, previous_row);
  -- Explicit allowlists protect new or sensitive columns by default. Never
  -- audit managed Auth tables, credentials, storage keys, or payment files.
  CASE TG_TABLE_NAME
    WHEN 'app_users' THEN
      allowed_fields := ARRAY['id','role','is_active','permissions','staff_version','created_at','updated_at'];
      resource_key := identity_row->>'id';
    WHEN 'teams' THEN
      allowed_fields := ARRAY['id','name','representative_id','approval_status','approval_reason','approval_reviewed_by','approval_reviewed_at','constants_locked','attendance_day_1_locked','attendance_day_2_locked','archived_at','public_changed_at','version','created_at','updated_at'];
      resource_key := identity_row->>'id';
    WHEN 'members' THEN
      allowed_fields := ARRAY['id','team_id','name','version','created_at','updated_at'];
      resource_key := identity_row->>'id';
    WHEN 'roster' THEN
      allowed_fields := ARRAY['team_id','member_id','day'];
      resource_key := concat_ws(':', identity_row->>'team_id', identity_row->>'member_id', identity_row->>'day');
    WHEN 'payments' THEN
      allowed_fields := ARRAY['id','team_id','status','reviewed_by','reviewed_at','reason','version','created_at'];
      resource_key := identity_row->>'id';
    WHEN 'attendance' THEN
      allowed_fields := ARRAY['team_id','member_id','day','member_name','status','marked_by','marked_at'];
      resource_key := concat_ws(':', identity_row->>'team_id', identity_row->>'member_id', identity_row->>'day');
    WHEN 'event_settings' THEN
      allowed_fields := ARRAY['id','leaderboard_public','updated_at'];
      resource_key := identity_row->>'id';
    WHEN 'rounds' THEN
      allowed_fields := ARRAY['id','name','order','is_active','version','changed_by','updated_at','incomplete_close_reason','incomplete_close_missing_count'];
      resource_key := identity_row->>'id';
    WHEN 'criteria' THEN
      allowed_fields := ARRAY['id','round_id','name','max_score_hundredths','order'];
      resource_key := identity_row->>'id';
    WHEN 'judge_assignments' THEN
      allowed_fields := ARRAY['team_id','judge_id','assigned_by','assigned_at'];
      resource_key := identity_row->>'team_id';
    WHEN 'evaluations' THEN
      allowed_fields := ARRAY['id','judge_id','team_id','round_id','version','submitted_at','updated_at'];
      resource_key := identity_row->>'id';
    WHEN 'criterion_scores' THEN
      allowed_fields := ARRAY['evaluation_id','criterion_id','round_id','score_hundredths','max_score_hundredths'];
      resource_key := concat_ws(':', identity_row->>'evaluation_id', identity_row->>'criterion_id');
    WHEN 'notifications' THEN
      allowed_fields := ARRAY['id','kind','audience','team_id','title','message','publish_at','deadline_at','created_by','created_at'];
      resource_key := identity_row->>'id';
    ELSE
      RAISE EXCEPTION 'Unexpected audit trigger resource';
  END CASE;

  -- Keep SQL NULL for the missing side of insert/delete, while preserving JSON
  -- nulls for nullable attributes on rows that exist.
  IF previous_row IS NOT NULL THEN
    SELECT coalesce(jsonb_object_agg(entry.key, entry.value), '{}'::jsonb)
      INTO previous_values
      FROM jsonb_each(previous_row) AS entry
      WHERE entry.key = ANY(allowed_fields);
    IF TG_TABLE_NAME = 'teams' THEN
      previous_values := previous_values || jsonb_build_object('has_logo', previous_row->>'logo_key' IS NOT NULL);
    ELSIF TG_TABLE_NAME = 'payments' THEN
      previous_values := previous_values || jsonb_build_object('has_evidence', previous_row->>'evidence_key' IS NOT NULL);
    END IF;
  END IF;
  IF current_row IS NOT NULL THEN
    SELECT coalesce(jsonb_object_agg(entry.key, entry.value), '{}'::jsonb)
      INTO current_values
      FROM jsonb_each(current_row) AS entry
      WHERE entry.key = ANY(allowed_fields);
    IF TG_TABLE_NAME = 'teams' THEN
      current_values := current_values || jsonb_build_object('has_logo', current_row->>'logo_key' IS NOT NULL);
      IF TG_OP = 'UPDATE' AND (previous_row->'logo_key') IS DISTINCT FROM (current_row->'logo_key') THEN
        current_values := current_values || jsonb_build_object('logo_changed', true);
      END IF;
    ELSIF TG_TABLE_NAME = 'payments' THEN
      current_values := current_values || jsonb_build_object('has_evidence', current_row->>'evidence_key' IS NOT NULL);
    END IF;
  END IF;

  -- Direct maintenance transactions without application context retain their
  -- history and have no claimed application actor.
  IF actor_id_value IS NULL OR actor_role_value IS NULL OR actor_role_value NOT IN ('ADMIN','JUDGE','REP','STAFF') THEN
    actor_id_value := NULL;
    actor_role_value := NULL;
  END IF;

  INSERT INTO public.audit_events(actor_id, actor_role, action, resource, resource_id, "before", "after", transaction_id, created_at)
  VALUES (actor_id_value, actor_role_value, TG_OP, TG_TABLE_NAME, resource_key, previous_values, current_values, pg_current_xact_id()::text, clock_timestamp());

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_club_wars_audit() FROM PUBLIC;
