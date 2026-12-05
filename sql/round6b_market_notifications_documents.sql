-- Round 6b: Market (sabki bookings), One Way/Round Trip, booking ID, notifications, documents.
-- Supabase > SQL Editor me poori file ek saath chalayein. Dobara chalane se koi nuksaan nahi.
-- IMPORTANT: Yeh SQL naya code deploy karne se PEHLE chalayein, warna booking post me error aayega.

-- 1) Booking: trip type, chhota ID (TC1000001...), location coordinates ---------------------
alter table bookings add column if not exists trip_type text not null default 'one_way';
alter table bookings drop constraint if exists bookings_trip_type_check;
alter table bookings add constraint bookings_trip_type_check check (trip_type in ('one_way', 'round_trip'));

create sequence if not exists booking_no_seq start 1000001;
alter table bookings add column if not exists booking_no bigint default nextval('booking_no_seq');
create unique index if not exists bookings_booking_no_key on bookings (booking_no);

alter table bookings add column if not exists from_lat double precision;
alter table bookings add column if not exists from_lon double precision;
alter table bookings add column if not exists to_lat double precision;
alter table bookings add column if not exists to_lon double precision;

alter table vehicle_availability add column if not exists lat double precision;
alter table vehicle_availability add column if not exists lon double precision;

-- 2) Market: sabhi logged-in users ko open bookings dikhein ----------------------------------
-- (Private offer wali booking, jisme offered_to bhara ho, sirf us driver ko dikhti hai.)
-- NOTE: Agar pehle kisi policy me KYC ya subscription ki shart thi, to yeh policy us shart ko
-- bypass karti hai. Chaho to is policy me wahi shart jod sakte hain.
drop policy if exists bookings_market_read on bookings;
create policy bookings_market_read on bookings
  for select to authenticated
  using (status = 'open' and offered_to is null);

-- Har role (driver/owner bhi) booking post kar sake, par sirf approved aur unblocked user.
drop policy if exists bookings_insert_any_role on bookings;
create policy bookings_insert_any_role on bookings
  for insert to authenticated
  with check (
    agent_id = auth.uid()
    and exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.kyc_status = 'approved' and not coalesce(p.is_blocked, false)
    )
  );

-- 3) Notifications ----------------------------------------------------------------------------
create table if not exists notification_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table notification_settings enable row level security;
drop policy if exists ns_select_own on notification_settings;
drop policy if exists ns_insert_own on notification_settings;
drop policy if exists ns_update_own on notification_settings;
create policy ns_select_own on notification_settings for select to authenticated using (user_id = auth.uid());
create policy ns_insert_own on notification_settings for insert to authenticated with check (user_id = auth.uid());
create policy ns_update_own on notification_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists user_notifications_user_created on user_notifications (user_id, created_at desc);
alter table user_notifications enable row level security;
drop policy if exists notif_select_own on user_notifications;
drop policy if exists notif_update_own on user_notifications;
drop policy if exists notif_delete_own on user_notifications;
drop policy if exists notif_insert_reminder on user_notifications;
create policy notif_select_own on user_notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update_own on user_notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_delete_own on user_notifications for delete to authenticated using (user_id = auth.uid());
-- Document/subscription reminders app khud apne liye banata hai
create policy notif_insert_reminder on user_notifications for insert to authenticated
  with check (user_id = auth.uid() and kind in ('doc_expiry', 'subscription'));

-- Nayi booking / khali gaadi par un sabko notification jinhone toggle on kiya hai
create or replace function notify_new_booking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'open' then
    insert into user_notifications (user_id, kind, title, body, link)
    select s.user_id, 'new_booking',
           'Nayi booking: ' || new.from_city || ' → ' || new.to_city,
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
drop trigger if exists trg_notify_new_booking on bookings;
create trigger trg_notify_new_booking after insert on bookings
  for each row execute function notify_new_booking();

create or replace function notify_new_availability() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into user_notifications (user_id, kind, title, body, link)
  select s.user_id, 'new_vehicle',
         'Khali gaadi: ' || new.from_city || coalesce(' → ' || new.to_city, ''),
         'Nayi khali gaadi post hui hai',
         '/availability'
  from notification_settings s
  where s.enabled and s.user_id <> new.driver_id;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists trg_notify_new_availability on vehicle_availability;
create trigger trg_notify_new_availability after insert on vehicle_availability
  for each row execute function notify_new_availability();

-- Naya notification aate hi app ke khule hone par turant dikhe (realtime)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_notifications'
  ) then
    alter publication supabase_realtime add table user_notifications;
  end if;
end $$;

-- 4) Documents (RC, Insurance, PUC, Permit, Fitness, Driving Licence) -------------------------
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  vehicle_id text,
  doc_type text not null check (doc_type in ('rc', 'insurance', 'puc', 'permit', 'fitness', 'driving_licence')),
  doc_number text,
  issue_date date,
  expiry_date date,
  file_path text,
  created_at timestamptz not null default now()
);
create index if not exists documents_owner on documents (owner_id);
alter table documents enable row level security;
drop policy if exists documents_own_all on documents;
create policy documents_own_all on documents for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

insert into storage.buckets (id, name, public) values ('vehicle-docs', 'vehicle-docs', false)
  on conflict (id) do nothing;
drop policy if exists vdocs_insert on storage.objects;
drop policy if exists vdocs_select on storage.objects;
drop policy if exists vdocs_delete on storage.objects;
create policy vdocs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'vehicle-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy vdocs_select on storage.objects for select to authenticated
  using (bucket_id = 'vehicle-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy vdocs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'vehicle-docs' and (storage.foldername(name))[1] = auth.uid()::text);
