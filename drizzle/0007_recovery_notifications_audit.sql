CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text,
	"actor_role" text,
	"action" text NOT NULL,
	"resource" text NOT NULL,
	"resource_id" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"transaction_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_actor_valid" CHECK ((("audit_events"."actor_id" is null and "audit_events"."actor_role" is null) or ("audit_events"."actor_id" is not null and "audit_events"."actor_role" is not null and "audit_events"."actor_role" in ('ADMIN', 'JUDGE', 'REP')))),
	CONSTRAINT "audit_action_valid" CHECK ((("audit_events"."action" = 'INSERT' and "audit_events"."before" is null and "audit_events"."after" is not null) or ("audit_events"."action" = 'UPDATE' and "audit_events"."before" is not null and "audit_events"."after" is not null) or ("audit_events"."action" = 'DELETE' and "audit_events"."before" is not null and "audit_events"."after" is null))),
	CONSTRAINT "audit_resource_valid" CHECK (length("audit_events"."resource") > 0 and length("audit_events"."resource_id") > 0 and length("audit_events"."transaction_id") > 0)
);
--> statement-breakpoint
CREATE TABLE "notification_reads" (
	"notification_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_reads_notification_id_user_id_pk" PRIMARY KEY("notification_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"audience" text NOT NULL,
	"team_id" uuid,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"publish_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deadline_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_kind_valid" CHECK ("notifications"."kind" in ('APPROVAL', 'PAYMENT_REJECTION', 'ANNOUNCEMENT', 'DEADLINE')),
	CONSTRAINT "notification_audience_valid" CHECK ("notifications"."audience" in ('ALL', 'ADMIN', 'JUDGE', 'REP')),
	CONSTRAINT "notification_scope_valid" CHECK ((("notifications"."kind" in ('APPROVAL', 'PAYMENT_REJECTION') and "notifications"."team_id" is not null and "notifications"."audience" = 'REP') or ("notifications"."kind" in ('ANNOUNCEMENT', 'DEADLINE') and "notifications"."team_id" is null and "notifications"."created_by" is not null))),
	CONSTRAINT "notification_deadline_valid" CHECK ((("notifications"."kind" = 'DEADLINE' and "notifications"."deadline_at" is not null and "notifications"."deadline_at" > "notifications"."publish_at") or ("notifications"."kind" <> 'DEADLINE' and "notifications"."deadline_at" is null))),
	CONSTRAINT "notification_text_valid" CHECK (length(trim("notifications"."title")) between 1 and 120 and length(trim("notifications"."message")) between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "notification_reads" ADD CONSTRAINT "notification_reads_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_reads" ADD CONSTRAINT "notification_reads_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_created" ON "audit_events" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "audit_events_actor_created" ON "audit_events" USING btree ("actor_id","created_at","id");--> statement-breakpoint
CREATE INDEX "audit_events_resource_created" ON "audit_events" USING btree ("resource","created_at","id");--> statement-breakpoint
CREATE INDEX "audit_events_resource_id_created" ON "audit_events" USING btree ("resource","resource_id","created_at","id");--> statement-breakpoint
CREATE INDEX "audit_events_transaction" ON "audit_events" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "notification_reads_user" ON "notification_reads" USING btree ("user_id","notification_id");--> statement-breakpoint
CREATE INDEX "notifications_publish" ON "notifications" USING btree ("publish_at","id");--> statement-breakpoint
CREATE INDEX "notifications_team_publish" ON "notifications" USING btree ("team_id","publish_at","id");--> statement-breakpoint
CREATE INDEX "notifications_audience_publish" ON "notifications" USING btree ("audience","publish_at","id");
--> statement-breakpoint
-- Generate private team notices transactionally whenever a review actually changes state.
CREATE FUNCTION public.club_wars_notify_team_approval() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO public.notifications (kind, audience, team_id, title, message, created_by)
  VALUES (
    'APPROVAL', 'REP', NEW.id,
    CASE NEW.approval_status
      WHEN 'APPROVED' THEN 'Registration approved'
      ELSE 'Registration rejected'
    END,
    CASE NEW.approval_status
      WHEN 'APPROVED' THEN 'Your club registration was approved. Visit your team dashboard to manage your roster and payment.'
      ELSE 'Your club registration was rejected. Check your registration status for the current review details.'
    END,
    NEW.approval_reviewed_by
  );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER teams_approval_notification
AFTER UPDATE OF approval_status ON public.teams
FOR EACH ROW WHEN (
  OLD.approval_status IS DISTINCT FROM NEW.approval_status
  AND NEW.approval_status IN ('APPROVED', 'REJECTED')
) EXECUTE FUNCTION public.club_wars_notify_team_approval();
--> statement-breakpoint
CREATE FUNCTION public.club_wars_notify_payment_rejection() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO public.notifications (kind, audience, team_id, title, message, created_by)
  VALUES (
    'PAYMENT_REJECTION', 'REP', NEW.team_id,
    'Payment evidence rejected',
    'Your payment evidence was rejected. Visit your club settings to review the current status and submit corrected evidence when available.',
    NEW.reviewed_by
  );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER payments_rejection_notification
AFTER UPDATE OF status ON public.payments
FOR EACH ROW WHEN (
  OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'REJECTED'
) EXECUTE FUNCTION public.club_wars_notify_payment_rejection();
--> statement-breakpoint
-- Audit rows commit or roll back with the underlying event mutations. The
-- runtime role invokes these triggers through its ordinary table operations;
-- it does not receive permissions to insert, update, or delete audit rows.
CREATE FUNCTION public.record_club_wars_audit() RETURNS trigger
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
      allowed_fields := ARRAY['id','role','is_active','created_at','updated_at'];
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
      allowed_fields := ARRAY['id','name','order','is_active','version','changed_by','updated_at'];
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
  IF actor_id_value IS NULL OR actor_role_value IS NULL OR actor_role_value NOT IN ('ADMIN','JUDGE','REP') THEN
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
--> statement-breakpoint
REVOKE ALL ON TABLE public.audit_events FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER audit_app_users AFTER INSERT OR UPDATE OR DELETE ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_teams AFTER INSERT OR UPDATE OR DELETE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_members AFTER INSERT OR UPDATE OR DELETE ON public.members FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_roster AFTER INSERT OR UPDATE OR DELETE ON public.roster FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_payments AFTER INSERT OR UPDATE OR DELETE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_attendance AFTER INSERT OR UPDATE OR DELETE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_event_settings AFTER INSERT OR UPDATE OR DELETE ON public.event_settings FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_rounds AFTER INSERT OR UPDATE OR DELETE ON public.rounds FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_criteria AFTER INSERT OR UPDATE OR DELETE ON public.criteria FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_judge_assignments AFTER INSERT OR UPDATE OR DELETE ON public.judge_assignments FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_evaluations AFTER INSERT OR UPDATE OR DELETE ON public.evaluations FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_criterion_scores AFTER INSERT OR UPDATE OR DELETE ON public.criterion_scores FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
CREATE TRIGGER audit_notifications AFTER INSERT OR UPDATE OR DELETE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.record_club_wars_audit();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.club_wars_notify_team_approval(), public.club_wars_notify_payment_rejection() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON TABLE public.notifications, public.notification_reads FROM PUBLIC;
