'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { BOOKING_ROLES, VEHICLE_ROLES } from '@/lib/labels';
import BookingCard from '@/components/BookingCard';

function Section({ title, hint, children, count }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-slate-800">
          {title} {count > 0 && <span className="text-sm font-normal text-slate-400">({count})</span>}
        </h2>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default function BookingsPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [rows, setRows] = useState(undefined);
  const [myRequests, setMyRequests] = useState([]);
  const [reqCounts, setReqCounts] = useState({});
  const [types, setTypes] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [cityFilter, setCityFilter] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;
    const [b, r, t] = await Promise.all([
      supabase.from('bookings').select('*').order('created_at', { ascending: false }).limit(150),
      supabase.from('booking_requests').select('booking_id, status').eq('driver_id', session.user.id),
      supabase.from('vehicle_types').select('id, name'),
    ]);
    if (b.error) {
      setLoadError(b.error.message);
      setRows([]);
      return;
    }
    setLoadError('');
    setRows(b.data || []);
    setMyRequests(r.data || []);
    setTypes(t.data || []);

    // Apni bookings par kitne drivers ne request ki
    const mineOpen = (b.data || []).filter((x) => x.agent_id === session.user.id && x.status === 'open').map((x) => x.id);
    if (mineOpen.length) {
      const { data } = await supabase.from('booking_requests').select('booking_id').in('booking_id', mineOpen);
      const counts = {};
      (data || []).forEach((x) => { counts[x.booking_id] = (counts[x.booking_id] || 0) + 1; });
      setReqCounts(counts);
    }
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">Load ho raha hai...</p>;
  }
  if (!session) return null;
  if (!profile) return <div className="card text-sm">Profile abhi load nahi hui. Page refresh karein.</div>;

  const me = session.user.id;
  const typeName = (id) => types.find((t) => t.id === id)?.name || '';
  const isAgent = BOOKING_ROLES.includes(profile.role);
  const isDriver = VEHICLE_ROLES.includes(profile.role);

  const all = rows || [];
  const mine = all.filter((x) => x.agent_id === me);
  const forMe = all.filter((x) => x.agent_id !== me);
  const requestedIds = new Set(myRequests.map((r) => r.booking_id));

  const cityOk = (x) => {
    const q = cityFilter.trim().toLowerCase();
    if (!q) return true;
    return x.from_city.toLowerCase().includes(q) || x.to_city.toLowerCase().includes(q);
  };

  const running = forMe.filter((x) => x.assigned_driver_id === me && ['assigned', 'started'].includes(x.status));
  const requested = forMe.filter((x) => requestedIds.has(x.id) && x.status === 'open');
  const fresh = forMe.filter((x) => x.status === 'open' && !requestedIds.has(x.id) && cityOk(x));
  const past = forMe.filter(
    (x) => x.assigned_driver_id === me && ['completed', 'cancelled'].includes(x.status)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Bookings</h1>
        {isAgent && (
          <Link href="/bookings/new" className="btn-accent">+ Nayi booking</Link>
        )}
      </div>

      {loadError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
      {rows === undefined && <p className="py-6 text-center text-slate-500">Load ho raha hai...</p>}

      {rows !== undefined && isAgent && (
        <Section title="Meri bookings" count={mine.length}>
          {mine.length === 0 ? (
            <div className="card text-center text-sm text-slate-500">Abhi koi booking post nahi ki.</div>
          ) : (
            mine.map((x) => (
              <BookingCard
                key={x.id}
                booking={x}
                typeName={typeName(x.vehicle_type_id)}
                footer={
                  x.status === 'open'
                    ? reqCounts[x.id]
                      ? `${reqCounts[x.id]} driver ne accept kiya, assign karein`
                      : 'Abhi kisi driver ne accept nahi kiya'
                    : ''
                }
              />
            ))
          )}
        </Section>
      )}

      {rows !== undefined && isDriver && (
        <>
          {running.length > 0 && (
            <Section title="Meri chal rahi bookings" count={running.length}>
              {running.map((x) => (
                <BookingCard key={x.id} booking={x} typeName={typeName(x.vehicle_type_id)} />
              ))}
            </Section>
          )}

          {requested.length > 0 && (
            <Section title="Maine accept ki (assign ka intezaar)" count={requested.length}>
              {requested.map((x) => (
                <BookingCard key={x.id} booking={x} typeName={typeName(x.vehicle_type_id)} />
              ))}
            </Section>
          )}

          <Section
            title="Nayi bookings"
            hint="Sirf wahi bookings dikhti hain jo aapki approved gaadi ke type se match karti hain."
            count={fresh.length}
          >
            <input
              className="input"
              placeholder="Shehar se dhundhein (jaise Delhi)"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
            />
            {fresh.length === 0 ? (
              <div className="card text-center text-sm text-slate-500">
                Abhi koi nayi booking nahi hai. Dhyan rahe ki aapki gaadi approved honi chahiye.
              </div>
            ) : (
              fresh.map((x) => (
                <BookingCard key={x.id} booking={x} typeName={typeName(x.vehicle_type_id)} />
              ))
            )}
          </Section>

          {past.length > 0 && (
            <Section title="Purani bookings" count={past.length}>
              {past.map((x) => (
                <BookingCard key={x.id} booking={x} typeName={typeName(x.vehicle_type_id)} />
              ))}
            </Section>
          )}
        </>
      )}

      {rows !== undefined && !isAgent && !isDriver && (
        <div className="card text-sm text-slate-600">Is role ke liye bookings ka view abhi nahi hai.</div>
      )}
    </div>
  );
}
