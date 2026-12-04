-- Round 6: gaadi ke types (Taxi Sanchalak jaisi list). Supabase > SQL Editor me chalayein.
-- Yeh sirf wahi types jodta hai jo pehle se nahi hain (naam match karke), purane types ko chhoota nahi.

-- Step 1 (pehle sirf yeh chala kar dekhein ki abhi kaun se types hain):
-- select id, name, seats, is_active, sort_order from vehicle_types order by sort_order;

-- Step 2: kam hue types jodein
insert into vehicle_types (name, seats, is_active, sort_order)
select v.name, v.seats, true, (select coalesce(max(sort_order), 0) from vehicle_types) + v.ord
from (values
  ('Hatchback', 4, 1),
  ('Sedan', 4, 2),
  ('Ertiga', 6, 3),
  ('SUV', 6, 4),
  ('Innova', 7, 5),
  ('Innova Crysta', 7, 6),
  ('Force Traveller', 12, 7),
  ('Bus', 40, 8)
) as v(name, seats, ord)
where not exists (
  select 1 from vehicle_types t where lower(trim(t.name)) = lower(v.name)
);

select id, name, seats, is_active, sort_order from vehicle_types order by sort_order;
