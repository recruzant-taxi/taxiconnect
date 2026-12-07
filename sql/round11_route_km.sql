-- Round 11: booking card par km aur samay. Supabase > SQL Editor me chalayein. Dobara chalane se nuksaan nahi.
-- (Bina is SQL ke bhi booking post hoti hai, bas card par km nahi dikhta.)
alter table bookings add column if not exists route_km numeric;
alter table bookings add column if not exists route_minutes integer;

-- Sirf booking post karne wala apni booking ka km/samay save kar sakta hai.
-- p_km null ho to purana km hata deta hai (jagah badalne par).
create or replace function save_route_info(p_booking uuid, p_km numeric, p_minutes integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_km is not null and (p_km <= 0 or p_km > 6000) then return; end if;
  update bookings
     set route_km = case when p_km is null then null else round(p_km, 1) end,
         route_minutes = case when p_km is null then null else p_minutes end
   where id = p_booking and agent_id = auth.uid();
end;
$$;
grant execute on function save_route_info(uuid, numeric, integer) to authenticated;
