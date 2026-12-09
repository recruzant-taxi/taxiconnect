'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { useMyLocation } from '@/lib/useMyLocation';
import { useInfinite } from '@/lib/useInfinite';
import { sortByNearest } from '@/lib/location';
import BookingCard from '@/components/BookingCard';
import BookingActions from '@/components/BookingActions';
import MarketTabs from '@/components/MarketTabs';
import MarketHeader from '@/components/MarketHeader';
import ShortcutTiles from '@/components/ShortcutTiles';
import ActivityStrip from '@/components/ActivityStrip';
import CardSkeleton from '@/components/Skeleton';

// Market: sabhi users ki open bookings. Aapki location se jaane wali sabse upar,
// phir scroll karne par paas ke shehron ki bookings.
export default function BookingsMarketPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);
  const { loc, refresh } = useMyLocation(profile);

  const [rows, setRows] = useState(undefined);
  const [myRequests, setMyRequests] = useState([]);
  const [types, setTypes] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [tripFilter, setTripFilter] = useState('');
  const [locWaitOver, setLocWaitOver] = useState(false);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;
    const [b, r, t] = await Promise.all([
      supabase
        .from('bookings')
        .select('*')
        .or(`status.eq.assigned,and(status.eq.open,pickup_time.gt.${new Date().toISOString()})`)
        .order('created_at', { ascending: false })
        .limit(300),
      supabase.from('booking_requests').select('booking_id').eq('driver_id', session.user.id),
      supabase.from('vehicle_types').select('id, name'),
    ]);
    if (b.error) {
      setLoadError(b.error.message);
      setRows([]);
      return;
    }
    setLoadError('');
    setRows(b.data || []);
    setMyRequests((r.data || []).map((x) => x.booking_id));
    setTypes(t.data || []);
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  // Location ka max 2.5 second intezaar, taaki list baar baar upar neeche na ho
  useEffect(() => {
    const t = setTimeout(() => setLocWaitOver(true), 2500);
    return () => clearTimeout(t);
  }, []);

  const q = cityFilter.trim().toLowerCase();
  const ranked = useMemo(() => {
    const list = (rows || []).filter(
      (x) =>
        (!q || x.from_city.toLowerCase().includes(q) || x.to_city.toLowerCase().includes(q)) &&
        (!tripFilter || (x.trip_type || 'one_way') === tripFilter)
    );
    const sorted = sortByNearest(list, loc, {
      lat: (x) => x.from_lat,
      lon: (x) => x.from_lon,
      city: (x) => x.from_city,
      created: (x) => x.created_at,
    });
    // Open bookings pehle, "Assigned" (trip start hone tak) uske baad
    return sorted.filter((r) => r.x.status === 'open').concat(sorted.filter((r) => r.x.status !== 'open'));
  }, [rows, q, tripFilter, loc]);

  const { shown, ref, hasMore } = useInfinite(ranked.length);

  if (session === undefined) return <CardSkeleton />;
  if (!session) return null;

  const me = session.user.id;
  const typeName = (id) => types.find((t) => t.id === id)?.name || '';
  const chip = (val, label) => (
    <button
      key={val}
      onClick={() => setTripFilter(val)}
      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${tripFilter === val ? 'bg-accent text-brand-dark' : 'bg-white text-slate-600 shadow-sm'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <MarketHeader loc={loc} onRefreshLocation={refresh} />
      <MarketTabs active="bookings" />
      <ActivityStrip />
      <ShortcutTiles />

      <input
        className="input"
        placeholder="Search by city (e.g. Delhi)"
        value={cityFilter}
        onChange={(e) => setCityFilter(e.target.value)}
      />
      <div className="flex gap-2">
        {chip('', "All")}
        {chip('one_way', 'One Way')}
        {chip('round_trip', 'Round Trip')}
      </div>

      {loadError && <p className="rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
      {(rows === undefined || (loc === undefined && !locWaitOver)) && <CardSkeleton />}

      {rows !== undefined && (loc !== undefined || locWaitOver) && ranked.length === 0 && (
        <div className="card text-center text-sm text-slate-500">There are no bookings right now.</div>
      )}
      {rows !== undefined && (loc !== undefined || locWaitOver) && ranked.slice(0, shown).map(({ x, d }) => (
        <BookingCard
          key={x.id}
          booking={x}
          typeName={typeName(x.vehicle_type_id)}
          distance={d}
          actions={<BookingActions booking={x} me={me} />}
          footer={x.agent_id === me ? "Your booking" : myRequests.includes(x.id) ? "You have accepted this" : ''}
        />
      ))}
      {hasMore && (loc !== undefined || locWaitOver) && <div ref={ref} className="py-4 text-center text-xs text-slate-400">Loading more bookings...</div>}
    </div>
  );
}
