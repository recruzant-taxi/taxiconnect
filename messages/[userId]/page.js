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
  const bottomRef = useRef(null);
  const autoShared = useRef(false);
  const loadingRef = useRef(false);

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

  // Booking ya khali gaadi ki jaankari upar dikhane ke liye
  useEffect(() => {
    if (!session || !ctx) return;
    if (ctx.booking) {
      supabase
        .from('bookings')
        .select('id, booking_no, status, trip_type, from_city, to_city, from_lat, from_lon, to_lat, to_lon, pickup_time, pickup_address, trip_days, total_amount, driver_rate, commission, agent_id, assigned_driver_id')
        .eq('id', ctx.booking)
        .maybeSingle()
        .then(({ data }) => setBooking(data));
    } else if (ctx.availability) {
      supabase
        .from('vehicle_availability')
        .select('id, driver_id, from_city, to_city, lat, lon, available_from, available_till, expected_price')
        .eq('id', ctx.availability)
        .maybeSingle()
        .then(({ data }) => setAvail(data));
    }
  }, [session, ctx]);

  const load = useCallback(async () => {
    if (!session || !valid || !ctx || loadingRef.current) return;
    loadingRef.current = true;
    const me = session.user.id;
    let q = supabase
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${me},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${me})`);
    if (ctx.booking) q = q.eq('booking_id', ctx.booking);
    else if (ctx.availability) q = q.eq('availability_id', ctx.availability);
    else q = q.is('booking_id', null).is('availability_id', null);
    try {
      const { data, error: err } = await q.order('created_at', { ascending: true }).limit(100);
      if (err) {
        setError(err.message);
        setMsgs((current) => current === undefined ? [] : current);
        return;
      }
      setError('');
      setMsgs(data || []);
      const unread = (data || []).filter((m) => m.receiver_id === me && !m.read_at).map((m) => m.id);
      if (unread.length) {
        await supabase.from('messages').update({ read_at: new Date().toISOString() }).in('id', unread);
      }
    } catch (err) {
      setError(err?.message || 'Chat load nahi ho paayi. Dobara koshish karein.');
      setMsgs((current) => current === undefined ? [] : current);
    } finally {
      loadingRef.current = false;
    }
  }, [session, userId, valid, ctx]);

  useEffect(() => {
    // Do not create a realtime channel until auth, route params and chat context
    // are ready. On the first render session is undefined and ctx is null;
    // reading session.user.id here crashed the chat page before it could open.
    if (!session || !valid || !ctx) return;

    load();
    // 5-second full-table polling caused unnecessary requests and UI jank.
    // Refresh less often and only while the chat tab is visible.
    const channel = supabase
      .channel(`chat-${session.user.id}-${userId}-${ctx.booking || ctx.availability || 'direct'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (payload) => {
        const row = payload.new || payload.old;
        if (!row) return;
        const isPair = (row.sender_id === session.user.id && row.receiver_id === userId)
          || (row.sender_id === userId && row.receiver_id === session.user.id);
        const isThread = ctx.booking ? row.booking_id === ctx.booking
          : ctx.availability ? row.availability_id === ctx.availability
          : !row.booking_id && !row.availability_id;
        if (isPair && isThread) load();
      })
      .subscribe();
    // Realtime handles normal refreshes; this low-frequency fallback recovers
    // after a dropped websocket without hammering Supabase every few seconds.
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 45000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [load]);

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
    if (sending) return false;
    setSending(true);
    setError('');
    try {
      const { error: err } = await supabase.from('messages').insert({ sender_id: me, receiver_id: userId, ...row });
      if (err) {
        setError(err.message);
        return false;
      }
      await load();
      return true;
    } catch (err) {
      setError(err?.message || 'Message nahi bheja ja saka. Dobara koshish karein.');
      return false;
    } finally {
      setSending(false);
    }
  }

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (await insertMessage({ body, booking_id: ctx.booking, availability_id: ctx.availability })) setText('');
  }

  async function shareBooking(b) {
    const body = `📎 Booking shared: TC${b.booking_no || ''} · ${b.from_city} → ${b.to_city}, ${formatDateTime(b.pickup_time)}, ${formatMoney(b.total_amount)}`;
    if (await insertMessage({ body, booking_id: b.id, availability_id: ctx.availability })) setShareOpen(false);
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
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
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
        fromCoord={booking ? { lat: booking.from_lat, lon: booking.from_lon } : avail ? { lat: avail.lat, lon: avail.lon } : null}
        toCoord={booking ? { lat: booking.to_lat, lon: booking.to_lon } : null}
      />
    </div>
  );
}
