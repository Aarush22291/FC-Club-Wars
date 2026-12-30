import type { Pool } from "pg";

const ephemeralOrReplaceable = new Set([
  "registration_limits",
  "roster",
  "criteria",
  "criterion_scores",
  "judge_assignments",
  "rounds",
]);
export async function assertRuntimePrivileges(pool: Pool) {
  const {
    rows: [access],
  } = await pool.query<{
    schemaCreate: boolean;
    authSchemaCreate: boolean;
    rowSecurity: boolean;
    insertPolicy: boolean;
    privilegedColumns: boolean;
    authIdentityRead: boolean;
    authExcess: boolean;
  }>(`select
    has_schema_privilege(current_user, 'public', 'CREATE') as "schemaCreate",
    has_schema_privilege(current_user, 'neon_auth', 'CREATE') as "authSchemaCreate",
    row_security_active('public.app_users') as "rowSecurity",
    ((select count(*) from pg_policy where polrelid='public.app_users'::regclass and polcmd in ('a','*')) = 1
      and exists(select 1 from pg_policy where polrelid='public.app_users'::regclass and polname='app_users_register' and polcmd='a' and polwithcheck is not null)) as "insertPolicy",
    (has_column_privilege(current_user, 'public.app_users', 'role', 'UPDATE')
      or has_column_privilege(current_user, 'public.app_users', 'id', 'UPDATE')
      or has_column_privilege(current_user, 'public.app_users', 'created_at', 'UPDATE')
      or has_column_privilege(current_user, 'public.app_users', 'is_active', 'INSERT')
      or has_column_privilege(current_user, 'public.app_users', 'created_at', 'INSERT')
      or has_column_privilege(current_user, 'public.app_users', 'updated_at', 'INSERT')
      or has_column_privilege(current_user, 'public.app_users', 'staff_version', 'INSERT')
      or not has_column_privilege(current_user, 'public.app_users', 'permissions', 'INSERT')
      or not has_column_privilege(current_user, 'public.app_users', 'permissions', 'UPDATE')
      or not has_column_privilege(current_user, 'public.app_users', 'staff_version', 'UPDATE')) as "privilegedColumns",
    (has_column_privilege(current_user, 'neon_auth."user"', 'id', 'SELECT')
      and has_column_privilege(current_user, 'neon_auth."user"', 'name', 'SELECT')
      and has_column_privilege(current_user, 'neon_auth."user"', 'email', 'SELECT')) as "authIdentityRead",
    exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='neon_auth' and c.relkind in ('r','p','v','m','f') and (
        has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')
        or has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER')
        or (c.relname <> 'user' and has_any_column_privilege(current_user,c.oid,'SELECT'))
        or (c.relname = 'user' and exists(select 1 from pg_attribute a where a.attrelid=c.oid
          and a.attnum > 0 and not a.attisdropped and a.attname not in ('id','name','email')
          and has_column_privilege(current_user,c.oid,a.attnum,'SELECT')))
      )) as "authExcess"`);
  if (
    !access.authIdentityRead ||
    !access.rowSecurity ||
    !access.insertPolicy ||
    access.schemaCreate ||
    access.authSchemaCreate ||
    access.privilegedColumns ||
    access.authExcess
  ) {
    throw new Error(
      "Runtime database role has missing identity/RLS protection or excessive privileges.",
    );
  }
  const {
    rows: [history],
  } = await pool.query<{
    readable: boolean;
    notificationInsert: boolean;
    forbidden: boolean;
  }>(`
    select
      (has_table_privilege(current_user, 'public.audit_events', 'SELECT')
       and has_table_privilege(current_user, 'public.notifications', 'SELECT')
       and has_table_privilege(current_user, 'public.notification_reads', 'SELECT')) as readable,
      (has_table_privilege(current_user, 'public.notifications', 'INSERT')
       and has_table_privilege(current_user, 'public.notification_reads', 'INSERT')) as "notificationInsert",
      (has_any_column_privilege(current_user, 'public.audit_events', 'INSERT,UPDATE,REFERENCES')
       or has_table_privilege(current_user, 'public.audit_events', 'DELETE,TRUNCATE,TRIGGER')
       or has_any_column_privilege(current_user, 'public.notifications', 'UPDATE,REFERENCES')
       or has_any_column_privilege(current_user, 'public.notification_reads', 'UPDATE,REFERENCES')
       or has_table_privilege(current_user, 'public.notifications', 'DELETE,TRUNCATE,TRIGGER')
       or has_table_privilege(current_user, 'public.notification_reads', 'DELETE,TRUNCATE,TRIGGER')) as forbidden
  `);
  if (!history.readable || !history.notificationInsert || history.forbidden)
    throw new Error(
      "Runtime database role has missing notification access or excessive history privileges.",
    );
  const { rows } = await pool.query<{
    table: string;
    canDelete: boolean;
    canTruncate: boolean;
  }>(`
    select c.relname as "table", has_table_privilege(current_user,c.oid,'DELETE') as "canDelete",
      has_table_privilege(current_user,c.oid,'TRUNCATE') as "canTruncate"
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
  `);
  if (
    rows.some(
      (row) =>
        row.canTruncate ||
        row.canDelete !== ephemeralOrReplaceable.has(row.table),
    )
  ) {
    throw new Error(
      "Runtime database role has missing or excessive DELETE/TRUNCATE privileges.",
    );
  }
}
