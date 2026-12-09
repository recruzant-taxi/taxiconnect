-- Round 12: (1) App ke saare database messages ab ENGLISH me, (2) Phase 2: "Assigned" bookings Market me trip start hone tak dikhein.
-- Supabase > SQL Editor me poori file chalayein (round6b, 7, 8, 9, 11 ke baad). Dobara chalane se nuksaan nahi.
-- Note: purane rounds (1 se 5) ke database functions ke messages is file me nahi hain, wo jaise the waise rahenge.

-- Phase 2: Market me open aur assigned dono dikhein (private offer wali booking nahi). Trip start hote hi hat jati hai.
drop policy if exists bookings_market_read on bookings;
create policy bookings_market_read on bookings
  for select to authenticated
  using (status in ('open', 'assigned') and offered_to is null);

-- Functions (English messages)
create or replace function tc_customer_text(p_booking uuid) returns text
language sql security definer set search_path = public as $$
  select 'Name: ' || coalesce(nullif(customer_name, ''), '-') || E'\nMobile: ' ||
         case when customer_phone is null or customer_phone = '' then '-'
              else '+' || substr(customer_phone, 1, 2) || ' ' || substr(customer_phone, 3) end
  from booking_private where booking_id = p_booking
$$;

create or replace function request_payment(p_booking uuid, p_driver uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; me uuid := auth.uid(); pid uuid; ex booking_payments%rowtype; dname text;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found.'; end if;
  if me is null or me <> b.agent_id then raise exception 'Only the person who posted the booking can send a payment link.'; end if;
  if b.status <> 'open' then raise exception 'The booking is no longer open.'; end if;
  if coalesce(b.commission, 0) <= 0 then raise exception 'This booking has no commission, so assign directly.'; end if;
  if p_driver is null or p_driver = me then raise exception 'The driver is not valid.'; end if;

  select * into ex from booking_payments where booking_id = p_booking and payer_id = p_driver and status in ('requested', 'paid_held');
  if found then
    if ex.status = 'paid_held' then raise exception 'This driver has already paid.'; end if;
    pid := ex.id;
  else
    insert into booking_payments (booking_id, payer_id, payee_id, amount)
    values (p_booking, p_driver, me, b.commission) returning id into pid;
  end if;

  insert into messages (sender_id, receiver_id, body, booking_id)
  values (me, p_driver,
    '💳 Payment link: Commission ₹' || b.commission::bigint || ' (TC' || coalesce(b.booking_no::text, '') || '). To pay, open: /pay/' || pid,
    p_booking);
  begin
    insert into user_notifications (user_id, kind, title, body, link)
    values (p_driver, 'payment_request', 'The agent sent a payment link',
            'Commission ₹' || b.commission::bigint || ' · TC' || coalesce(b.booking_no::text, ''), '/pay/' || pid);
  exception when others then null;
  end;
  return pid;
end $$;

create or replace function mock_pay(p_payment uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p booking_payments%rowtype; b bookings%rowtype; r booking_requests%rowtype; me uuid := auth.uid(); txt text;
begin
  select * into p from booking_payments where id = p_payment for update;
  if not found then raise exception 'Payment not found.'; end if;
  if me is null or me <> p.payer_id then raise exception 'This payment is not yours.'; end if;
  if p.status <> 'requested' then raise exception 'Nothing more to do on this payment (status: %).', p.status; end if;

  select * into b from bookings where id = p.booking_id for update;
  if not found or b.status <> 'open' then
    raise exception 'This booking is no longer open (it was assigned to someone else or cancelled). The payment was not taken.';
  end if;
  select * into r from booking_requests where booking_id = p.booking_id and driver_id = me limit 1;
  if not found then raise exception 'First accept the booking (by choosing a vehicle), then pay.'; end if;

  update booking_payments set status = 'paid_held', paid_at = now(), provider_ref = 'MOCK-' || substr(p.id::text, 1, 8)
  where id = p.id;
  update booking_payments set status = 'cancelled', note = 'The booking went to another driver'
  where booking_id = p.booking_id and id <> p.id and status = 'requested';
  update bookings set status = 'assigned', assigned_driver_id = me, assigned_vehicle_id = r.vehicle_id where id = p.booking_id;

  txt := tc_customer_text(p.booking_id);
  insert into messages (sender_id, receiver_id, body, booking_id)
  values (b.agent_id, me, '📇 Customer details (TC' || coalesce(b.booking_no::text, '') || E')\n' || coalesce(txt, '-'), p.booking_id);
  begin
    insert into user_notifications (user_id, kind, title, body, link)
    values (b.agent_id, 'payment_paid', 'The driver has paid and the booking is assigned',
            'TC' || coalesce(b.booking_no::text, '') || ' · ' || b.from_city || ' → ' || b.to_city, '/bookings/' || p.booking_id);
  exception when others then null;
  end;
  return jsonb_build_object('ok', true, 'status', 'paid_held');
end $$;

create or replace function share_customer_details(p_booking uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; me uuid := auth.uid();
begin
  select * into b from bookings where id = p_booking;
  if not found or me is null or me <> b.agent_id then raise exception 'Only the person who posted the booking can send the details.'; end if;
  if b.assigned_driver_id is null or b.status not in ('assigned', 'started') then raise exception 'Assign a driver first.'; end if;
  if exists (select 1 from messages where booking_id = p_booking and receiver_id = b.assigned_driver_id and body like '📇 Customer details%') then
    return false;
  end if;
  insert into messages (sender_id, receiver_id, body, booking_id)
  values (me, b.assigned_driver_id, '📇 Customer details (TC' || coalesce(b.booking_no::text, '') || E')\n' || coalesce(tc_customer_text(p_booking), '-'), p_booking);
  return true;
end $$;

create or replace function cancel_booking_v2(p_booking uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; me uuid := auth.uid(); n integer; refunded boolean := false;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found.'; end if;
  if me is null or me <> b.agent_id then raise exception 'Only the person who posted the booking can cancel it.'; end if;
  if b.status not in ('open', 'assigned') then raise exception 'The booking cannot be cancelled at this stage.'; end if;

  perform set_booking_status(p_booking => p_booking, p_status => 'cancelled');

  update booking_payments set status = 'refunded', refunded_at = now(), note = 'The agent cancelled the booking, payment returned'
  where booking_id = p_booking and status = 'paid_held';
  get diagnostics n = row_count;
  refunded := n > 0;
  update booking_payments set status = 'cancelled' where booking_id = p_booking and status = 'requested';

  if b.assigned_driver_id is not null then
    begin
      insert into user_notifications (user_id, kind, title, body, link)
      values (b.assigned_driver_id, 'booking_update', 'The agent cancelled the booking',
              case when refunded then 'Your payment will be refunded. ' else '' end || 'TC' || coalesce(b.booking_no::text, ''),
              '/bookings/' || p_booking);
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('refunded', refunded);
end $$;

create or replace function driver_cancel_booking(p_booking uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; me uuid := auth.uid(); n integer; forfeited boolean := false;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found.'; end if;
  if me is null or me is distinct from b.assigned_driver_id then raise exception 'Only the assigned driver can do this.'; end if;
  if b.status <> 'assigned' then raise exception 'The trip has already started and cannot be cancelled now. Please raise a dispute.'; end if;

  update bookings set status = 'open', assigned_driver_id = null, assigned_vehicle_id = null where id = p_booking;
  delete from booking_requests where booking_id = p_booking and driver_id = me;
  update booking_payments set status = 'forfeited', forfeited_at = now(), note = 'The driver cancelled, the commission is not refunded'
  where booking_id = p_booking and payer_id = me and status = 'paid_held';
  get diagnostics n = row_count;
  forfeited := n > 0;
  begin
    insert into user_notifications (user_id, kind, title, body, link)
    values (b.agent_id, 'booking_update', 'The driver withdrew from the booking, it is open again',
            'TC' || coalesce(b.booking_no::text, '') || ' · ' || b.from_city || ' → ' || b.to_city, '/bookings/' || p_booking);
  exception when others then null;
  end;
  return jsonb_build_object('forfeited', forfeited);
end $$;

create or replace function mock_release(p_booking uuid, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; me uuid := auth.uid(); n integer;
begin
  select * into b from bookings where id = p_booking;
  if not found then raise exception 'Booking not found.'; end if;
  if me is null or (me <> b.agent_id and me is distinct from b.assigned_driver_id) then raise exception 'You are not a party to this booking.'; end if;
  if b.status <> 'completed' then raise exception 'The payment is released only after the trip is completed.'; end if;
  if not p_force and (b.release_after is null or b.release_after > now() or b.payment_hold) then
    raise exception 'It is not time to release yet.';
  end if;
  update booking_payments set status = 'released', released_at = now()
  where booking_id = p_booking and status = 'paid_held' and provider = 'mock';
  get diagnostics n = row_count;
  return jsonb_build_object('released', n > 0);
end $$;

create or replace function notify_booking_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; dname text;
begin
  select * into b from bookings where id = new.booking_id;
  select full_name into dname from profiles where id = new.driver_id;
  insert into user_notifications (user_id, kind, title, body, link)
  values (b.agent_id, 'booking_activity', coalesce(dname, 'Driver') || ' accepted the booking',
          'TC' || coalesce(b.booking_no::text, '') || ' · ' || b.from_city || ' → ' || b.to_city,
          '/messages/' || new.driver_id || '?booking=' || new.booking_id);
  return new;
exception when others then
  return new;
end $$;

create or replace function notify_first_chat() returns trigger
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; sname text;
begin
  if new.booking_id is null then return new; end if;
  select * into b from bookings where id = new.booking_id;
  if not found or new.receiver_id <> b.agent_id or new.sender_id = b.agent_id then return new; end if;
  if exists (select 1 from messages m where m.booking_id = new.booking_id and m.sender_id = new.sender_id and m.id <> new.id) then
    return new;
  end if;
  select full_name into sname from profiles where id = new.sender_id;
  insert into user_notifications (user_id, kind, title, body, link)
  values (b.agent_id, 'booking_activity', coalesce(sname, 'Driver') || ' started a chat',
          'TC' || coalesce(b.booking_no::text, '') || ' · ' || b.from_city || ' → ' || b.to_city,
          '/messages/' || new.sender_id || '?booking=' || new.booking_id);
  return new;
exception when others then
  return new;
end $$;

create or replace function notify_new_booking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'open' then
    insert into user_notifications (user_id, kind, title, body, link)
    select s.user_id, 'new_booking',
           'New booking: ' || new.from_city || ' → ' || new.to_city,
           case when new.trip_type = 'round_trip' then 'Round Trip' else 'One Way' end
             || ' · ID TC' || coalesce(new.booking_no::text, ''),
           '/bookings/' || new.id
    from notification_settings s
    where s.enabled and s.user_id <> new.agent_id
      and (new.offered_to is null or s.user_id = new.offered_to);
  end if;
  return new;
exception when others then
  return new; -- notification fail ho to bhi booking post honi chahiye
end $$;

create or replace function notify_new_availability() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into user_notifications (user_id, kind, title, body, link)
  select s.user_id, 'new_vehicle',
         'Free vehicle: ' || new.from_city || coalesce(' → ' || new.to_city, ''),
         'A new free vehicle was posted',
         '/availability'
  from notification_settings s
  where s.enabled and s.user_id <> new.driver_id;
  return new;
exception when others then
  return new;
end $$;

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

create or replace function edit_booking(p_booking uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b bookings%rowtype;
  me uuid := auth.uid();
  rate numeric;
  comm numeric;
  ptime timestamptz;
  max_pct numeric := 20;
  n integer;
  cname text;
  cphone text;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found.'; end if;
  if me is null or me <> b.agent_id then raise exception 'Only the person who posted the booking can change it.'; end if;
  if b.status <> 'open' then raise exception 'A booking cannot be changed after a driver is assigned.'; end if;

  rate := coalesce((p_data->>'driver_rate')::numeric, b.driver_rate);
  comm := coalesce((p_data->>'commission')::numeric, b.commission);
  ptime := coalesce((p_data->>'pickup_time')::timestamptz, b.pickup_time);
  if rate <= 0 then raise exception 'The driver rate must be greater than zero.'; end if;
  if comm < 0 then raise exception 'Commission cannot be negative.'; end if;
  if ptime <= now() then raise exception 'The pickup time must be in the future.'; end if;

  begin
    select trim(both '"' from value::text)::numeric into max_pct from app_settings where key = 'max_commission_percent';
  exception when others then max_pct := 20;
  end;
  if max_pct is null then max_pct := 20; end if;
  if comm * (100 - max_pct) > rate * max_pct then
    raise exception 'Commission cannot be more than % percent of the total.', max_pct;
  end if;
  if comm > 0 and not exists (
    select 1 from payout_accounts where user_id = me and is_active and verified
  ) then
    raise exception 'A verified payment account is required for a booking with commission.';
  end if;

  update bookings set
    vehicle_type_id = coalesce((p_data->>'vehicle_type_id')::bigint, vehicle_type_id),
    trip_type = coalesce(p_data->>'trip_type', trip_type),
    required_features = case when p_data ? 'required_features'
      then array(select jsonb_array_elements_text(p_data->'required_features')) else required_features end,
    from_city = coalesce(nullif(trim(p_data->>'from_city'), ''), from_city),
    to_city = coalesce(nullif(trim(p_data->>'to_city'), ''), to_city),
    pickup_address = case when p_data ? 'pickup_address' then nullif(trim(p_data->>'pickup_address'), '') else pickup_address end,
    pickup_time = ptime,
    trip_days = coalesce((p_data->>'trip_days')::int, trip_days),
    driver_rate = rate,
    commission = comm,
    note = case when p_data ? 'note' then nullif(trim(p_data->>'note'), '') else note end,
    from_lat = case when p_data ? 'from_lat' then (p_data->>'from_lat')::double precision else from_lat end,
    from_lon = case when p_data ? 'from_lon' then (p_data->>'from_lon')::double precision else from_lon end,
    to_lat = case when p_data ? 'to_lat' then (p_data->>'to_lat')::double precision else to_lat end,
    to_lon = case when p_data ? 'to_lon' then (p_data->>'to_lon')::double precision else to_lon end,
    edited_at = now()
  where id = p_booking;

  if p_data ? 'customer_name' or p_data ? 'customer_phone' then
    cname := nullif(trim(p_data->>'customer_name'), '');
    cphone := nullif(p_data->>'customer_phone', '');
    update booking_private set customer_name = cname, customer_phone = cphone where booking_id = p_booking;
    get diagnostics n = row_count;
    if n = 0 and (cname is not null or cphone is not null) then
      insert into booking_private (booking_id, customer_name, customer_phone) values (p_booking, cname, cphone);
    end if;
  end if;

  -- Jin drivers ne accept kiya hai unhe batao
  begin
    select * into b from bookings where id = p_booking;
    insert into user_notifications (user_id, kind, title, body, link)
    select r.driver_id, 'booking_update', 'The booking was changed',
           b.from_city || ' → ' || b.to_city || ' (TC' || coalesce(b.booking_no::text, '') || ')', '/bookings/' || p_booking
    from booking_requests r where r.booking_id = p_booking;
  exception when others then null;
  end;

  return jsonb_build_object('ok', true);
end $$;
