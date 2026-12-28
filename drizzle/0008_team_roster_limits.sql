-- Validate final membership, not intermediate rows during an atomic replacement.
-- Stop on conflicting legacy rosters. Never choose which people to remove.
LOCK TABLE public.teams, public.roster IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
CREATE FUNCTION public.check_team_roster(target uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  locked boolean;
  fixed_count integer;
  variable_count integer;
  total_count integer;
BEGIN
  SELECT constants_locked INTO locked FROM public.teams
    WHERE id = target FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT count(*) FILTER (WHERE day = 0),
         count(DISTINCT member_id) FILTER (WHERE day <> 0),
         count(DISTINCT member_id)
    INTO fixed_count, variable_count, total_count
    FROM public.roster WHERE team_id = target;

  IF fixed_count <> (CASE WHEN locked THEN 4 ELSE 0 END)
     OR variable_count > 4
     OR total_count <> fixed_count + variable_count THEN
    RAISE EXCEPTION 'Invalid two-day roster for team %', target
      USING ERRCODE = '23514', CONSTRAINT = 'team_roster_limits';
  END IF;
END;
$$;
--> statement-breakpoint
SELECT public.check_team_roster(id) FROM public.teams;
--> statement-breakpoint
CREATE FUNCTION public.enforce_team_roster() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME = 'teams' THEN
    PERFORM public.check_team_roster(NEW.id);
  ELSE
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.team_id <> NEW.team_id) THEN
      PERFORM public.check_team_roster(OLD.team_id);
    END IF;
    IF TG_OP <> 'DELETE' THEN
      PERFORM public.check_team_roster(NEW.team_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.check_team_roster(uuid), public.enforce_team_roster() FROM PUBLIC;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER team_roster_limits
AFTER INSERT OR UPDATE OR DELETE ON public.roster
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION public.enforce_team_roster();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER team_constant_lock
AFTER INSERT OR UPDATE OF constants_locked ON public.teams
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION public.enforce_team_roster();
