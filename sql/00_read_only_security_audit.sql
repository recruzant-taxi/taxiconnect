-- TaxiConnect read-only Supabase security audit
-- Run this first in Supabase SQL Editor. It does NOT change data, policies, grants or schema.
-- Save/export the result of each query so missing RLS coverage can be reviewed safely.

-- 1) Public tables/partitions and whether Row Level Security is enabled or forced.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  c.relkind as relation_kind
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage')
  and c.relkind in ('r', 'p')
order by n.nspname, c.relname;

-- 2) Every policy, including command, roles, USING and WITH CHECK expressions.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;

-- 3) Grants on public tables and views (look for anon/PUBLIC write access).
select table_schema, table_name, grantee, privilege_type
from information_schema.table_privileges
where table_schema in ('public', 'storage')
order by table_schema, table_name, grantee, privilege_type;

-- 4) Security-definer functions and their configured search_path.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  pg_get_userbyid(p.proowner) as owner,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'storage')
  and p.prosecdef
order by n.nspname, p.proname;

-- 5) Views and whether security_invoker is enabled (where supported by this PostgreSQL version).
select
  schemaname,
  viewname,
  coalesce((select option_value
            from pg_options_to_table(c.reloptions)
            where option_name = 'security_invoker'), 'false') as security_invoker
from pg_views v
join pg_namespace n on n.nspname = v.schemaname
join pg_class c on c.relnamespace = n.oid and c.relname = v.viewname
where v.schemaname = 'public'
order by v.viewname;

-- 6) Storage buckets and their configured upload restrictions.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by id;
