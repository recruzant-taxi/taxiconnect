-- TaxiConnect RPC privilege hardening (Round 12)
-- Run ONLY after the Round 6b, 7, 8, 9, 10 and 11 migrations.
-- This migration narrows execution of app RPCs to signed-in users.
-- It does not change table data or RLS policies.

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.complete_booking(uuid,double precision,double precision)',
    'public.confirm_drop(uuid,double precision,double precision)',
    'public.edit_booking(uuid,jsonb)',
    'public.save_route_info(uuid,numeric,integer)'
  ]
  loop
    if to_regprocedure(fn) is not null then
      execute format('revoke all on function %s from public', fn);
      if exists (select 1 from pg_roles where rolname = 'anon') then
        execute format('revoke all on function %s from anon', fn);
      end if;
      execute format('grant execute on function %s to authenticated', fn);
    end if;
  end loop;
end $$;

-- Trigger functions are invoked by their triggers; clients do not need direct EXECUTE.
do $$
begin
  if to_regprocedure('public.notify_new_booking()') is not null then
    revoke all on function public.notify_new_booking() from public;
    if exists (select 1 from pg_roles where rolname = 'anon') then
      revoke all on function public.notify_new_booking() from anon;
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      revoke all on function public.notify_new_booking() from authenticated;
    end if;
  end if;

  if to_regprocedure('public.notify_new_availability()') is not null then
    revoke all on function public.notify_new_availability() from public;
    if exists (select 1 from pg_roles where rolname = 'anon') then
      revoke all on function public.notify_new_availability() from anon;
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      revoke all on function public.notify_new_availability() from authenticated;
    end if;
  end if;
end $$;
