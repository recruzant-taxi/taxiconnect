'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { VEHICLE_ROLES } from '@/lib/labels';
import BookingCard from '@/components/BookingCard';
import MarketTabs from '@/components/MarketTabs';
import ShortcutTiles from '@/components/ShortcutTiles';

// Market: sirf nayi open bookings jo driver/owner/operator le sakta hai.
// Apni bookings, accept ki hui aur chal rahi bookings "My Bookings" (/my-bookings) me hain.
export default function BookingsMarketPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [rows, setRows] = useState(undefined);
  const [myRequests, setMyRequests] = useState([]);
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
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  const isDriver = profile && VEHICLE_ROLES.includes(profile.role);

  // Agent ke liye market me bookings nahi hoti, unki bookings My Bookings me hain
  useEffect(() => {
    if (profile && !isDriver && profile.role !== 'admin') router.replace('/my-bookings');
  }, [profile, isDriver, router]);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">Load ho raha hai...</p>;
  }
  if (!session) return null;
  if (!profile) return <div className="card text-sm">Profile abhi load nahi hui. Page refresh karein.</div>;

  const me = session.user.id;
  const typeName = (id) => types.find((t) => t.id === id)?.name || '';
  const requestedIds = new Set(myRequests.map((r) => r.booking_id));
  const q = cityFilter.trim().toLowerCase();
  const fresh = (rows || []).filter(
    (x) =>
      x.agent_id !== me &&
      x.status === 'open' &&
      !requestedIds.has(x.id) &&
      (!q || x.from_city.toLowerCase().includes(q) || x.to_city.toLowerCase().includes(q))
  );

  return (
    <div className="space-y-4">
      <MarketTabs active="bookings" showBookings={Boolean(isDriver)} />
      <ShortcutTiles />

      <input
        className="input"
        placeholder="Shehar se dhundhein (jaise Delhi)"
        value={cityFilter}
        onChange={(e) => setCityFilter(e.target.value)}
      />
      <p className="text-xs text-slate-500">
        Sirf wahi bookings dikhti hain jo aapki approved gaadi ke type se match karti hain.
      </p>

      {loadError && <p className="rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
      {rows === undefined && <p className="py-6 text-center text-slate-500">Load ho raha hai...</p>}

      {rows !== undefined && fresh.length === 0 && (
        <div className="card text-center text-sm text-slate-500">
          Abhi koi nayi booking nahi hai. Dhyan rahe ki aapki gaadi approved honi chahiye.
        </div>
      )}
      {fresh.map((x) => (
        <BookingCard key={x.id} booking={x} typeName={typeName(x.vehicle_type_id)} />
      ))}
    </div>
  );
}
