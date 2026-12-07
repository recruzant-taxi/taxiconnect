'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { formatTime } from '@/lib/format';
import CardSkeleton from '@/components/Skeleton';
import { useT } from '@/lib/i18n/provider';

// Har chat ek booking ya khali gaadi se judi hoti hai (ya general). Alag booking = alag chat.
export default function MessagesPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const [chats, setChats] = useState(undefined);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const loadingRef = useRef(false);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session || loadingRef.current) return;
    loadingRef.current = true;
    const me = session.user.id;
    try {
    const { data, error: err } = await supabase
      .from('messages')
      .select('id, sender_id, receiver_id, body, created_at, read_at, booking_id, availability_id')
      .or(`sender_id.eq.${me},receiver_id.eq.${me}`)
      .order('created_at', { ascending: false })
      .limit(400);
    if (err) {
      setError(err.message);
      setChats([]);
      return;
    }
    setError('');

    const map = new Map();
    (data || []).forEach((m) => {
      const other = m.sender_id === me ? m.receiver_id : m.sender_id;
      const key = `${other}|${m.booking_id || ''}|${m.availability_id || ''}`;
      if (!map.has(key)) map.set(key, { key, other, booking_id: m.booking_id, availability_id: m.availability_id, last: m, unread: 0 });
      if (m.receiver_id === me && !m.read_at) map.get(key).unread += 1;
    });
    const list = [...map.values()];

    const peopleIds = [...new Set(list.map((c) => c.other))];
    const bookingIds = [...new Set(list.map((c) => c.booking_id).filter(Boolean))];
    const availIds = [...new Set(list.map((c) => c.availability_id).filter(Boolean))];
    const [p, b, a] = await Promise.all([
      peopleIds.length ? supabase.from('public_profiles').select('id, full_name, role').in('id', peopleIds) : { data: [] },
      bookingIds.length ? supabase.from('bookings').select('id, booking_no, from_city, to_city, trip_type, status').in('id', bookingIds) : { data: [] },
      availIds.length ? supabase.from('vehicle_availability').select('id, from_city, to_city').in('id', availIds) : { data: [] },
    ]);
    const people = Object.fromEntries((p.data || []).map((x) => [x.id, x]));
    const bookings = Object.fromEntries((b.data || []).map((x) => [x.id, x]));
    const avail = Object.fromEntries((a.data || []).map((x) => [x.id, x]));
    setChats(list.map((c) => ({ ...c, person: people[c.other], booking: bookings[c.booking_id], av: avail[c.availability_id] })));
    } catch (loadError) {
      setError(loadError?.message || 'Chat list load nahi ho saki.');
    } finally {
      loadingRef.current = false;
    }
  }, [session]);

  useEffect(() => {
    if (!session) return undefined;
    load();
    const channel = supabase
      .channel(`chat-list-${session.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => load())
      .subscribe();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 45000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [load, session]);

  if (session === undefined || (session && chats === undefined)) return <CardSkeleton count={4} />;
  if (!session) return null;

  const shown = chats.filter((c) => {
    if (filter === 'booking') return c.booking_id;
    if (filter === 'vehicle') return c.availability_id && !c.booking_id;
    return true;
  });
  const tab = (val, label) => (
    <button key={val} onClick={() => setFilter(val)} className={`seg-item ${filter === val ? 'seg-item-on' : ''}`}>{label}</button>
  );

  return (
    <div className="space-y-4">
      <h1 className="text-center text-lg font-bold text-slate-800">{tx("Chat")}</h1>
      <div className="seg">{tab('all', tx("All"))}{tab('booking', tx("Booking"))}{tab('vehicle', tx("Khali gaadi"))}</div>
      {error && <p className="rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {shown.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          {tx("Abhi koi chat nahi hai. Market me kisi booking ya khali gaadi se Chat dabayein.")}</div>
      ) : (
        <div className="space-y-2">
          {shown.map((c) => {
            const href = `/messages/${c.other}${c.booking_id ? `?booking=${c.booking_id}` : c.availability_id ? `?availability=${c.availability_id}` : ''}`;
            const tag = c.booking_id
              ? `${c.booking ? `TC${c.booking.booking_no || ''} · ${c.booking.from_city} → ${c.booking.to_city}` : tx("Booking")}`
              : c.availability_id
              ? `${tx("Khali gaadi")}${c.av ? ` · ${c.av.from_city}${c.av.to_city ? ` → ${c.av.to_city}` : ''}` : ''}`
              : tx("General");
            return (
              <Link key={c.key} href={href} className="card flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">{c.person?.full_name || tx("User")}</p>
                  <p className="truncate text-xs font-semibold text-brand">{tag}</p>
                  <p className="truncate text-sm text-slate-500">{c.last.body}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-slate-400">{formatTime(c.last.created_at)}</p>
                  {c.unread > 0 && (
                    <span className="mt-1 inline-block rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-brand-dark">{c.unread}</span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
