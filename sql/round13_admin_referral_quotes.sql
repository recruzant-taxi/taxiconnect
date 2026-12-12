-- Round 13 (Phase 3): admin rights, limits, approvals, referral rewards, best quotes.
-- Supabase > SQL Editor me poori file chalayein (round6b, 7, 8, 9, 11, 12 ke baad). Dobara chalane se nuksaan nahi.

-- ============ 0. Helpers ============
create or replace function tc_is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

-- app_settings se number padhna (value text, number ya json ho, sab chalega)
create or replace function tc_setting_num(p_key text, p_default numeric) returns numeric
language plpgsql security definer stable set search_path = public as $$
declare v numeric;
begin
  begin
    select trim(both '"' from value::text)::numeric into v from app_settings where key = p_key;
  exception when others then v := null;
  end;
  return coalesce(v, p_default);
end $$;

-- ============ 1. Plans aur settings (admin edit kar sake) ============
alter table subscription_plans add column if not exists duration_months integer not null default 1;
alter table subscription_plans enable row level security;
drop policy if exists plans_read_all on subscription_plans;
create policy plans_read_all on subscription_plans for select to authenticated using (true);
drop policy if exists plans_admin_update on subscription_plans;
create policy plans_admin_update on subscription_plans for update to authenticated
  using (tc_is_admin()) with check (tc_is_admin());

alter table app_settings enable row level security;
drop policy if exists settings_read_all on app_settings;
create policy settings_read_all on app_settings for select to authenticated using (true);

-- ============ 2. Admin audit log ============
create table if not exists admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null,
  action text not null,
  target_user uuid,
  details jsonb,
  created_at timestamptz not null default now()
);
alter table admin_audit_log enable row level security;
drop policy if exists audit_admin_read on admin_audit_log;
create policy audit_admin_read on admin_audit_log for select to authenticated using (tc_is_admin());

create or replace function tc_audit(p_action text, p_target uuid, p_details jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into admin_audit_log (admin_id, action, target_user, details) values (auth.uid(), p_action, p_target, p_details);
end $$;

-- ============ 3. Per-user limits ============
create table if not exists user_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  max_vehicles integer,
  max_open_bookings integer,
  updated_at timestamptz not null default now()
);
alter table user_limits enable row level security;
drop policy if exists limits_read on user_limits;
create policy limits_read on user_limits for select to authenticated using (user_id = auth.uid() or tc_is_admin());

create or replace function tc_enforce_vehicle_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim integer; n integer;
begin
  if exists (select 1 from profiles where id = new.owner_id and role = 'admin') then return new; end if;
  select max_vehicles into lim from user_limits where user_id = new.owner_id;
  if lim is null then lim := tc_setting_num('default_max_vehicles', 10)::integer; end if;
  select count(*) into n from vehicles where owner_id = new.owner_id;
  if n >= lim then
    raise exception 'Vehicle limit reached (% vehicles). Please contact the admin to increase your limit.', lim;
  end if;
  return new;
end $$;
drop trigger if exists trg_vehicle_limit on vehicles;
create trigger trg_vehicle_limit before insert on vehicles for each row execute function tc_enforce_vehicle_limit();

create or replace function tc_enforce_booking_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim integer; n integer;
begin
  if exists (select 1 from profiles where id = new.agent_id and role = 'admin') then return new; end if;
  select max_open_bookings into lim from user_limits where user_id = new.agent_id;
  if lim is null then lim := tc_setting_num('default_max_open_bookings', 100)::integer; end if;
  select count(*) into n from bookings where agent_id = new.agent_id and status = 'open';
  if n >= lim then
    raise exception 'Open booking limit reached (% bookings). Please contact the admin to increase your limit.', lim;
  end if;
  return new;
end $$;
drop trigger if exists trg_booking_limit on bookings;
create trigger trg_booking_limit before insert on bookings for each row execute function tc_enforce_booking_limit();

-- ============ 4. Subscription extend (internal) ============
create or replace function tc_extend_subscription(p_user uuid, p_days integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare c tid; s record;
begin
  select ctid into c from subscriptions where user_id = p_user order by created_at desc limit 1;
  if c is null then return false; end if;
  select status, trial_end, current_period_end into s from subscriptions where ctid = c;
  if s.status = 'trial' and s.trial_end is not null then
    update subscriptions set trial_end = greatest(trial_end, now()) + make_interval(days => p_days) where ctid = c;
  else
    update subscriptions
       set current_period_end = greatest(coalesce(current_period_end, now()), now()) + make_interval(days => p_days),
           status = 'active'
     where ctid = c;
  end if;
  return true;
end $$;

-- ============ 5. Admin RPCs ============
create or replace function admin_update_profile(p_user uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v text; allowed text[] := array['full_name', 'phone', 'city', 'company_name', 'role', 'kyc_status', 'is_blocked', 'strikes'];
begin
  if not tc_is_admin() then raise exception 'Admins only.'; end if;
  if p_user = auth.uid() and (p_data ? 'role' or p_data ? 'is_blocked') then
    raise exception 'You cannot change your own role or block yourself.';
  end if;
  for k, v in select key, value from jsonb_each_text(p_data) loop
    if k = any (allowed) then
      if v is null or v = '' then
        execute format('update profiles set %I = null where id = %L', k, p_user);
      else
        execute format('update profiles set %I = %L where id = %L', k, v, p_user);
      end if;
    end if;
  end loop;
  perform tc_audit('update_profile', p_user, p_data);
end $$;

create or replace function admin_extend_subscription(p_user uuid, p_days integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not tc_is_admin() then raise exception 'Admins only.'; end if;
  if p_days is null or p_days = 0 or abs(p_days) > 3650 then raise exception 'Enter a valid number of days.'; end if;
  if not tc_extend_subscription(p_user, p_days) then
    raise exception 'This user has no subscription yet (a trial starts after KYC approval).';
  end if;
  perform tc_audit('extend_subscription', p_user, jsonb_build_object('days', p_days));
end $$;

create or replace function admin_set_rides_used(p_user uuid, p_rides integer) returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not tc_is_admin() then raise exception 'Admins only.'; end if;
  if p_rides is null or p_rides < 0 then raise exception 'Enter a valid number of rides.'; end if;
  update ride_usage set rides_used = p_rides
   where user_id = p_user and month::text like to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM') || '%';
  get diagnostics n = row_count;
  if n = 0 then
    insert into ride_usage (user_id, month, rides_used)
    values (p_user, date_trunc('month', now() at time zone 'Asia/Kolkata')::date, p_rides);
  end if;
  perform tc_audit('set_rides_used', p_user, jsonb_build_object('rides', p_rides));
end $$;

create or replace function admin_set_limits(p_user uuid, p_max_vehicles integer, p_max_open_bookings integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not tc_is_admin() then raise exception 'Admins only.'; end if;
  insert into user_limits (user_id, max_vehicles, max_open_bookings, updated_at)
  values (p_user, p_max_vehicles, p_max_open_bookings, now())
  on conflict (user_id) do update
    set max_vehicles = excluded.max_vehicles, max_open_bookings = excluded.max_open_bookings, updated_at = now();
  perform tc_audit('set_limits', p_user, jsonb_build_object('max_vehicles', p_max_vehicles, 'max_open_bookings', p_max_open_bookings));
end $$;

create or replace function admin_set_setting(p_key text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not tc_is_admin() then raise exception 'Admins only.'; end if;
  if p_key not in ('max_commission_percent', 'referral_required', 'referral_reward_days', 'default_max_vehicles', 'default_max_open_bookings') then
    raise exception 'This setting cannot be changed here.';
  end if;
  if p_value !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'Enter a valid number.'; end if;
  execute format('update app_settings set value = %L where key = %L', p_value, p_key);
  get diagnostics n = row_count;
  if n = 0 then execute format('insert into app_settings (key, value) values (%L, %L)', p_key, p_value); end if;
  perform tc_audit('set_setting', null, jsonb_build_object('key', p_key, 'value', p_value));
end $$;

create or replace function admin_cancel_booking(p_booking uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; n integer;
begin
  if not tc_is_admin() then raise exception 'Admins only.'; end if;
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found.'; end if;
  if b.status in ('completed', 'cancelled') then raise exception 'This booking is already closed.'; end if;
  update bookings set status = 'cancelled' where id = p_booking;
  update booking_payments set status = 'refunded', refunded_at = now(), note = coalesce(p_note, 'Cancelled by admin, payment returned')
   where booking_id = p_booking and status = 'paid_held';
  get diagnostics n = row_count;
  update booking_payments set status = 'cancelled' where booking_id = p_booking and status = 'requested';
  begin
    insert into user_notifications (user_id, kind, title, body, link)
    select u, 'booking_update', 'The admin cancelled a booking',
           'TC' || coalesce(b.booking_no::text, '') || ' · ' || b.from_city || ' → ' || b.to_city
             || case when n > 0 then '. The payment will be refunded.' else '' end,
           '/bookings/' || p_booking
    from (select b.agent_id as u union select b.assigned_driver_id where b.assigned_driver_id is not null) t;
  exception when others then null;
  end;
  perform tc_audit('cancel_booking', b.agent_id, jsonb_build_object('booking', p_booking, 'note', p_note));
  return jsonb_build_object('refunded', n > 0);
end $$;

-- ============ 6. Profile change approvals ============
create table if not exists profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  field text not null check (field in ('full_name', 'phone')),
  old_value text,
  new_value text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);
create index if not exists pcr_status on profile_change_requests (status, created_at);
alter table profile_change_requests enable row level security;
drop policy if exists pcr_read on profile_change_requests;
create policy pcr_read on profile_change_requests for select to authenticated using (user_id = auth.uid() or tc_is_admin());

create or replace function request_profile_change(p_field text, p_value text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); old text; rid uuid; v text := trim(p_value);
begin
  if me is null then raise exception 'Please log in.'; end if;
  if p_field not in ('full_name', 'phone') then raise exception 'This field cannot be changed.'; end if;
  if p_field = 'full_name' and length(v) < 2 then raise exception 'Enter your full name.'; end if;
  if p_field = 'phone' and v !~ '^91[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.'; end if;
  if exists (select 1 from profile_change_requests where user_id = me and field = p_field and status = 'pending') then
    raise exception 'You already have a pending request for this. Please wait for the admin.';
  end if;
  execute format('select %I::text from profiles where id = %L', p_field, me) into old;
  if old is not distinct from v then raise exception 'This is already your current value.'; end if;
  insert into profile_change_requests (user_id, field, old_value, new_value) values (me, p_field, old, v) returning id into rid;
  return rid;
end $$;

create or replace function admin_decide_change(p_request uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r profile_change_requests%rowtype;
begin
  if not tc_is_admin() then raise exception 'Admins only.'; end if;
  select * into r from profile_change_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'This request is not pending.'; end if;
  if p_approve then
    execute format('update profiles set %I = %L where id = %L', r.field, r.new_value, r.user_id);
  end if;
  update profile_change_requests
     set status = case when p_approve then 'approved' else 'rejected' end, admin_note = p_note, decided_at = now(), decided_by = auth.uid()
   where id = p_request;
  begin
    insert into user_notifications (user_id, kind, title, body, link)
    values (r.user_id, 'booking_update',
            case when p_approve then 'Your change was approved' else 'Your change was rejected' end,
            r.field || case when p_note is not null and p_note <> '' then ': ' || p_note else '' end, '/profile');
  exception when others then null;
  end;
  perform tc_audit('decide_change', r.user_id, jsonb_build_object('request', p_request, 'approve', p_approve, 'field', r.field));
end $$;

-- ============ 7. Referrals: har 3 successful referral par 1 mahina free ============
create table if not exists referral_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique
);
create table if not exists referral_rewards (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users (id) on delete cascade,
  days integer not null,
  created_at timestamptz not null default now(),
  applied_at timestamptz
);
create table if not exists referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users (id) on delete cascade,
  referred_id uuid not null unique references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'successful')),
  reward_id uuid references referral_rewards (id),
  created_at timestamptz not null default now(),
  qualified_at timestamptz
);
create index if not exists referrals_referrer on referrals (referrer_id, status);
alter table referral_codes enable row level security;
alter table referral_rewards enable row level security;
alter table referrals enable row level security;
drop policy if exists rc_read on referral_codes;
create policy rc_read on referral_codes for select to authenticated using (user_id = auth.uid() or tc_is_admin());
drop policy if exists rr_read on referral_rewards;
create policy rr_read on referral_rewards for select to authenticated using (referrer_id = auth.uid() or tc_is_admin());
drop policy if exists rf_read on referrals;
create policy rf_read on referrals for select to authenticated using (referrer_id = auth.uid() or referred_id = auth.uid() or tc_is_admin());

create or replace function ensure_referral_code() returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c text; i integer := 0;
begin
  if me is null then raise exception 'Please log in.'; end if;
  select code into c from referral_codes where user_id = me;
  if c is not null then return c; end if;
  loop
    c := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 7));
    begin
      insert into referral_codes (user_id, code) values (me, c);
      return c;
    exception when unique_violation then
      i := i + 1;
      if i > 10 then raise exception 'Could not create a referral code. Please try again.'; end if;
    end;
  end loop;
end $$;

create or replace function apply_referral(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); ref uuid; kyc text;
begin
  if me is null then raise exception 'Please log in.'; end if;
  if exists (select 1 from referrals where referred_id = me) then return false; end if;
  select user_id into ref from referral_codes where code = upper(trim(p_code));
  if ref is null then raise exception 'This referral code is not valid.'; end if;
  if ref = me then raise exception 'You cannot use your own referral code.'; end if;
  select kyc_status::text into kyc from profiles where id = me;
  if kyc = 'approved' then raise exception 'A referral code can only be added before your KYC is approved.'; end if;
  insert into referrals (referrer_id, referred_id) values (ref, me);
  return true;
end $$;

create or replace function tc_apply_rewards(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id, days from referral_rewards where referrer_id = p_user and applied_at is null order by created_at loop
    if tc_extend_subscription(p_user, r.days) then
      update referral_rewards set applied_at = now() where id = r.id;
      begin
        insert into user_notifications (user_id, kind, title, body, link)
        values (p_user, 'subscription', 'You earned a free month!', 'Your plan was extended by ' || r.days || ' days for your referrals.', '/referrals');
      exception when others then null;
      end;
    end if;
  end loop;
end $$;

create or replace function tc_grant_referral_rewards(p_referrer uuid) returns void
language plpgsql security definer set search_path = public as $$
declare req integer := greatest(1, tc_setting_num('referral_required', 3)::integer);
        d integer := greatest(1, tc_setting_num('referral_reward_days', 30)::integer);
        ids uuid[]; rid uuid;
begin
  loop
    select array_agg(id) into ids from (
      select id from referrals where referrer_id = p_referrer and status = 'successful' and reward_id is null
      order by qualified_at limit req for update) s;
    exit when ids is null or array_length(ids, 1) < req;
    insert into referral_rewards (referrer_id, days) values (p_referrer, d) returning id into rid;
    update referrals set reward_id = rid where id = any (ids);
  end loop;
  perform tc_apply_rewards(p_referrer);
end $$;

create or replace function apply_my_referral_rewards() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  perform tc_apply_rewards(auth.uid());
end $$;

-- Referred user ka KYC approve hote hi referral "successful" ho jata hai
create or replace function tc_on_kyc_approved() returns trigger
language plpgsql security definer set search_path = public as $$
declare ref uuid; cnt integer; req integer := greatest(1, tc_setting_num('referral_required', 3)::integer);
begin
  update referrals set status = 'successful', qualified_at = now()
   where referred_id = new.id and status = 'pending' returning referrer_id into ref;
  if ref is not null then
    select count(*) into cnt from referrals where referrer_id = ref and status = 'successful' and reward_id is null;
    begin
      insert into user_notifications (user_id, kind, title, body, link)
      values (ref, 'subscription', 'A referral of yours is verified',
              'Successful referrals waiting for a reward: ' || cnt || ' of ' || req, '/referrals');
    exception when others then null;
    end;
    perform tc_grant_referral_rewards(ref);
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists trg_kyc_approved_referral on profiles;
create trigger trg_kyc_approved_referral after update of kyc_status on profiles
  for each row when (new.kyc_status::text = 'approved' and old.kyc_status::text is distinct from 'approved')
  execute function tc_on_kyc_approved();

-- ============ 8. Best quotes ============
alter table bookings add column if not exists rate_type text not null default 'fixed';
alter table bookings drop constraint if exists bookings_rate_type_check;
alter table bookings add constraint bookings_rate_type_check check (rate_type in ('fixed', 'quotes'));
alter table bookings add column if not exists quote_budget numeric;
alter table bookings add column if not exists agreed_rate numeric;
alter table booking_requests add column if not exists quoted_rate numeric;

-- Agent chune hue driver ka quote booking ka agreed rate ban jata hai
create or replace function set_agreed_rate(p_booking uuid, p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; r booking_requests%rowtype;
begin
  select * into b from bookings where id = p_booking;
  if not found or auth.uid() is null or auth.uid() <> b.agent_id then raise exception 'Only the person who posted the booking can do this.'; end if;
  select * into r from booking_requests where id = p_request and booking_id = p_booking;
  if not found then raise exception 'Request not found.'; end if;
  if b.assigned_driver_id is distinct from r.driver_id then raise exception 'Assign this driver first.'; end if;
  update bookings set agreed_rate = r.quoted_rate where id = p_booking;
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
  update bookings set status = 'assigned', assigned_driver_id = me, assigned_vehicle_id = r.vehicle_id,
    agreed_rate = coalesce(r.quoted_rate, agreed_rate) where id = p.booking_id;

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
  if b.rate_type = 'quotes' then rate := b.driver_rate; end if;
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
    quote_budget = case when p_data ? 'quote_budget' then nullif(p_data->>'quote_budget', '')::numeric else quote_budget end,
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

-- ============ 9. Suraksha: internal functions bina login wale (anon) ko na milen ============
revoke execute on function tc_customer_text(uuid) from public, anon, authenticated;
revoke execute on function resolve_expired_holds() from public, anon, authenticated;
revoke execute on function release_due_payments() from public, anon, authenticated;
revoke execute on function tc_setting_num(text, numeric) from public, anon, authenticated;
revoke execute on function tc_audit(text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function tc_extend_subscription(uuid, integer) from public, anon, authenticated;
revoke execute on function tc_apply_rewards(uuid) from public, anon, authenticated;
revoke execute on function tc_grant_referral_rewards(uuid) from public, anon, authenticated;

-- User-facing functions: sirf logged-in users
do $$
declare f text;
begin
  foreach f in array array[
    'request_payment(uuid, uuid)', 'mock_pay(uuid)', 'share_customer_details(uuid)', 'cancel_booking_v2(uuid)',
    'driver_cancel_booking(uuid)', 'mock_release(uuid, boolean)', 'complete_booking(uuid, double precision, double precision)',
    'confirm_drop(uuid, double precision, double precision)', 'edit_booking(uuid, jsonb)',
    'admin_update_profile(uuid, jsonb)', 'admin_extend_subscription(uuid, integer)', 'admin_set_rides_used(uuid, integer)',
    'admin_set_limits(uuid, integer, integer)', 'admin_set_setting(text, text)', 'admin_cancel_booking(uuid, text)',
    'admin_decide_change(uuid, boolean, text)', 'request_profile_change(text, text)', 'ensure_referral_code()',
    'apply_referral(text)', 'apply_my_referral_rewards()', 'set_agreed_rate(uuid, uuid)', 'tc_is_admin()'
  ] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;

-- ============ 10. Admin ko bookings aur payments dikhein (Admin > Bookings) ============
drop policy if exists bookings_admin_read on bookings;
create policy bookings_admin_read on bookings for select to authenticated using (tc_is_admin());
drop policy if exists bp_admin_read on booking_payments;
create policy bp_admin_read on booking_payments for select to authenticated using (tc_is_admin());
drop policy if exists subs_admin_read on subscriptions;
create policy subs_admin_read on subscriptions for select to authenticated using (tc_is_admin());
drop policy if exists ride_usage_admin_read on ride_usage;
create policy ride_usage_admin_read on ride_usage for select to authenticated using (tc_is_admin());

-- ============ 11. Plan ke "months per purchase" payment par lagu hone ke liye ============
create table if not exists plan_month_applied (
  payment_ref text primary key,
  created_at timestamptz not null default now()
);
alter table plan_month_applied enable row level security;

create or replace function apply_plan_months_once(p_user uuid, p_payment text) returns void
language plpgsql security definer set search_path = public as $$
declare n integer; months integer;
begin
  insert into plan_month_applied (payment_ref) values (p_payment) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return; end if;
  select duration_months into months from subscription_plans where code = 'monthly';
  if coalesce(months, 1) > 1 then
    perform tc_extend_subscription(p_user, (months - 1) * 30);
  end if;
end $$;
revoke execute on function apply_plan_months_once(uuid, text) from public, anon, authenticated;
