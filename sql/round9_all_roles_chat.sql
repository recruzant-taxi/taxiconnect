-- Round 9: sabhi roles gaadi/khali gaadi post kar sakein + chat ke liye indexes.
-- Supabase > SQL Editor me chalayein (round6b, 7, 8 ke baad). Dobara chalane se nuksaan nahi.

-- Gaadi add karna: koi bhi approved (KYC) aur unblocked user
drop policy if exists vehicles_insert_any_role on vehicles;
create policy vehicles_insert_any_role on vehicles
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.kyc_status = 'approved' and not coalesce(p.is_blocked, false)
    )
  );

-- Khali gaadi post karna: koi bhi approved aur unblocked user (gaadi apni aur approved honi chahiye, app me check hota hai)
drop policy if exists availability_insert_any_role on vehicle_availability;
create policy availability_insert_any_role on vehicle_availability
  for insert to authenticated
  with check (
    driver_id = auth.uid()
    and exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.kyc_status = 'approved' and not coalesce(p.is_blocked, false)
    )
  );

-- Chat: booking aur khali gaadi ke hisaab se tez dhundhne ke liye
create index if not exists messages_booking on messages (booking_id);
create index if not exists messages_availability on messages (availability_id);
create index if not exists messages_receiver_created on messages (receiver_id, created_at desc);
