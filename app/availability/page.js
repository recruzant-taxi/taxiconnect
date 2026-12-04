'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { BOOKING_ROLES, FEATURE_LABELS, VEHICLE_ROLES } from '@/lib/labels';
import { formatDateTime, formatMoney } from '@/lib/format';
import MarketTabs from '@/components/MarketTabs';

export default function AvailabilityBoardPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [items, setItems] = useState(undefined);
  const [people, setPeople] = useState({});
  const [vehicleInfo, setVehicleInfo] = useState({});
  const [types, setTypes] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState(null);

  const [fromCity, setFromCity] = useState('');
  const [toCity, setToCity] = useState('');
  const [typeId, setTypeId] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;

    const { data, error } = await supabase
      .from('vehicle_availability')
      .select('*')
      .eq('status', 'active')
      .gt('available_till', new Date().toISOString())
      .order('available_from', { ascending: true })
      .limit(200);

    if (error) {
      setLoadError(error.message);
      setItems([]);
      return;
    }
    setLoadError('');
    const list = data || [];

    const driverIds = [...new Set(list.map((i) => i.driver_id))];
    const vehicleIds = [...new Set(list.map((i) => i.vehicle_id))];

    const [p, v, t] = await Promise.all([
      driverIds.length
        ? supabase
            .from('public_profiles')
            .select('id, full_name, city, rating_avg, rating_count')
            .in('id', driverIds)
        : Promise.resolve({ data: [] }),
      vehicleIds.length
        ? supabase
            .from('public_vehicles')
            .select('id, vehicle_type_id, model_name, features')
            .in('id', vehicleIds)
        : Promise.resolve({ data: [] }),
      supabase.from('vehicle_types').select('id, name').order('sort_order'),
    ]);

    setPeople(Object.fromEntries((p.data || []).map((x) => [x.id, x])));
    setVehicleInfo(Object.fromEntries((v.data || []).map((x) => [x.id, x])));
    setTypes(t.data || []);
    setItems(list);
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">Load ho raha hai...</p>;
  }
  if (!session) return null;

  const typeName = (id) => types.find((t) => t.id === id)?.name || '';
  const canPost = profile && VEHICLE_ROLES.includes(profile.role);
  const canOffer = profile && BOOKING_ROLES.includes(profile.role);

  async function cancelPost(id) {
    if (!window.confirm('Is post ko hatana hai?')) return;
    const { error } = await supabase
      .from('vehicle_availability')
      .update({ status: 'cancelled' })
      .eq('id', id);
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return;
    }
    setMsg({ type: 'ok', text: 'Post hata di gayi.' });
    await load();
  }

  const visible = (items || []).filter((it) => {
    if (fromCity.trim() && !it.from_city.toLowerCase().includes(fromCity.trim().toLowerCase())) return false;
    if (toCity.trim() && it.to_city && !it.to_city.toLowerCase().includes(toCity.trim().toLowerCase())) return false;
    if (typeId && vehicleInfo[it.vehicle_id]?.vehicle_type_id !== Number(typeId)) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <MarketTabs active="free" showBookings={Boolean(profile && VEHICLE_ROLES.includes(profile.role))} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Khali gaadiyan</h1>
        {canPost && (
          <Link href="/availability/new" className="btn-accent">
            + Meri khali gaadi post karein
          </Link>
        )}
      </div>

      <div className="card grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="f_from">Kahan se</label>
          <input
            id="f_from"
            className="input"
            value={fromCity}
            onChange={(e) => setFromCity(e.target.value)}
            placeholder="jaise Delhi"
          />
        </div>
        <div>
          <label className="label" htmlFor="f_to">Kahan tak</label>
          <input
            id="f_to"
            className="input"
            value={toCity}
            onChange={(e) => setToCity(e.target.value)}
            placeholder="jaise Haridwar"
          />
        </div>
        <div>
          <label className="label" htmlFor="f_type">Gaadi ka type</label>
          <select id="f_type" className="input" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">Sabhi</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      </div>

      {msg && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </p>
      )}
      {loadError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}

      {items === undefined ? (
        <p className="py-6 text-center text-slate-500">Load ho raha hai...</p>
      ) : visible.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          Abhi koi khali gaadi nahi mili. Filter badal kar dekhein ya baad me aayein.
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((it) => {
            const driver = people[it.driver_id];
            const veh = vehicleInfo[it.vehicle_id];
            const mine = it.driver_id === session.user.id;
            return (
              <div key={it.id} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold text-slate-800">
                      {it.from_city} {it.to_city ? `→ ${it.to_city}` : '→ kahin bhi'}
                    </p>
                    <p className="text-sm text-slate-600">
                      {veh ? typeName(veh.vehicle_type_id) : 'Gaadi'}
                      {veh?.model_name ? ` · ${veh.model_name}` : ''}
                    </p>
                  </div>
                  {mine && (
                    <span className="rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand">
                      Aapki post
                    </span>
                  )}
                </div>

                {veh?.features?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {veh.features.map((k) => (
                      <span key={k} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                        {FEATURE_LABELS[k] || k}
                      </span>
                    ))}
                  </div>
                )}

                <p className="mt-3 text-sm text-slate-600">
                  {formatDateTime(it.available_from)} se {formatDateTime(it.available_till)} tak
                </p>
                {it.expected_price !== null && (
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    Expected rate: {formatMoney(it.expected_price)}
                  </p>
                )}
                {it.note && <p className="mt-1 text-sm text-slate-500">{it.note}</p>}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <p className="text-sm text-slate-600">
                    {driver ? driver.full_name : 'Driver'}
                    {driver && Number(driver.rating_count) > 0 && (
                      <span className="ml-2 text-amber-600">
                        ★ {Number(driver.rating_avg).toFixed(1)} ({driver.rating_count})
                      </span>
                    )}
                    {driver?.city && <span className="ml-2 text-slate-400">{driver.city}</span>}
                  </p>
                  {mine ? (
                    <button onClick={() => cancelPost(it.id)} className="text-sm font-semibold text-red-600">
                      Hatayein
                    </button>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/messages/${it.driver_id}?availability=${it.id}`} className="btn-ghost">
                        Chat
                      </Link>
                      {canOffer && (
                        <Link
                          href={`/bookings/new?offer=${it.driver_id}&vtype=${veh?.vehicle_type_id || ''}&from=${encodeURIComponent(it.from_city)}&to=${encodeURIComponent(it.to_city || '')}`}
                          className="btn-primary"
                        >
                          Booking dein
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
