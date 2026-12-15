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
-- complete_booking / confirm_drop: purani definition hata di gayi. Hardened version round13_booking_gps_and_commission_hardening.sql me hai.

-- 3) Agent ne pehle poori mark ki thi, ab driver drop confirm karta hai -----------------------
-- complete_booking / confirm_drop: purani definition hata di gayi. Hardened version round13_booking_gps_and_commission_hardening.sql me hai.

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
