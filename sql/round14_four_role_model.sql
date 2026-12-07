-- TaxiConnect Round 14: canonical four-role model.
-- Run AFTER the already-applied Round 6b-13 migrations. Review a fresh backup before production.
-- App roles: driver, operator, agency, admin. Old agent/owner accounts become agency.
do $$
declare
  role_type regtype;
  has_agent boolean;
  has_agency boolean;
begin
  select to_regtype('public.user_role') into role_type;
  if role_type is not null then
    select exists (
      select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid
      where t.oid=role_type and e.enumlabel='agent'
    ) into has_agent;
    select exists (
      select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid
      where t.oid=role_type and e.enumlabel='agency'
    ) into has_agency;
    if has_agent and not has_agency then
      execute 'alter type public.user_role rename value ''agent'' to ''agency''';
    end if;
  end if;
end $$;

-- Normalize legacy profile roles. Cast through text so this works whether role is enum or text.
update public.profiles
set role = 'agency'
where role::text in ('agent', 'owner');

-- Only regular roles are clients. Admin is deliberately excluded from marketplace actions.
create or replace function public.is_client()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role::text in ('driver', 'operator', 'agency')
      and not coalesce(p.is_blocked, false)
  );
$$;

-- Ensure helper execution is not public/anonymous.
revoke all on function public.is_client() from public, anon;
grant execute on function public.is_client() to authenticated, service_role;

-- Guard direct inserts as well as UI: admin cannot create marketplace posts.
create or replace function public.tc_guard_marketplace_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_blocked boolean;
  actor_kyc text;
  owner_column uuid;
begin
  if actor is null then
    raise exception 'Login required.';
  end if;

  select p.role::text, coalesce(p.is_blocked, false), p.kyc_status::text
    into actor_role, actor_blocked, actor_kyc
  from public.profiles p
  where p.id = actor;

  if actor_role is null then
    raise exception 'Profile not found.';
  end if;
  if actor_role = 'admin' then
    raise exception 'Admin accounts cannot post or accept marketplace listings.';
  end if;
  if actor_role not in ('driver', 'operator', 'agency') then
    raise exception 'Unsupported account role.';
  end if;
  if actor_blocked then
    raise exception 'Blocked accounts cannot use the marketplace.';
  end if;
  if actor_kyc is distinct from 'approved' then
    raise exception 'KYC approval is required.';
  end if;

  if TG_TABLE_NAME = 'bookings' then
    if (to_jsonb(NEW)->>'agent_id')::uuid is distinct from actor then
      raise exception 'Booking owner must be the signed-in user.';
    end if;
  elsif TG_TABLE_NAME = 'vehicles' then
    if (to_jsonb(NEW)->>'owner_id')::uuid is distinct from actor then
      raise exception 'Vehicle owner must be the signed-in user.';
    end if;
  elsif TG_TABLE_NAME = 'vehicle_availability' then
    if (to_jsonb(NEW)->>'driver_id')::uuid is distinct from actor then
      raise exception 'Availability owner must be the signed-in user.';
    end if;
  elsif TG_TABLE_NAME = 'booking_requests' then
    if (to_jsonb(NEW)->>'driver_id')::uuid is distinct from actor then
      raise exception 'Booking request must belong to the signed-in user.';
    end if;
  end if;
  return NEW;
end $$;

drop trigger if exists tc_guard_booking_insert on public.bookings;
create trigger tc_guard_booking_insert
before insert on public.bookings
for each row execute function public.tc_guard_marketplace_insert();

drop trigger if exists tc_guard_vehicle_insert on public.vehicles;
create trigger tc_guard_vehicle_insert
before insert on public.vehicles
for each row execute function public.tc_guard_marketplace_insert();

drop trigger if exists tc_guard_availability_insert on public.vehicle_availability;
create trigger tc_guard_availability_insert
before insert on public.vehicle_availability
for each row execute function public.tc_guard_marketplace_insert();

revoke all on function public.tc_guard_marketplace_insert() from public, anon, authenticated;
grant execute on function public.tc_guard_marketplace_insert() to service_role;

-- NOTE: PostgreSQL enum labels cannot be removed safely while dependencies exist.
-- Legacy enum label 'owner' may remain in the type, but it is no longer used by profiles or signup UI.

-- Admin cannot accept a booking by creating a booking request.
drop trigger if exists tc_guard_booking_request_insert on public.booking_requests;
create trigger tc_guard_booking_request_insert
before insert on public.booking_requests
for each row execute function public.tc_guard_marketplace_insert();

-- Admin cannot assign a marketplace booking through a direct update/RPC.
create or replace function public.tc_guard_booking_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role text;
begin
  if new.assigned_driver_id is distinct from old.assigned_driver_id then
    select p.role::text into actor_role
    from public.profiles p where p.id = auth.uid();
    if actor_role is null or actor_role = 'admin' then
      raise exception 'Admin accounts cannot accept or assign marketplace bookings.';
    end if;
    if actor_role not in ('driver', 'operator', 'agency') then
      raise exception 'Unsupported account role.';
    end if;
  end if;
  return NEW;
end $$;

drop trigger if exists tc_guard_booking_assignment on public.bookings;
create trigger tc_guard_booking_assignment
before update of assigned_driver_id on public.bookings
for each row execute function public.tc_guard_booking_assignment();

revoke all on function public.tc_guard_booking_assignment() from public, anon, authenticated;
grant execute on function public.tc_guard_booking_assignment() to service_role;
