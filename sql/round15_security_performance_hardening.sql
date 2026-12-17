-- TaxiConnect Round 15: targeted security hardening for findings from the read-only audit.
-- Review a fresh database backup before applying. Run once in Supabase SQL Editor.
-- This migration does not delete application data or change existing business tables' data.

-- 1) A blocked account must never pass the privileged admin RPC guard.
create or replace function public.tc_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role::text = 'admin'
      and coalesce(p.is_blocked, false) = false
  );
$$;

-- 2) Protect sensitive profile fields for every authenticated non-admin account.
-- Keep user-editable fields (full_name, city, company_name, kyc_doc_urls) editable.
-- Phone can be set initially, but cannot be replaced directly after it is set.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Preserve trusted SECURITY DEFINER workflows (e.g. ratings aggregation and admin approval).
  -- Direct PostgREST calls execute as authenticated/anon and are guarded here.
  if current_user in ('authenticated', 'anon') and auth.uid() is not null and not public.is_admin() then
    if new.id is distinct from old.id
       or (new.phone is distinct from old.phone and old.phone is not null)
       or new.role is distinct from old.role
       or new.kyc_status is distinct from old.kyc_status
       or new.is_blocked is distinct from old.is_blocked
       or new.strikes is distinct from old.strikes
       or new.rating_avg is distinct from old.rating_avg
       or new.rating_count is distinct from old.rating_count
       or new.payout_change_count is distinct from old.payout_change_count
       or new.created_at is distinct from old.created_at then
      raise exception 'Role, phone, KYC, rating, block and system fields can only be changed through authorized workflows.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- 3) Remove unnecessary direct table/column privileges from anon and authenticated.
-- Authenticated users retain SELECT/UPDATE, subject to existing RLS and trigger protections.
-- Profile creation is expected to happen through the existing auth signup trigger.
do $$
declare
  cols text;
begin
  select string_agg(format('%I', a.attname), ', ' order by a.attnum)
    into cols
  from pg_attribute a
  where a.attrelid = 'public.profiles'::regclass
    and a.attnum > 0
    and not a.attisdropped;
  if cols is not null then
    execute format('revoke all privileges (%s) on table public.profiles from public, anon, authenticated', cols);
  end if;
end;
$$;
revoke all privileges on table public.profiles from public, anon, authenticated;
grant select, update on table public.profiles to authenticated;

-- 4) Shared, atomic per-user API rate limits. One row per user/action keeps storage bounded.
create table if not exists public.api_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (user_id, action)
);
alter table public.api_rate_limits enable row level security;
revoke all privileges on table public.api_rate_limits from public, anon, authenticated;
grant all privileges on table public.api_rate_limits to service_role;

create or replace function public.tc_consume_api_rate_limit(
  p_user_id uuid,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required.';
  end if;
  if p_user_id is null
     or p_action not in ('document_extract', 'geocode', 'places', 'route_km', 'subscription_create', 'subscription_verify')
     or p_limit is null or p_limit < 1 or p_limit > 300
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'Invalid rate limit arguments.';
  end if;

  v_window := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  insert into public.api_rate_limits (user_id, action, window_started_at, request_count)
  values (p_user_id, p_action, v_window, 1)
  on conflict (user_id, action) do update
    set window_started_at = case
          when public.api_rate_limits.window_started_at < excluded.window_started_at then excluded.window_started_at
          else public.api_rate_limits.window_started_at
        end,
        request_count = case
          when public.api_rate_limits.window_started_at < excluded.window_started_at then 1
          else public.api_rate_limits.request_count + 1
        end
  returning request_count into v_count;

  return v_count <= p_limit;
end;
$$;
revoke all on function public.tc_consume_api_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.tc_consume_api_rate_limit(uuid, text, integer, integer) to service_role;

-- 4b) Apply upload limits that match the existing application upload validation.
-- These settings constrain new uploads; they do not delete or rewrite existing files.
update storage.buckets
   set file_size_limit = 8 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
 where id = 'invoice-docs';
update storage.buckets
   set file_size_limit = 5 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
 where id in ('kyc-docs', 'rc-photos', 'vehicle-docs');
update storage.buckets
   set file_size_limit = 8 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg']
 where id = 'payment-proofs';
update storage.buckets
   set file_size_limit = 5 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'qr-codes';

-- 5) Do not allow booking parties to force-release a held payment.
-- A force release is an explicit admin override, still limited to completed mock bookings,
-- and is written to the existing admin audit log.
create or replace function public.mock_release(
  p_booking uuid,
  p_force boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings%rowtype;
  me uuid := auth.uid();
  admin_override boolean := false;
  n integer;
begin
  if me is null then
    raise exception 'Please log in.';
  end if;

  admin_override := coalesce(p_force, false) and public.is_admin();
  if coalesce(p_force, false) and not admin_override then
    raise exception 'Only an active admin can force-release a payment.';
  end if;

  select * into b
  from public.bookings
  where id = p_booking
  for update;
  if not found then
    raise exception 'Booking not found.';
  end if;
  if b.status <> 'completed' then
    raise exception 'The payment is released only after the trip is completed.';
  end if;
  if not admin_override
     and me is distinct from b.agent_id
     and me is distinct from b.assigned_driver_id then
    raise exception 'You are not a party to this booking.';
  end if;
  if not admin_override and (
    b.release_after is null or b.release_after > now() or coalesce(b.payment_hold, false)
  ) then
    raise exception 'It is not time to release yet.';
  end if;

  update public.booking_payments
     set status = 'released', released_at = now()
   where booking_id = p_booking
     and status = 'paid_held'
     and provider = 'mock';
  get diagnostics n = row_count;

  if admin_override and n > 0 then
    perform public.tc_audit(
      'mock_force_release',
      b.agent_id,
      jsonb_build_object('booking', p_booking, 'released_count', n, 'reason', 'Admin override')
    );
  end if;

  return jsonb_build_object('released', n > 0, 'count', n);
end;
$$;
revoke all on function public.mock_release(uuid, boolean) from public, anon;
grant execute on function public.mock_release(uuid, boolean) to authenticated;

-- 6) Preserve the scheduler-only release path.
revoke all on function public.release_due_payments() from public, anon, authenticated;
grant execute on function public.release_due_payments() to service_role;
