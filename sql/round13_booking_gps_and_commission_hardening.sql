-- TaxiConnect Round 13: GPS drop review, completion RPC hardening, commission dispute fix
-- Run once in Supabase SQL Editor after Round 12.
-- This changes booking workflow metadata and RPC logic; it does not move or hold real funds.

BEGIN;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS drop_approved_by uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS drop_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS drop_approval_note text;

COMMENT ON COLUMN public.bookings.drop_approved_by IS 'Agent/Admin who approved a GPS-unverified drop';
COMMENT ON COLUMN public.bookings.drop_approved_at IS 'Time GPS-unverified drop was approved';
COMMENT ON COLUMN public.bookings.drop_approval_note IS 'Reason recorded for GPS-unverified drop approval';

-- Only pending commissions can become paid automatically from the two confirmations.
-- A disputed commission must be explicitly resolved by an admin.
CREATE OR REPLACE FUNCTION public.commission_guard()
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
$function$;

-- Direct completion through this general-purpose RPC is no longer allowed.
-- Completion must go through complete_booking(), which applies GPS/payment-hold rules.
CREATE OR REPLACE FUNCTION public.set_booking_status(p_booking uuid, p_status public.booking_status)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  b public.bookings%rowtype;
  uid uuid := auth.uid();
  adm boolean := public.is_admin();
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking nahi mili'; end if;

  if p_status = 'cancelled' then
    if not (adm or b.agent_id = uid) then
      raise exception 'Sirf agent booking cancel kar sakta hai';
    end if;
    if b.status not in ('open', 'assigned') then
      raise exception 'Is stage par booking cancel nahi ho sakti';
    end if;
  elsif p_status = 'started' then
    if not (adm or b.assigned_driver_id = uid) then
      raise exception 'Sirf assign hua driver trip start kar sakta hai';
    end if;
    if b.status <> 'assigned' then
      raise exception 'Trip sirf assigned booking par start ho sakti hai';
    end if;
  elsif p_status = 'completed' then
    raise exception 'Trip complete karne ke liye complete_booking action use karein';
  else
    raise exception 'Galat status';
  end if;

  update public.bookings set status = p_status where id = p_booking;

  if p_status = 'cancelled' then
    update public.booking_requests set status = 'rejected'
    where booking_id = p_booking and status = 'pending';
    delete from public.commission_payments
    where booking_id = p_booking and status = 'pending' and driver_confirmed_at is null;
  end if;
end
$function$;

-- A valid driver GPS check (<=30 km) permits the normal 24-hour release window.
-- Missing/invalid GPS leaves payment_hold=true until agent/admin approval.
CREATE OR REPLACE FUNCTION public.complete_booking(
  p_booking uuid,
  p_lat double precision DEFAULT NULL,
  p_lon double precision DEFAULT NULL
)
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
$function$;

-- Driver confirmation with invalid/missing GPS is recorded but does NOT release the hold.
CREATE OR REPLACE FUNCTION public.confirm_drop(
  p_booking uuid,
  p_lat double precision DEFAULT NULL,
  p_lon double precision DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  b public.bookings%rowtype;
  me uuid := auth.uid();
  dist double precision;
  ver boolean;
  keep_hold boolean;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking nahi mili.'; end if;
  if me is null or me is distinct from b.assigned_driver_id then
    raise exception 'Sirf assigned driver drop confirm kar sakta hai.';
  end if;
  if b.status <> 'completed' or not b.payment_hold then
    raise exception 'Is booking me drop confirm karne ki zarurat nahi hai.';
  end if;
  if p_lat is not null and p_lon is not null and b.to_lat is not null and b.to_lon is not null then
    dist := public.tc_haversine_km(p_lat, p_lon, b.to_lat, b.to_lon);
    ver := dist <= 30;
  end if;

  keep_hold := (ver is distinct from true);
  update public.bookings
  set driver_confirmed_at = coalesce(driver_confirmed_at, now()),
      payment_hold = keep_hold,
      hold_until = case when keep_hold then now() + interval '48 hours' else null end,
      release_after = case when keep_hold then null else now() + interval '24 hours' end,
      drop_distance_km = dist,
      drop_verified = ver,
      drop_approved_by = null,
      drop_approved_at = null,
      drop_approval_note = null
  where id = p_booking;

  begin
    insert into public.user_notifications (user_id, kind, title, body, link)
    values (b.agent_id, 'booking_update',
      case when keep_hold then 'Driver ne drop confirm kiya; approval zaroori hai' else 'Driver ne drop confirm kar diya' end,
      case when keep_hold then 'GPS verify nahi hua. Approval ke baad hi 24-hour release window shuru hogi.'
           else 'Commission 24 ghante baad release hone layak hogi (TC' || coalesce(b.booking_no::text, '') || ')' end,
      '/bookings/' || b.id);
  exception when others then null;
  end;

  return jsonb_build_object('drop_verified', ver, 'distance_km', dist,
    'hold', keep_hold, 'approval_required', keep_hold);
end
$function$;

-- Agent for this booking or an active admin may approve a GPS exception.
-- Driver must have submitted drop confirmation first.
CREATE OR REPLACE FUNCTION public.approve_drop_exception(p_booking uuid, p_note text)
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
$function$;

REVOKE ALL ON FUNCTION public.approve_drop_exception(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.approve_drop_exception(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.approve_drop_exception(uuid, text) TO authenticated;

COMMIT;
