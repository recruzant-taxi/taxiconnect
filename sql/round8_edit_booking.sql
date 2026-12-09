-- Round 8: booking edit. Supabase > SQL Editor me chalayein (round6b aur round7 ke baad). Dobara chalane se nuksaan nahi.
alter table bookings add column if not exists edited_at timestamptz;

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

grant execute on function edit_booking(uuid, jsonb) to authenticated;
