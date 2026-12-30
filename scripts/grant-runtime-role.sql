-- Run with the direct migration-owner connection after explicitly creating a
-- dedicated LOGIN role without owner or neon_superuser membership.
-- psql --set=runtime_role=club_wars_runtime --file=scripts/grant-runtime-role.sql
\set ON_ERROR_STOP on
BEGIN;

GRANT CONNECT ON DATABASE :"DBNAME" TO :"runtime_role";
GRANT USAGE ON SCHEMA public TO :"runtime_role";
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM :"runtime_role";

GRANT SELECT, INSERT, UPDATE ON
  public.teams, public.members, public.payments,
  public.registration_limits, public.attendance, public.evaluations,
  public.event_settings TO :"runtime_role";

GRANT DELETE ON public.registration_limits TO :"runtime_role";
REVOKE INSERT ON public.app_users FROM :"runtime_role";
GRANT SELECT ON public.app_users TO :"runtime_role";
GRANT INSERT (id, role, permissions) ON public.app_users TO :"runtime_role";
REVOKE UPDATE ON public.app_users FROM :"runtime_role";
REVOKE UPDATE (id, role, created_at) ON public.app_users FROM :"runtime_role";
GRANT UPDATE (is_active, updated_at, permissions, staff_version) ON public.app_users TO :"runtime_role";

GRANT SELECT, INSERT, DELETE ON
  public.roster, public.criteria, public.criterion_scores,
  public.judge_assignments TO :"runtime_role";

GRANT UPDATE (score_hundredths) ON public.criterion_scores TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rounds TO :"runtime_role";

-- Audit entries are appended exclusively by the migration-owned trigger.
-- Notifications and read receipts are retained; the serving role cannot edit history.
REVOKE ALL ON public.audit_events, public.notifications, public.notification_reads FROM PUBLIC;
REVOKE ALL ON public.audit_events, public.notifications, public.notification_reads FROM :"runtime_role";
GRANT SELECT ON public.audit_events TO :"runtime_role";
GRANT SELECT, INSERT ON public.notifications, public.notification_reads TO :"runtime_role";

-- The runtime reads only the known provider identity fields it needs for
-- authorized staff provisioning/listing. Passwords and sessions stay managed.
GRANT USAGE ON SCHEMA neon_auth TO :"runtime_role";
GRANT SELECT (id, name, email) ON neon_auth."user" TO :"runtime_role";

COMMIT;
