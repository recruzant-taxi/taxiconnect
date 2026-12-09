-- Round 7: booking complete hone ka flow (driver confirm, hold, drop location check) + speed ke indexes.
-- Supabase > SQL Editor me chalayein. Pehle round6b ki SQL chal chuki honi chahiye. Dobara chalane se nuksaan nahi.

-- 1) Naye columns ---------------------------------------------------------------------------
alter table bookings add column if not exists completed_by uuid;
alter table bookings add column if not exists completed_at timestamptz;
alter table bookings add column if not exists driver_confirmed_at timestamptz;
alter table bookings add column if not exists payment_hold boolean not null default false;
alter table bookings add column if not exists hold_until timestamptz;      -- hold me driver ke jawab ki last date
alter table bookings add column if not exists release_after timestamptz;   -- is time ke baad commission release ho sakti hai
alter table bookings add column if not exists drop_distance_km numeric;    -- driver ki location drop shehar se kitni door thi
alter table bookings add column if not exists drop_verified boolean;

create or replace function tc_haversine_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision language sql immutable as $$
  select 6371 * 2 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)
  )))
$$;

-- 2) Trip poori karna -----------------------------------------------------------------------
-- Driver kare: seedha confirm, commission 24 ghante baad release hone layak (agar dispute na ho).
-- Agent kare: driver ne drop confirm nahi kiya, isliye commission HOLD (48 ghante me driver jawab de).
create or replace function complete_booking(p_booking uuid, p_lat double precision default null, p_lon double precision default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b bookings%rowtype;
  me uuid := auth.uid();
  is_driver boolean;
  dist double precision;
  ver boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found.'; end if;
  if me is null or (me <> b.agent_id and me is distinct from b.assigned_driver_id) then
    raise exception 'You cannot complete this booking.';
  end if;
  if b.status <> 'started' then
    raise exception 'The trip has not started or is already completed.';
  end if;

  is_driver := (me = b.assigned_driver_id);
  if is_driver and p_lat is not null and p_lon is not null and b.to_lat is not null and b.to_lon is not null then
    dist := tc_haversine_km(p_lat, p_lon, b.to_lat, b.to_lon);
    ver := dist <= 30;
  end if;

  -- Purana status function hi status badalta hai, taaki rating, commission wagairah pehle jaise chalein
  perform set_booking_status(p_booking => p_booking, p_status => 'completed');

  if is_driver then
    update bookings set completed_by = me, completed_at = now(), driver_confirmed_at = now(),
      payment_hold = false, hold_until = null, release_after = now() + interval '24 hours',
      drop_distance_km = dist, drop_verified = ver
    where id = p_booking;
    begin
      insert into user_notifications (user_id, kind, title, body, link)
      values (b.agent_id, 'booking_update', 'The driver marked the trip complete',
              b.from_city || ' → ' || b.to_city || ' (TC' || coalesce(b.booking_no::text, '') || ')', '/bookings/' || b.id);
    exception when others then null;
    end;
  else
    update bookings set completed_by = me, completed_at = now(), driver_confirmed_at = null,
      payment_hold = true, hold_until = now() + interval '48 hours', release_after = null
    where id = p_booking;
    begin
      insert into user_notifications (user_id, kind, title, body, link)
      values (b.assigned_driver_id, 'booking_update', 'The agent marked the trip complete, please confirm the drop',
              b.from_city || ' → ' || b.to_city || ' (TC' || coalesce(b.booking_no::text, '') || ')', '/bookings/' || b.id);
    exception when others then null;
    end;
  end if;

  return jsonb_build_object('hold', not is_driver, 'drop_verified', ver, 'distance_km', dist);
end $$;

-- 3) Agent ne pehle poori mark ki thi, ab driver drop confirm karta hai -----------------------
create or replace function confirm_drop(p_booking uuid, p_lat double precision default null, p_lon double precision default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b bookings%rowtype;
  me uuid := auth.uid();
  dist double precision;
  ver boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found.'; end if;
  if me is null or me is distinct from b.assigned_driver_id then
    raise exception 'Only the assigned driver can confirm the drop.';
  end if;
  if b.status <> 'completed' or not b.payment_hold then
    raise exception 'This booking does not need a drop confirmation.';
  end if;
  if p_lat is not null and p_lon is not null and b.to_lat is not null and b.to_lon is not null then
    dist := tc_haversine_km(p_lat, p_lon, b.to_lat, b.to_lon);
    ver := dist <= 30;
  end if;
  update bookings set driver_confirmed_at = now(), payment_hold = false, hold_until = null,
    release_after = now() + interval '24 hours', drop_distance_km = dist, drop_verified = ver
  where id = p_booking;
  begin
    insert into user_notifications (user_id, kind, title, body, link)
    values (b.agent_id, 'booking_update', 'The driver confirmed the drop',
            'The commission will be eligible for release after 24 hours (TC' || coalesce(b.booking_no::text, '') || ')', '/bookings/' || b.id);
  exception when others then null;
  end;
  return jsonb_build_object('drop_verified', ver, 'distance_km', dist);
end $$;

grant execute on function complete_booking(uuid, double precision, double precision) to authenticated;
grant execute on function confirm_drop(uuid, double precision, double precision) to authenticated;

-- 4) Hold ki 48 ghante ki window khatam hone par (driver ne jawab nahi diya) -----------------
-- Is function ko admin ya scheduled job chala sakta hai. Yeh sirf release_after set karta hai,
-- paisa nahi hilata. Paisa release escrow (payment gateway) jodne par us se judega.
create or replace function resolve_expired_holds() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update bookings set payment_hold = false, release_after = now(), hold_until = null
  where status = 'completed' and payment_hold and hold_until is not null and hold_until < now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function resolve_expired_holds() from public, authenticated;

-- 5) Speed: zaroori indexes ------------------------------------------------------------------
create index if not exists bookings_status_pickup on bookings (status, pickup_time);
create index if not exists bookings_agent on bookings (agent_id);
create index if not exists bookings_assigned_driver on bookings (assigned_driver_id);
create index if not exists booking_requests_driver on booking_requests (driver_id);
create index if not exists booking_requests_booking on booking_requests (booking_id);
create index if not exists availability_from on vehicle_availability (available_from);
create index if not exists commission_payments_booking on commission_payments (booking_id);
