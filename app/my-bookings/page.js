'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { BOOKING_ROLES, BOOKING_STATUS } from '@/lib/labels';
import BookingCard from '@/components/BookingCard';
import CardSkeleton from '@/components/Skeleton';
import { useT } from '@/lib/i18n/provider';

function Group({ title, items, render }) {
  if (!items.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-bold text-slate-600">
        {title} <span className="font-normal text-slate-400">({items.length})</span>
      </h2>
      {items.map(render)}
    </section>
  );
}

export default function MyBookingsPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [rows, setRows] = useState(undefined);
  const [myRequests, setMyRequests] = useState([]);
  const [reqCounts, setReqCounts] = useState({});
  const [types, setTypes] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState(null); // 'posted' | 'received'
  const [search, setSearch] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const [fType, setFType] = useState('');
  const [fStatus, setFStatus] = useState('');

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
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;
  if (!profile) return <div className="card text-sm">{tx("Profile abhi load nahi hui. Page refresh karein.")}</div>;

  const me = session.user.id;
  const activeTab = tab || (BOOKING_ROLES.includes(profile.role) ? 'posted' : 'received');
  const typeName = (id) => types.find((t) => t.id === id)?.name || '';
  const requestedIds = new Set(myRequests.map((r) => r.booking_id));

  const q = search.trim().toLowerCase();
  const pass = (x) =>
    (!q || x.id.toLowerCase().startsWith(q) || `tc${x.booking_no || ''}`.includes(q.replace(/^#/, '')) || x.from_city.toLowerCase().includes(q) || x.to_city.toLowerCase().includes(q)) &&
    (!fType || String(x.vehicle_type_id) === fType) &&
    (!fStatus || x.status === fStatus);

  const all = rows || [];
  const posted = all.filter((x) => x.agent_id === me && pass(x));
  const forMe = all.filter((x) => x.agent_id !== me);
  const running = forMe.filter((x) => x.assigned_driver_id === me && ['assigned', 'started'].includes(x.status) && pass(x));
  const requested = forMe.filter((x) => requestedIds.has(x.id) && x.status === 'open' && pass(x));
  const past = forMe.filter((x) => x.assigned_driver_id === me && ['completed', 'cancelled'].includes(x.status) && pass(x));
  const receivedCount = running.length + requested.length + past.length;

  const card = (x) => <BookingCard key={x.id} booking={x} typeName={typeName(x.vehicle_type_id)} />;

  return (
    <div className="space-y-4">
      <h1 className="text-center text-lg font-bold text-slate-800">{tx("My Bookings")}</h1>

      <div className="seg">
        <button className={`seg-item ${activeTab === 'posted' ? 'seg-item-on' : ''}`} onClick={() => setTab('posted')}>
          {tx("Posted")}</button>
        <button className={`seg-item ${activeTab === 'received' ? 'seg-item-on' : ''}`} onClick={() => setTab('received')}>
          {tx("Received")}</button>
      </div>

      <div className="flex gap-2">
        <input
          className="input"
          placeholder={tx("Booking ID ya shehar se dhundhein")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button onClick={() => setShowFilter((v) => !v)} className="btn-ghost shrink-0" aria-expanded={showFilter}>
          {tx("Filter")}</button>
      </div>

      {showFilter && (
        <div className="card grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ft">{tx("Gaadi ka type")}</label>
            <select id="ft" className="input" value={fType} onChange={(e) => setFType(e.target.value)}>
              <option value="">{tx("Sab")}</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="fs">{tx("Booking status")}</label>
            <select id="fs" className="input" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
              <option value="">{tx("Sab")}</option>
              {Object.entries(BOOKING_STATUS).map(([k, v]) => <option key={k} value={k}>{tx(v.text)}</option>)}
            </select>
          </div>
          <button onClick={() => { setFType(''); setFStatus(''); }} className="btn-ghost sm:col-span-2">{tx("Filter hatayein")}</button>
        </div>
      )}

      {loadError && <p className="rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
      {rows === undefined && <CardSkeleton />}

      {rows !== undefined && activeTab === 'posted' && (
        <>
          {posted.length === 0 && <p className="py-10 text-center text-sm text-slate-400">{tx("Koi record nahi mila")}</p>}
          {posted.map((x) => (
            <BookingCard
              key={x.id}
              booking={x}
              typeName={typeName(x.vehicle_type_id)}
              footer={
                x.status === 'open'
                  ? reqCounts[x.id]
                    ? tx('{0} driver ne accept kiya, assign karein', [reqCounts[x.id]])
                    : tx('Abhi kisi driver ne accept nahi kiya')
                  : ''
              }
            />
          ))}
        </>
      )}

      {rows !== undefined && activeTab === 'received' && (
        <>
          {receivedCount === 0 && <p className="py-10 text-center text-sm text-slate-400">{tx("Koi record nahi mila")}</p>}
          <Group title={tx("Chal rahi bookings")} items={running} render={card} />
          <Group title={tx("Maine accept ki (assign ka intezaar)")} items={requested} render={card} />
          <Group title={tx("Purani bookings")} items={past} render={card} />
        </>
      )}
    </div>
  );
}
