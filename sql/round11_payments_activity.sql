-- Round 11: simple booking workflow + MOCK payment (testing) + activity notifications.
-- Supabase > SQL Editor me chalayein (round6b, 7, 8, 9 ke baad). Dobara chalane se nuksaan nahi.
-- Yeh payment abhi NAKLI (mock) hai: koi asli paisa nahi hilta. Razorpay/Cashfree baad me jodna hai.

-- 1) Payments table ------------------------------------------------------------------------
create table if not exists booking_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null,
  payer_id uuid not null references auth.users (id),
  payee_id uuid not null references auth.users (id),
  amount numeric not null check (amount > 0),
  status text not null default 'requested'
    check (status in ('requested', 'paid_held', 'released', 'refunded', 'forfeited', 'cancelled')),
  provider text not null default 'mock',
  provider_ref text,
  note text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  released_at timestamptz,
  refunded_at timestamptz,
  forfeited_at timestamptz
);
create unique index if not exists booking_payments_active on booking_payments (booking_id, payer_id)
  where status in ('requested', 'paid_held');
create index if not exists booking_payments_booking on booking_payments (booking_id);
create index if not exists booking_payments_payer on booking_payments (payer_id, status);
alter table booking_payments enable row level security;
drop policy if exists bp_select_party on booking_payments;
create policy bp_select_party on booking_payments for select to authenticated
  using (payer_id = auth.uid() or payee_id = auth.uid());
-- Insert/update sirf neeche ke functions se hota hai (koi seedha write nahi)

-- helper: customer details ka chat message
create or replace function tc_customer_text(p_booking uuid) returns text
language sql security definer set search_path = public as $$
  select 'Name: ' || coalesce(nullif(customer_name, ''), '-') || E'\nMobile: ' ||
         case when customer_phone is null or customer_phone = '' then '-'
              else '+' || substr(customer_phone, 1, 2) || ' ' || substr(customer_phone, 3) end
  from booking_private where booking_id = p_booking
$$;
revoke all on function tc_customer_text(uuid) from public, authenticated;

-- 2) Agent: driver ko payment link bhejna ------------------------------------------------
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

-- 3) Driver: payment (MOCK) -> booking assign + customer details chat me ------------------------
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

-- 4) Agent: chat me normal assign ke baad customer details driver ko chat me bhejna ----------------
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

-- 5) Cancel: agent ne kiya -> payment driver ko wapas (refund) ----------------------------------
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

-- 6) Cancel: driver ne kiya (trip start se pehle) -> commission wapas NAHI, booking dobara open ------------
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

-- 7) TEST: trip poori hone ke baad payment agent ko release (asli gateway me yeh apne aap hoga) --------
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

-- Cron/admin ke liye: jin bookings ka release time aa gaya unka mock payment release
create or replace function release_due_payments() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update booking_payments p set status = 'released', released_at = now()
  from bookings b
  where p.booking_id = b.id and p.status = 'paid_held' and b.status = 'completed'
    and not b.payment_hold and b.release_after is not null and b.release_after <= now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function release_due_payments() from public, authenticated;

grant execute on function request_payment(uuid, uuid) to authenticated;
grant execute on function mock_pay(uuid) to authenticated;
grant execute on function share_customer_details(uuid) to authenticated;
grant execute on function cancel_booking_v2(uuid) to authenticated;
grant execute on function driver_cancel_booking(uuid) to authenticated;
grant execute on function mock_release(uuid, boolean) to authenticated;

-- 8) Agent ko notification: driver ne accept kiya / pehli baar chat ki ---------------------------------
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
drop trigger if exists trg_notify_booking_request on booking_requests;
create trigger trg_notify_booking_request after insert on booking_requests
  for each row execute function notify_booking_request();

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
drop trigger if exists trg_notify_first_chat on messages;
create trigger trg_notify_first_chat after insert on messages
  for each row execute function notify_first_chat();
