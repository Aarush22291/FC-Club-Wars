ALTER TABLE "teams" ADD COLUMN "public_changed_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
CREATE FUNCTION public.update_team_public_timestamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW.name, NEW.logo_key, NEW.approval_status, NEW.archived_at)
     IS DISTINCT FROM (OLD.name, OLD.logo_key, OLD.approval_status, OLD.archived_at) THEN
    NEW.public_changed_at := statement_timestamp();
  ELSE
    NEW.public_changed_at := OLD.public_changed_at;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER teams_public_timestamp
BEFORE UPDATE ON public.teams
FOR EACH ROW EXECUTE FUNCTION public.update_team_public_timestamp();
