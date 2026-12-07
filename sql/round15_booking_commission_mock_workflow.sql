proname,arguments,definition
approve_drop_exception,"p_booking uuid, p_note text","CREATE OR REPLACE FUNCTION public.approve_drop_exception(p_booking uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b public.bookings%rowtype;
  me uuid := auth.uid();
  adm boolean := public.is_admin();
begin
  if me is null then raise exception 'Login zaroori hai.'; end if;
  if coalesce(length(btrim(p_note)), 0) < 5 then
    raise exception 'Approval ka reason kam se kam 5 characters ka hona chahiye.';
  end if;
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking nahi mili.'; end if;
  if not (adm or b.agent_id = me) then
    raise exception 'Sirf booking agent ya admin approval de sakta hai.';
  end if;
  if b.status <> 'completed' or not b.payment_hold or b.driver_confirmed_at is null then
    raise exception 'Driver drop confirmation aur active payment hold zaroori hai.';
  end if;
  if b.drop_verified is true then
    raise exception 'GPS verified hai; exception approval ki zaroorat nahi hai.';
  end if;
  if b.drop_approved_at is not null then
    raise exception 'Is drop ko pehle hi approve kiya ja chuka hai.';
  end if;

  update public.bookings
  set drop_approved_by = me,
      drop_approved_at = now(),
      drop_approval_note = btrim(p_note),
      payment_hold = false,
      hold_until = null,
      release_after = now() + interval '24 hours'
  where id = p_booking;

  return jsonb_build_object('approved', true, 'release_after', now() + interval '24 hours');
end
$function$
"
assign_booking,p_request_id uuid,"CREATE OR REPLACE FUNCTION public.assign_booking(p_request_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r  booking_requests%rowtype;
  b  bookings%rowtype;
  v  vehicles%rowtype;
  pa payout_accounts%rowtype;
begin
  select * into r from booking_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request nahi mili';
  end if;

  select * into b from bookings where id = r.booking_id for update;
  if not (b.agent_id = auth.uid() or is_admin()) then
    raise exception 'Sirf booking ka agent assign kar sakta hai';
  end if;
  if b.status <> 'open' then
    raise exception 'Yeh booking pehle hi assign ya band ho chuki hai';
  end if;
  if r.status <> 'pending' then
    raise exception 'Yeh request ab valid nahi hai';
  end if;

  select * into v from vehicles where id = r.vehicle_id;
  if v.status <> 'approved'
     or v.vehicle_type_id <> b.vehicle_type_id
     or not (b.required_features <@ v.features) then
    raise exception 'Driver ki gaadi ab booking se match nahi karti';
  end if;

  if not _ride_allowed(b.agent_id) then
    raise exception 'Agent ki free ride limit khatam ya subscription active nahi hai';
  end if;
  if not _ride_allowed(r.driver_id) then
    raise exception 'Driver ki free ride limit khatam ya subscription active nahi hai';
  end if;

  if b.commission > 0 then
    select * into pa from payout_accounts
    where user_id = b.agent_id and is_active and verified limit 1;
    if not found then
      raise exception 'Commission lene ke liye pehle apna payment account verify karwayein';
    end if;
  end if;

  update bookings
     set status = 'assigned',
         assigned_driver_id  = r.driver_id,
         assigned_vehicle_id = r.vehicle_id,
         assigned_at = now()
   where id = b.id;

  update booking_requests
     set status = case when id = r.id then 'accepted'::request_status else 'rejected'::request_status end
   where booking_id = b.id and status = 'pending';

  perform consume_ride(b.agent_id);
  perform consume_ride(r.driver_id);

  if b.commission > 0 then
    insert into commission_payments (booking_id, payer_id, receiver_id, amount, payee_account_id)
    values (b.id, r.driver_id, b.agent_id, b.commission, pa.id);
  end if;

  update vehicle_availability set status = 'booked'
  where vehicle_id = r.vehicle_id and status = 'active';
end $function$
"
booking_guard,,"CREATE OR REPLACE FUNCTION public.booking_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare
  pct       numeric := setting_num('max_commission_percent');
  check_now boolean := true;
begin
  new.from_city := initcap(btrim(new.from_city));
  new.to_city   := initcap(btrim(new.to_city));

  if tg_op = 'UPDATE' then
    check_now := (new.commission  is distinct from old.commission
               or new.driver_rate is distinct from old.driver_rate);
  end if;
  if check_now and new.commission * (100 - pct) > new.driver_rate * pct then
    raise exception 'Commission booking total ke % %% se zyada nahi ho sakta', pct;
  end if;
  if new.offered_to is not null and new.offered_to = new.agent_id then
    raise exception 'Apne aap ko booking offer nahi kar sakte';
  end if;

  if tg_op = 'INSERT' then
    if is_client() and not is_admin() then
      new.agent_id            := auth.uid();
      new.status              := 'open';
      new.assigned_driver_id  := null;
      new.assigned_vehicle_id := null;
      new.assigned_at         := null;
      if not is_verified() then
        raise exception 'Booking post karne ke liye KYC approved hona zaroori hai';
      end if;
      if not has_valid_plan() then
        raise exception 'Free trial ya subscription khatam. Booking post karne ke liye subscription lein';
      end if;
      if not can_take_ride() then
        raise exception 'Is mahine ki free ride limit khatam. Subscription lein ya agle mahine ka intezaar karein';
      end if;
      if new.pickup_time <= now() then
        raise exception 'Pickup time aage ka hona chahiye';
      end if;
    end if;
  else
    new.updated_at := now();
    if is_client() and not is_admin() then
      if new.status              is distinct from old.status
         or new.assigned_driver_id  is distinct from old.assigned_driver_id
         or new.assigned_vehicle_id is distinct from old.assigned_vehicle_id
         or new.assigned_at         is distinct from old.assigned_at
         or new.agent_id            is distinct from old.agent_id then
        raise exception 'Status aur assignment sirf app ke buttons se badal sakte hain';
      end if;

      if new.driver_rate      is distinct from old.driver_rate
         or new.commission       is distinct from old.commission
         or new.vehicle_type_id  is distinct from old.vehicle_type_id
         or new.required_features is distinct from old.required_features
         or new.from_city        is distinct from old.from_city
         or new.to_city          is distinct from old.to_city
         or new.pickup_time      is distinct from old.pickup_time
         or new.offered_to       is distinct from old.offered_to then
        if old.status <> 'open' then
          raise exception 'Assign hone ke baad rate, commission aur route badal nahi sakte';
        end if;
        if booking_has_requests(old.id) then
          raise exception 'Drivers ke requests aa chuke hain. Rate ya route badalna ho to booking cancel karke nayi banayein';
        end if;
      end if;
    end if;
  end if;
  return new;
end $function$
"
commission_guard,,"CREATE OR REPLACE FUNCTION public.commission_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if is_client() and not is_admin() then
    if old.status = 'paid' then
      raise exception 'Paid commission badla nahi ja sakta';
    end if;
    if new.booking_id       is distinct from old.booking_id
       or new.payer_id         is distinct from old.payer_id
       or new.receiver_id      is distinct from old.receiver_id
       or new.amount           is distinct from old.amount
       or new.payee_account_id is distinct from old.payee_account_id
       or new.status           is distinct from old.status then
      raise exception 'Amount, payer, receiver aur status badalna allowed nahi hai';
    end if;

    if auth.uid() = old.payer_id then
      if new.agent_confirmed_at is distinct from old.agent_confirmed_at then
        raise exception 'Agent ki confirmation driver nahi de sakta';
      end if;
      if old.driver_confirmed_at is not null and (
            new.driver_confirmed_at is distinct from old.driver_confirmed_at
         or new.utr_number          is distinct from old.utr_number
         or new.payment_method      is distinct from old.payment_method
         or new.screenshot_url      is distinct from old.screenshot_url) then
        raise exception 'Aap payment confirm kar chuke hain, ab badal nahi sakte';
      end if;
      if new.driver_confirmed_at is not null and old.driver_confirmed_at is null then
        new.driver_confirmed_at := now();
        if new.payment_method is null then
          raise exception 'Payment ka tarika (UPI ya cash) chunein';
        end if;
        if new.payment_method = 'upi' and new.utr_number is null and new.screenshot_url is null then
          raise exception 'UPI payment ka UTR number ya screenshot dena zaroori hai';
        end if;
      end if;
    elsif auth.uid() = old.receiver_id then
      if new.payment_method is distinct from old.payment_method
         or new.utr_number is distinct from old.utr_number
         or new.screenshot_url is distinct from old.screenshot_url
         or new.driver_confirmed_at is distinct from old.driver_confirmed_at then
        raise exception 'Agent sirf paisa mil gaya confirm kar sakta hai';
      end if;
      if old.agent_confirmed_at is not null
         and new.agent_confirmed_at is distinct from old.agent_confirmed_at then
        raise exception 'Aap confirm kar chuke hain, ab badal nahi sakte';
      end if;
      if new.agent_confirmed_at is not null and old.agent_confirmed_at is null then
        new.agent_confirmed_at := now();
      end if;
    else
      raise exception 'Aapko is commission ko badalne ka haq nahi hai';
    end if;
  end if;

  if new.utr_number is not null then
    new.utr_number := upper(btrim(new.utr_number));
  end if;
  if new.status = 'pending'
     and new.driver_confirmed_at is not null
     and new.agent_confirmed_at is not null then
    new.status := 'paid';
  end if;
  new.updated_at := now();
  return new;
end
$function$
"
complete_booking,"p_booking uuid, p_lat double precision, p_lon double precision","CREATE OR REPLACE FUNCTION public.complete_booking(p_booking uuid, p_lat double precision DEFAULT NULL::double precision, p_lon double precision DEFAULT NULL::double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b public.bookings%rowtype;
  me uuid := auth.uid();
  is_driver boolean;
  dist double precision;
  ver boolean;
  keep_hold boolean;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking nahi mili.'; end if;
  if me is null or (me <> b.agent_id and me is distinct from b.assigned_driver_id) then
    raise exception 'Aap is booking ko poori nahi kar sakte.';
  end if;
  if b.status <> 'started' then
    raise exception 'Trip start nahi hui ya pehle hi poori ho chuki hai.';
  end if;

  is_driver := (me = b.assigned_driver_id);
  if is_driver and p_lat is not null and p_lon is not null and b.to_lat is not null and b.to_lon is not null then
    dist := public.tc_haversine_km(p_lat, p_lon, b.to_lat, b.to_lon);
    ver := dist <= 30;
  end if;

  keep_hold := (not is_driver) or (ver is distinct from true);
  update public.bookings
  set status = 'completed',
      completed_by = me,
      completed_at = now(),
      driver_confirmed_at = case when is_driver then now() else null end,
      payment_hold = keep_hold,
      hold_until = case when keep_hold then now() + interval '48 hours' else null end,
      release_after = case when keep_hold then null else now() + interval '24 hours' end,
      drop_distance_km = dist,
      drop_verified = ver,
      drop_approved_by = null,
      drop_approved_at = null,
      drop_approval_note = null
  where id = p_booking;

  if is_driver then
    begin
      insert into public.user_notifications (user_id, kind, title, body, link)
      values (b.agent_id, 'booking_update', 'Driver ne trip poori mark ki',
        b.from_city || ' → ' || b.to_city || ' (TC' || coalesce(b.booking_no::text, '') || ')',
        '/bookings/' || b.id);
    exception when others then null;
    end;
  else
    begin
      insert into public.user_notifications (user_id, kind, title, body, link)
      values (b.assigned_driver_id, 'booking_update', 'Agent ne trip poori mark ki, drop confirm karein',
        b.from_city || ' → ' || b.to_city || ' (TC' || coalesce(b.booking_no::text, '') || ')',
        '/bookings/' || b.id);
    exception when others then null;
    end;
  end if;

  return jsonb_build_object('hold', keep_hold, 'drop_verified', ver, 'distance_km', dist,
    'approval_required', keep_hold and is_driver);
end
$function$
"
confirm_drop,"p_booking uuid, p_lat double precision, p_lon double precision","CREATE OR REPLACE FUNCTION public.confirm_drop(p_booking uuid, p_lat double precision DEFAULT NULL::double precision, p_lon double precision DEFAULT NULL::double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  b public.bookings%rowtype;
  me uuid := auth.uid();
  dist double precision;
  ver boolean;
  keep_hold boolean;
BEGIN
  SELECT * INTO b
  FROM public.bookings
  WHERE id = p_booking
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking nahi mili.';
  END IF;

  IF me IS NULL OR me IS DISTINCT FROM b.assigned_driver_id THEN
    RAISE EXCEPTION 'Sirf assigned driver drop confirm kar sakta hai.';
  END IF;

  IF b.status <> 'completed' OR NOT b.payment_hold THEN
    RAISE EXCEPTION 'Is booking me drop confirmation ki zarurat nahi hai.';
  END IF;

  IF b.driver_confirmed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Drop confirmation pehle hi submit ho chuki hai. GPS exception ke liye agent/admin approval zaroori hai.';
  END IF;

  IF p_lat IS NOT NULL AND p_lon IS NOT NULL
     AND b.to_lat IS NOT NULL AND b.to_lon IS NOT NULL THEN
    dist := public.tc_haversine_km(
      p_lat, p_lon, b.to_lat, b.to_lon
    );
    ver := dist <= 30;
  END IF;

  keep_hold := (ver IS DISTINCT FROM true);

  UPDATE public.bookings
  SET driver_confirmed_at = now(),
      payment_hold = keep_hold,
      hold_until = CASE
        WHEN keep_hold THEN now() + interval '48 hours'
        ELSE NULL
      END,
      release_after = CASE
        WHEN keep_hold THEN NULL
        ELSE now() + interval '24 hours'
      END,
      drop_distance_km = dist,
      drop_verified = ver,
      drop_approved_by = NULL,
      drop_approved_at = NULL,
      drop_approval_note = NULL
  WHERE id = p_booking;

  BEGIN
    INSERT INTO public.user_notifications
      (user_id, kind, title, body, link)
    VALUES (
      b.agent_id,
      'booking_update',
      CASE WHEN keep_hold
        THEN 'Driver ne drop confirm kiya; approval zaroori hai'
        ELSE 'Driver ne drop confirm kar diya'
      END,
      CASE WHEN keep_hold
        THEN 'GPS verify nahi hua. Agent/admin approval zaroori hai.'
        ELSE 'Commission 24 ghante baad release hone layak hogi.'
      END,
      '/bookings/' || b.id
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN jsonb_build_object(
    'drop_verified', ver,
    'distance_km', dist,
    'hold', keep_hold,
    'approval_required', keep_hold
  );
END;
$function$
"
i_requested,p_booking uuid,"CREATE OR REPLACE FUNCTION public.i_requested(p_booking uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from booking_requests where booking_id = p_booking and driver_id = auth.uid())
$function$
"
is_assigned_to_me,p_booking uuid,"CREATE OR REPLACE FUNCTION public.is_assigned_to_me(p_booking uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from bookings where id = p_booking and assigned_driver_id = auth.uid())
$function$
"
owns_booking,p_booking uuid,"CREATE OR REPLACE FUNCTION public.owns_booking(p_booking uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from bookings where id = p_booking and agent_id = auth.uid())
$function$
"