'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { BOOKING_STATUS, UUID_RE } from '@/lib/labels';
import { formatDateTime, formatMoney, formatTime } from '@/lib/format';
import MapModal from '@/components/MapModal';
import { useT } from '@/lib/i18n/provider';
import { usePolling } from '@/lib/usePolling';

const PAY_TEXT = {
  requested: 'Payment link bheja gaya',
  paid_held: 'Payment ho gaya (safe hold me)',
  released: 'Agent ko release ho gaya',
  refunded: 'Wapas (refund) ho gaya',
  forfeited: 'Commission wapas nahi hua',
  cancelled: 'Cancel',
};

// Message me "/pay/<id>" ho to button banata hai
function MessageBody({ body, mine, label }) {
  const parts = String(body || '').split(/(\/pay\/[0-9a-f-]{36})/);
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((part, i) =>
        /^\/pay\/[0-9a-f-]{36}$/.test(part) ? (
          <Link key={i} href={part} className={`mt-1 inline-block rounded-xl px-3 py-1.5 text-xs font-bold ${mine ? 'bg-accent text-brand-dark' : 'bg-brand text-white'}`}>
            {label}
          </Link>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </p>
  );
}

export default function ChatThreadPage() {
  const tx = useT();
  const { userId } = useParams();
  const router = useRouter();
  const session = useSession();

  const [other, setOther] = useState(null);
  const [msgs, setMsgs] = useState(undefined);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [ctx, setCtx] = useState(null); // { booking, availability, share }
  const [booking, setBooking] = useState(null);
  const [avail, setAvail] = useState(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [mine, setMine] = useState(undefined); // meri open bookings (share ke liye)
  const [payment, setPayment] = useState(null); // is booking par is driver ka payment
  const [request, setRequest] = useState(null); // is driver ka accept (request)
  const [actBusy, setActBusy] = useState('');
  const [actMsg, setActMsg] = useState(null);
  const bottomRef = useRef(null);
  const autoShared = useRef(false);

  const valid = typeof userId === 'string' && UUID_RE.test(userId);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const booking = p.get('booking');
    const availability = p.get('availability');
    setCtx({
      booking: booking && UUID_RE.test(booking) ? booking : null,
      availability: availability && UUID_RE.test(availability) ? availability : null,
      share: p.get('share') === '1',
    });
  }, []);

  useEffect(() => {
    if (!session || !valid) return;
    supabase
      .from('public_profiles')
      .select('id, full_name, role, city')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => setOther(data));
  }, [session, userId, valid]);

  // Booking ya khali gaadi ki jaankari upar dikhane ke liye (aur payment/accept ki sthiti)
  const loadBooking = useCallback(async () => {
    if (!session || !ctx) return;
    if (ctx.booking) {
      const { data } = await supabase
        .from('bookings')
        .select('id, booking_no, status, trip_type, from_city, to_city, pickup_time, pickup_address, trip_days, total_amount, driver_rate, commission, agent_id, assigned_driver_id')
        .eq('id', ctx.booking)
        .maybeSingle();
      setBooking(data);
      if (data) {
        const meId = session.user.id;
        const driver = data.agent_id === meId ? userId : meId;
        const [p, r] = await Promise.all([
          supabase.from('booking_payments').select('*').eq('booking_id', ctx.booking).eq('payer_id', driver).order('created_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('booking_requests').select('id, vehicle_id').eq('booking_id', ctx.booking).eq('driver_id', driver).maybeSingle(),
        ]);
        setPayment(p.data || null);
        setRequest(r.data || null);
      }
    } else if (ctx.availability) {
      const { data } = await supabase
        .from('vehicle_availability')
        .select('id, driver_id, from_city, to_city, available_from, available_till, expected_price')
        .eq('id', ctx.availability)
        .maybeSingle();
      setAvail(data);
    }
  }, [session, ctx, userId]);

  useEffect(() => {
    loadBooking();
  }, [loadBooking]);
  usePolling(loadBooking, 12000);

  const load = useCallback(async () => {
    if (!session || !valid || !ctx) return;
    const me = session.user.id;
    let q = supabase
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${me},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${me})`);
    if (ctx.booking) q = q.eq('booking_id', ctx.booking);
    else if (ctx.availability) q = q.eq('availability_id', ctx.availability);
    else q = q.is('booking_id', null).is('availability_id', null);
    const { data, error: err } = await q.order('created_at', { ascending: true }).limit(300);
    if (err) {
      setError(err.message);
      setMsgs([]);
      return;
    }
    setMsgs(data || []);
    const unread = (data || []).filter((m) => m.receiver_id === me && !m.read_at).map((m) => m.id);
    if (unread.length) {
      await supabase.from('messages').update({ read_at: new Date().toISOString() }).in('id', unread);
    }
  }, [session, userId, valid, ctx]);

  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, 6000);

  const count = msgs ? msgs.length : 0;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [count]);

  async function openShare() {
    setShareOpen((v) => !v);
    if (mine === undefined && session) {
      const { data } = await supabase
        .from('bookings')
        .select('id, booking_no, from_city, to_city, pickup_time, total_amount, trip_type')
        .eq('agent_id', session.user.id)
        .eq('status', 'open')
        .gt('pickup_time', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(30);
      setMine(data || []);
    }
  }
  useEffect(() => {
    if (ctx && ctx.share && ctx.availability && session && !autoShared.current) {
      autoShared.current = true;
      openShare();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, session]);

  if (!valid) return <div className="card text-sm text-slate-700">{tx("Yeh chat link sahi nahi hai.")}</div>;
  if (session === undefined || !ctx || (session && msgs === undefined)) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;

  const me = session.user.id;

  async function insertMessage(row) {
    setSending(true);
    setError('');
    const { error: err } = await supabase.from('messages').insert({ sender_id: me, receiver_id: userId, ...row });
    setSending(false);
    if (err) {
      setError(err.message);
      return false;
    }
    await load();
    return true;
  }

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (await insertMessage({ body, booking_id: ctx.booking, availability_id: ctx.availability })) setText('');
  }

  async function shareBooking(b) {
    const body = `📎 Booking share ki: TC${b.booking_no || ''} · ${b.from_city} → ${b.to_city}, ${formatDateTime(b.pickup_time)}, ${formatMoney(b.total_amount)}`;
    if (await insertMessage({ body, booking_id: b.id, availability_id: ctx.availability })) setShareOpen(false);
  }

  async function rpcAction(name, params, okText) {
    setActBusy(name);
    setActMsg(null);
    const { error: err } = await supabase.rpc(name, params);
    setActBusy('');
    if (err) {
      setActMsg({ type: 'err', text: err.message });
      return false;
    }
    setActMsg({ type: 'ok', text: okText });
    await Promise.all([loadBooking(), load()]);
    return true;
  }
  const sendPaymentLink = () =>
    rpcAction('request_payment', { p_booking: ctx.booking, p_driver: userId }, tx('Payment link driver ko bhej diya gaya.'));
  async function assignDriver() {
    if (!window.confirm(tx('Is driver ko booking assign karni hai?'))) return;
    setActBusy('assign');
    setActMsg(null);
    const { error: err } = await supabase.rpc('assign_booking', { p_request_id: request.id });
    if (err) {
      setActBusy('');
      setActMsg({ type: 'err', text: err.message });
      return;
    }
    await supabase.rpc('share_customer_details', { p_booking: ctx.booking });
    setActBusy('');
    setActMsg({ type: 'ok', text: tx('Booking assign ho gayi. Customer ki details driver ko chat me bhej di gayi.') });
    await Promise.all([loadBooking(), load()]);
  }

  const iAmAgent = booking && booking.agent_id === me;
  const st = booking ? BOOKING_STATUS[booking.status] || BOOKING_STATUS.open : null;
  const round = booking && booking.trip_type === 'round_trip';
  const iOwnVehiclePost = avail && avail.driver_id === me;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Link href="/messages" className="text-sm text-brand">{tx("← Chat")}</Link>
        <h1 className="text-xl font-bold text-slate-800">{other?.full_name || tx("User")}</h1>
        {other?.city && <p className="text-xs text-slate-500">{other.city}</p>}
      </div>

      {booking && (
        <div className="card space-y-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">
              {tx("ID: TC")}{booking.booking_no} · {round ? tx("Round Trip") : tx("One Way")}
            </p>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.cls}`}>{tx(st.text)}</span>
          </div>
          <p className="font-bold text-slate-800">{booking.from_city} {round ? '⇄' : '→'} {booking.to_city}</p>
          <p className="text-xs font-semibold text-red-500">{formatDateTime(booking.pickup_time)}</p>
          <div className="grid grid-cols-3 gap-2">
            <div className="stat"><p className="text-sm font-bold">{formatMoney(booking.total_amount)}</p><p className="text-[11px] text-slate-500">{tx("Total")}</p></div>
            <div className="stat"><p className="text-sm font-bold text-green-700">{formatMoney(booking.driver_rate)}</p><p className="text-[11px] text-slate-500">{tx("Driver ka rate")}</p></div>
            <div className="stat"><p className="text-sm font-bold text-red-500">{formatMoney(booking.commission)}</p><p className="text-[11px] text-slate-500">{tx("Commission")}</p></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setMapOpen(true)} className="btn-ghost px-3 py-2 text-xs">{tx("Map dekhein")}</button>
            <Link href={`/bookings/${booking.id}`} className="btn-ghost px-3 py-2 text-xs">{tx("Booking dekhein")}</Link>
            {!iAmAgent && booking.status === 'open' && (
              <Link href={`/bookings/${booking.id}#accept`} className="btn-primary px-3 py-2 text-xs">{tx("Accept karein")}</Link>
            )}
            {iAmAgent && booking.status === 'open' && (
              <Link href={`/bookings/${booking.id}/edit`} className="btn-dark px-3 py-2 text-xs">{tx("Edit")}</Link>
            )}
            {booking.status !== 'open' && (
              <Link href={`/bookings/${booking.id}#payment`} className="btn-dark px-3 py-2 text-xs">{tx("Payment")}</Link>
            )}
          </div>

          {payment && (
            <p className="rounded-xl bg-surface px-3 py-2 text-xs font-semibold text-slate-700">
              {tx("Payment:")} {tx(PAY_TEXT[payment.status] || payment.status)} · {formatMoney(payment.amount)}
            </p>
          )}

          {iAmAgent && booking.status === 'open' && (
            <div className="space-y-2 rounded-2xl bg-amber-50 p-3">
              <p className="text-xs font-semibold text-amber-900">{tx("Is driver ke saath aage badhein:")}</p>
              <div className="flex flex-wrap gap-2">
                {Number(booking.commission) > 0 && (!payment || payment.status === 'requested') && (
                  <button onClick={sendPaymentLink} disabled={actBusy === 'request_payment'} className="btn-primary px-3 py-2 text-xs">
                    {payment ? tx("Payment link dobara bhejein") : tx("Payment details share karein")}
                  </button>
                )}
                {request ? (
                  <button onClick={assignDriver} disabled={actBusy === 'assign'} className="btn-dark px-3 py-2 text-xs">{tx("Assign karein")}</button>
                ) : (
                  <span className="text-xs text-amber-800">{tx("Driver ne abhi booking accept nahi ki, isliye assign abhi nahi ho sakta.")}</span>
                )}
              </div>
            </div>
          )}

          {!iAmAgent && booking.status === 'open' && payment && payment.status === 'requested' && (
            <Link href={`/pay/${payment.id}`} className="btn-primary w-full">{tx("Payment karein")}</Link>
          )}
          {booking.assigned_driver_id && booking.assigned_driver_id === (iAmAgent ? userId : me) && ['assigned', 'started'].includes(booking.status) && (
            <p className="rounded-xl bg-green-50 px-3 py-2 text-xs font-semibold text-green-800">{tx("Assigned: customer ki details chat me hain.")}</p>
          )}
          {actMsg && (
            <p className={`rounded-xl px-3 py-2 text-xs ${actMsg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{actMsg.text}</p>
          )}
        </div>
      )}

      {avail && (
        <div className="card space-y-2 p-4">
          <p className="text-xs font-semibold text-slate-500">{tx("Khali gaadi")}{iOwnVehiclePost ? tx(" · Aapki post") : ''}</p>
          <p className="font-bold text-slate-800">{avail.from_city}{avail.to_city ? ` → ${avail.to_city}` : tx(" → kahin bhi")}</p>
          <p className="text-xs text-slate-600">
            {formatDateTime(avail.available_from)} {" "}{tx("se")}{" "}{formatDateTime(avail.available_till)} {" "}{tx("tak")}{avail.expected_price !== null && avail.expected_price !== undefined ? tx(" · Expected {0}", [formatMoney(avail.expected_price)]) : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            {avail.to_city && <button onClick={() => setMapOpen(true)} className="btn-ghost px-3 py-2 text-xs">{tx("Map dekhein")}</button>}
            {!iOwnVehiclePost && (
              <>
                <button onClick={openShare} className="btn-primary px-3 py-2 text-xs">{tx("Meri booking share karein")}</button>
                <Link
                  href={`/bookings/new?offer=${userId}&from=${encodeURIComponent(avail.from_city)}&to=${encodeURIComponent(avail.to_city || '')}`}
                  className="btn-ghost px-3 py-2 text-xs"
                >
                  {tx("Nayi booking dein")}</Link>
              </>
            )}
          </div>
          <p className="text-xs text-slate-500">{tx("Booking post karna zaroori nahi, aap chat karke bhi baat pakki kar sakte hain.")}</p>
        </div>
      )}

      {shareOpen && avail && !iOwnVehiclePost && (
        <div className="card space-y-2 p-4">
          <h2 className="text-sm font-bold text-slate-800">{tx("Apni kaunsi booking bhejni hai?")}</h2>
          {mine === undefined && <p className="text-sm text-slate-500">{tx("Load ho raha hai...")}</p>}
          {mine && mine.length === 0 && (
            <p className="text-sm text-slate-500">{tx("Aapki koi open booking nahi hai. Chat karke baat kar sakte hain ya nayi booking dein.")}</p>
          )}
          {(mine || []).map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-2 rounded-2xl bg-surface p-3">
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-slate-800">{tx("TC")}{b.booking_no} · {b.from_city} → {b.to_city}</p>
                <p className="text-xs text-slate-500">{formatDateTime(b.pickup_time)} · {formatMoney(b.total_amount)}</p>
              </div>
              <button onClick={() => shareBooking(b)} disabled={sending} className="btn-primary shrink-0 px-3 py-2 text-xs">{tx("Bhejein")}</button>
            </div>
          ))}
        </div>
      )}

      <div className="card h-[45vh] space-y-2 overflow-y-auto bg-slate-50">
        {msgs.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">{tx("Abhi koi message nahi. Pehla message bhejein.")}</p>
        )}
        {msgs.map((m) => {
          const mineMsg = m.sender_id === me;
          return (
            <div key={m.id} className={`flex ${mineMsg ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mineMsg ? 'bg-brand text-white' : 'bg-white text-slate-800 shadow-sm'}`}>
                <MessageBody body={m.body} mine={mineMsg} label={tx("Payment karein")} />
                {m.booking_id && ctx.availability && (
                  <Link href={`/bookings/${m.booking_id}`} className={`mt-1 inline-block text-xs font-semibold underline ${mineMsg ? 'text-accent' : 'text-brand'}`}>
                    {tx("Booking dekhein")}</Link>
                )}
                <p className={`mt-1 text-[10px] ${mineMsg ? 'text-blue-200' : 'text-slate-400'}`}>
                  {formatTime(m.created_at)}{mineMsg && m.read_at ? tx(" · dekha") : ''}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <form onSubmit={send} className="flex gap-2">
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("Message likhein...")} maxLength={2000} />
        <button type="submit" disabled={sending || !text.trim()} className="btn-primary">{tx("Bhejein")}</button>
      </form>

      <MapModal
        open={mapOpen}
        onClose={() => setMapOpen(false)}
        from={booking ? booking.from_city : avail ? avail.from_city : ''}
        to={booking ? booking.to_city : avail ? avail.to_city : ''}
        pickupAddress={booking ? booking.pickup_address : null}
        tripDays={booking ? booking.trip_days : 1}
      />
    </div>
  );
}
